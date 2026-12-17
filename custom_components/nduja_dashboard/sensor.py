"""Sensori di 'Nduja Dashboard.

Sensore «'Nduja · riassunto della casa» (0.7.67): il riassunto della scheda ✨ come entità di Home Assistant.

Il testo sta nei dati della casa (sezione «riassunto», riassunto.py e la plancia); questo sensore lo mostra:
stato = quando è stato scritto (timestamp), attributo «testo» = il riassunto intero (anche oltre i 255 caratteri dello stato).
Così si può usare anche nelle proprie automazioni, per esempio per farlo leggere a una cassa la mattina.

Sensore «'Nduja · irrigazione» (0.8.4): stato dei programmi dell'irrigazione (irrigazione.py). Stato «irriga» (un programma è in corso),
«sospesa» (sospensione per pioggia o a mano) o «pronta»; attributi: sospesa_fino, motivo, programma e zona in corso.
Lo legge lo script «'Nduja · irrigazione · programmi» prima di partire.

Sensore «'Nduja · sanificazione» (0.8.32, #40): quanti elettrodomestici aspettano il lavaggio di sanificazione e quali (attributo «nomi»).
Lo scrive la plancia nei dati della casa (sezione «elettro», chiave «dovute») quando conta i lavaggi e lo azzera «✓ Fatto»;
lo legge l'automazione «'Nduja · annuncio · sanificazione» prima di farlo dire alle casse.

Sensore «'Nduja · posta» (0.8.38, #36): «arrivata» o «vuota», con l'ora dell'arrivo e del ritiro (posta.py, sezione «posta»).
C'è solo da quando un amministratore sceglie il sensore della cassetta (Home → ✏️ → 🏷️ Badge → 📬 Posta): chi non lo usa non lo vede.
Lo usano l'automazione «'Nduja · posta» (notifica e annuncio), il riassunto della casa e chi vuole nelle sue automazioni.

Sensore «'Nduja · distacco carichi» (0.8.3): quante prese ha staccato il distacco automatico (distacco.py) e quali, in ordine,
con il loro consumo. Lo leggono l'automazione «'Nduja · distacco carichi» (per riattaccarle in ordine inverso) e la plancia.
"""
from __future__ import annotations

from typing import Any

from homeassistant.components.sensor import SensorDeviceClass, SensorEntity
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.helpers.entity_platform import AddEntitiesCallback
from homeassistant.util import dt as dt_util

from .const import DOMAIN
from .irrigazione import SEZ as SEZ_IRRIGAZIONE, leggi_dati as irrigazione_dati, pausa_attiva
from .posta import SEZ as SEZ_POSTA, scelte as posta_scelte

SEZ = "riassunto"
SEZ_DISTACCO = "distacco"
SEZ_ELETTRO = "elettro"
EVENT_CASA = f"{DOMAIN}_casa_updated"
EVENT_LAYOUT = f"{DOMAIN}_layout_updated"


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry, async_add_entities: AddEntitiesCallback) -> None:
    async_add_entities([RiassuntoSensor(entry), DistaccoSensor(entry), IrrigazioneSensor(entry), SanificazioneSensor(entry)])
    posta: list[PostaSensor] = []

    @callback
    def forse_posta(_ev: Event | None = None) -> None:
        """sensor.nduja_posta solo quando c'è il sensore della cassetta (una volta: poi resta, «non disponibile» se lo togli)."""
        if not posta and posta_scelte(hass):
            posta.append(PostaSensor(entry))
            async_add_entities(posta)

    forse_posta()
    entry.async_on_unload(hass.bus.async_listen(EVENT_LAYOUT, forse_posta))


class RiassuntoSensor(SensorEntity):
    """Il riassunto della casa: stato = ora dell'ultimo testo, attributo testo = il riassunto."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · riassunto della casa"
    _attr_icon = "mdi:creation"
    _attr_device_class = SensorDeviceClass.TIMESTAMP
    _unrecorded_attributes = frozenset({"testo", "errore", "firme"})   # testi lunghi: non servono nella cronologia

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
        if isinstance(d.get("firme"), dict):   # 0.8.34: le firme degli argomenti, per l'automazione «'Nduja · riassunto»
            a["firme"] = {str(k): str(v) for k, v in d["firme"].items()}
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


class IrrigazioneSensor(SensorEntity):
    """Programmi dell'irrigazione: stato = irriga | sospesa | pronta, attributi = fino a quando sono sospesi e perché, cosa sta irrigando."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · irrigazione"
    _attr_icon = "mdi:sprinkler-variant"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["irriga", "sospesa", "pronta"]
    _unrecorded_attributes = frozenset({"motivo", "programma", "zona", "zona_da", "minuti"})

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_irrigazione"
        self.entity_id = "sensor.nduja_irrigazione"
        self._annulla = None

    @property
    def native_value(self) -> str:
        d = irrigazione_dati(self.hass)
        return "irriga" if isinstance(d.get("corso"), dict) else "sospesa" if pausa_attiva(d) else "pronta"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        d = irrigazione_dati(self.hass)
        p, c = pausa_attiva(d) or {}, d.get("corso") if isinstance(d.get("corso"), dict) else {}
        return {
            "sospesa_fino": p.get("fino"),
            "motivo": p.get("motivo"),
            "programma": c.get("p"),
            "zona": c.get("z"),
            "zona_da": c.get("zda"),
            "minuti": c.get("min"),
        }

    @callback
    def _scrivi(self, *_: Any) -> None:
        """Riscrivo lo stato e, se c'è una sospensione, lo riscrivo anche quando finisce (da «sospesa» a «pronta»)."""
        if self._annulla:
            self._annulla()
            self._annulla = None
        p = pausa_attiva(irrigazione_dati(self.hass))
        fino = dt_util.parse_datetime(p["fino"]) if p else None
        if fino is not None:
            if fino.tzinfo is None:
                fino = fino.replace(tzinfo=dt_util.get_default_time_zone())
            self._annulla = async_track_point_in_utc_time(self.hass, self._scrivi, dt_util.as_utc(fino))
        self.async_write_ha_state()

    async def async_added_to_hass(self) -> None:
        @callback
        def cambiato(event: Event) -> None:
            if event.data.get("sezione") == SEZ_IRRIGAZIONE:
                self._scrivi()

        self.async_on_remove(self.hass.bus.async_listen(EVENT_CASA, cambiato))
        self.async_on_remove(lambda: self._annulla() if self._annulla else None)
        self._scrivi()


class SanificazioneSensor(SensorEntity):
    """Lavaggi di sanificazione da fare: stato = quanti elettrodomestici, attributo nomi = quali (come si chiamano nella plancia)."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · sanificazione"
    _attr_icon = "mdi:washing-machine-alert"
    _unrecorded_attributes = frozenset({"nomi"})

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_sanificazione"
        self.entity_id = "sensor.nduja_sanificazione"

    def _nomi(self) -> list[str]:
        s = self.hass.data.get(DOMAIN, {}).get("casa", {}).get(SEZ_ELETTRO) or {}
        d = s.get("dati") if isinstance(s.get("dati"), dict) else {}
        return [str(x)[:60] for x in d.get("dovute", []) if isinstance(x, str) and x.strip()][:10]

    @property
    def native_value(self) -> int:
        return len(self._nomi())

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        return {"nomi": self._nomi()}

    async def async_added_to_hass(self) -> None:
        @callback
        def cambiato(event: Event) -> None:
            if event.data.get("sezione") == SEZ_ELETTRO:
                self.async_write_ha_state()

        self.async_on_remove(self.hass.bus.async_listen(EVENT_CASA, cambiato))


class PostaSensor(SensorEntity):
    """Posta nella cassetta: stato = arrivata | vuota, attributi = ore dell'arrivo e del ritiro, chi l'ha ritirata, quante volte."""

    _attr_should_poll = False
    _attr_has_entity_name = False
    _attr_name = "'Nduja · posta"
    _attr_icon = "mdi:mailbox"
    _attr_device_class = SensorDeviceClass.ENUM
    _attr_options = ["arrivata", "vuota"]
    _unrecorded_attributes = frozenset({"arrivata_alle", "ritirata_alle", "da", "volte"})

    def __init__(self, entry: ConfigEntry) -> None:
        self._attr_unique_id = f"{entry.entry_id}_posta"
        self.entity_id = "sensor.nduja_posta"

    def _dati(self) -> dict[str, Any]:
        s = self.hass.data.get(DOMAIN, {}).get("casa", {}).get(SEZ_POSTA) or {}
        d = s.get("dati")
        return d if isinstance(d, dict) else {}

    @property
    def available(self) -> bool:
        return bool(posta_scelte(self.hass))

    @property
    def native_value(self) -> str:
        return "arrivata" if self._dati().get("stato") == "arrivata" else "vuota"

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        d = self._dati()
        return {"arrivata_alle": d.get("arrivata"), "ritirata_alle": d.get("ritirata"), "da": d.get("da") or "", "volte": int(d.get("volte") or 0)}

    async def async_added_to_hass(self) -> None:
        @callback
        def cambiato(event: Event) -> None:
            if event.data.get("sezione") == SEZ_POSTA:
                self.async_write_ha_state()

        @callback
        def scelte(_event: Event) -> None:
            self.async_write_ha_state()   # sensore della cassetta tolto o rimesso: disponibile o no

        self.async_on_remove(self.hass.bus.async_listen(EVENT_CASA, cambiato))
        self.async_on_remove(self.hass.bus.async_listen(EVENT_LAYOUT, scelte))
