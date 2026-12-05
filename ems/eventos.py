"""Eventos simulados en el gemelo digital: fallas, accidentes y condiciones extremas.

Mismos tipos y efectos que el panel de Grafana (grafana-ems-panel/src/building/events.ts). En modo en vivo
llegan desde el panel por `POST /ems/control {tipo: "evento"}` → Node-RED → MQTT `ems/<edif>/sim/control`
`{accion: "evento", ...}` y los aplica `Edificio` mientras dura el evento (tiempo simulado).

- incendio: la central de incendio para la climatización de todo el edificio (NFPA 90A, control de humo),
  el edificio se evacúa y la zona afectada se calienta rápidamente.
- corte_energia: sin red; la planta de respaldo (generador diésel + transferencia automática) alimenta el
  tablero de emergencia (VRF, ascensor, iluminación y servidores) y los paneles solares siguen aportando. El UPS
  de los servidores cubre el arranque de la planta. Ver docs/PLANTA_RESPALDO.md.
- falla_generador: la planta no arranca (o se detiene): durante un corte sólo queda el UPS de los servidores.
- falla_vrf / falla_terminal: la unidad exterior (todas sus zonas) o el terminal de una zona deja de enfriar.
- puerta_abierta: entra aire exterior (sensible + latente).
- sensor: la lectura de temperatura se congela (el supervisor la detecta y pasa la zona a modo seguro).
- ola_calor: la temperatura exterior sube `intensidad` °C.
- sobreocupacion: `intensidad` % de personas sobre el aforo.
- pico_carga: `intensidad` kW de equipos adicionales.
"""
from __future__ import annotations

from dataclasses import dataclass, field

TIPOS = {
    "incendio": {"nivel": "crit", "objetivo": "zona"},
    "corte_energia": {"nivel": "crit", "objetivo": "edificio", "intensidad": 30},
    "falla_generador": {"nivel": "crit", "objetivo": "edificio"},
    "falla_vrf": {"nivel": "crit", "objetivo": "unidad"},
    "falla_terminal": {"nivel": "warn", "objetivo": "zona"},
    "puerta_abierta": {"nivel": "warn", "objetivo": "zona", "intensidad": 50},
    "sensor": {"nivel": "crit", "objetivo": "zona"},
    "ola_calor": {"nivel": "info", "objetivo": "edificio", "intensidad": 4},
    "sobreocupacion": {"nivel": "warn", "objetivo": "zona", "intensidad": 50},
    "pico_carga": {"nivel": "warn", "objetivo": "zona", "intensidad": 10},
}

# nombre legible de cada evento (dashboards)
NOMBRES = {
    "incendio": "Incendio", "corte_energia": "Corte de energía", "falla_generador": "Falla de la planta de respaldo",
    "falla_vrf": "Falla de unidad VRF", "falla_terminal": "Falla de terminal", "puerta_abierta": "Puerta abierta",
    "sensor": "Falla de sensor", "ola_calor": "Ola de calor", "sobreocupacion": "Sobreocupación",
    "pico_carga": "Pico de carga",
}

CALOR_INCENDIO_KW = 150.0  # conato de incendio en una oficina (orden de 0.1–1 MW)
ALFA_INCENDIO_KW_S2 = 0.01172  # crecimiento t² «medio» (NFPA 72: 1 055 kW a los 300 s): 150 kW a los ≈ 2 min
EXTINCION_MIN = 10.0           # al extinguirse, el calor del fuego decae en ~10 min (no desaparece de golpe)
CAUDAL_PUERTA_M3S = 0.6
MIN_EVACUACION = 5.0

# Nada aparece ni desaparece de golpe: minutos que tarda cada efecto en llegar a su valor pleno (subida) y en
# desaparecer después de que el evento termina (bajada). La ola de calor sube y baja con la inercia del aire
# exterior, la gente de una sobreocupación entra y sale, y los equipos de un pico de carga se encienden por partes.
RAMPAS_MIN = {
    "ola_calor": (60.0, 60.0),
    "sobreocupacion": (15.0, 15.0),
    "pico_carga": (10.0, 5.0),
    "incendio": (0.0, EXTINCION_MIN),
}


def _prom_rampa(a: float, b: float, dur: float) -> float:
    """Promedio de min(1, t/dur) entre a y b minutos (fracción del efecto en el paso)."""
    if b <= a:
        return 0.0
    if dur <= 0:
        return 1.0 if a >= 0 else max(0.0, b) / (b - a)
    a0, b0 = max(a, 0.0), max(b, 0.0)
    m1, m2 = min(a0, dur), min(b0, dur)
    sube = (m2 * m2 - m1 * m1) / (2 * dur)          # tramo en rampa
    lleno = max(b0 - max(a0, dur), 0.0)              # tramo a pleno
    return (sube + lleno) / (b - a)


def factor_subida(ev: "Evento", paso_min: float) -> float:
    """Fracción promedio del efecto en el paso [transcurrido, transcurrido + paso)."""
    sube = RAMPAS_MIN.get(ev.tipo, (0.0, 0.0))[0]
    return _prom_rampa(ev.transcurrido, ev.transcurrido + paso_min, sube)


def factor_bajada(tipo: str, desde_fin: float, paso_min: float) -> float:
    """Fracción promedio del efecto que queda en el paso, `desde_fin` minutos después de que terminó."""
    baja = RAMPAS_MIN.get(tipo, (0.0, 0.0))[1]
    if baja <= 0:
        return 0.0
    return 1.0 - _prom_rampa(desde_fin, desde_fin + paso_min, baja)


def calor_incendio_kw(transcurrido: float, paso_min: float) -> float:
    """Calor medio del fuego en el paso: crece como α·t² hasta CALOR_INCENDIO_KW."""
    t_max = (CALOR_INCENDIO_KW / ALFA_INCENDIO_KW_S2) ** 0.5   # s hasta el calor pleno
    a, b = transcurrido * 60.0, (transcurrido + paso_min) * 60.0
    def integral(x: float) -> float:
        x1 = min(x, t_max)
        return ALFA_INCENDIO_KW_S2 * x1 ** 3 / 3 + CALOR_INCENDIO_KW * max(x - t_max, 0.0)
    return (integral(b) - integral(a)) / (b - a)


@dataclass
class Evento:
    id: str
    tipo: str
    minutos: float
    zona: str | None = None
    unidad: str | None = None
    intensidad: float | None = None
    transcurrido: float = 0.0
    extra: dict = field(default_factory=dict)

    @property
    def activo(self) -> bool:
        return self.transcurrido < self.minutos


def validar(d: dict, zonas: set[str], unidades: set[str]) -> str | None:
    """Motivo por el que el evento no es válido (o None)."""
    tipo = d.get("evento") or d.get("tipo")
    if tipo not in TIPOS:
        return f"evento desconocido: {tipo}"
    obj = TIPOS[tipo]["objetivo"]
    if obj == "zona" and d.get("zona") not in zonas:
        return f"zona inválida: {d.get('zona')}"
    if obj == "unidad" and d.get("unidad") not in unidades:
        return f"unidad inválida: {d.get('unidad')}"
    dur = d.get("duracion_min", 30)
    if not isinstance(dur, (int, float)) or not 0 < dur <= 7 * 24 * 60:
        return "duración inválida"
    return None


def crear(d: dict) -> Evento:
    tipo = d.get("evento") or d.get("tipo")
    inten = d.get("intensidad")
    return Evento(
        id=str(d.get("id") or f"{tipo}-{d.get('zona') or d.get('unidad') or 'edif'}"),
        tipo=tipo,
        minutos=float(d.get("duracion_min", 30)),
        zona=d.get("zona"),
        unidad=d.get("unidad"),
        intensidad=float(inten) if inten is not None else TIPOS[tipo].get("intensidad"),
        extra={"usuario": str(d.get("usuario") or "")},
    )


def alarmas_inicio(ev: Evento, zonas_unidad: list[str] | None = None) -> list[dict]:
    """Alarmas que el supervisor emite al iniciar un evento."""
    if ev.tipo == "incendio":
        return [{"nivel": "crit", "codigo": "INCENDIO", "zona": ev.zona or "EDIF",
                 "mensaje": "Alarma de incendio: evacuación y paro de la climatización (NFPA 90A)"}]
    if ev.tipo == "corte_energia":
        return [{"nivel": "crit", "codigo": "CORTE_ENERGIA", "zona": "EDIF",
                 "mensaje": "Sin tensión en la acometida: transferencia automática a la planta de respaldo"},
                {"nivel": "warn", "codigo": "EN_PLANTA", "zona": "EDIF",
                 "mensaje": "Planta de respaldo en marcha: VRF, ascensor, iluminación y servidores; tomacorrientes "
                            "de oficina y PTAC sin servicio"}]
    if ev.tipo == "falla_generador":
        return [{"nivel": "crit", "codigo": "FALLA_GENERADOR", "zona": "EDIF",
                 "mensaje": "La planta de respaldo no está disponible: en un corte sólo queda el UPS de los servidores"}]
    if ev.tipo == "falla_vrf":
        return [{"nivel": "crit", "codigo": "FALLA_VRF", "zona": ev.unidad,
                 "mensaje": f"{ev.unidad}: compresor sin respuesta, zonas {', '.join(zonas_unidad or [])} sin enfriamiento"}]
    if ev.tipo == "falla_terminal":
        return [{"nivel": "warn", "codigo": "FALLA_TERMINAL", "zona": ev.zona, "mensaje": "Terminal VRF sin enfriamiento"}]
    if ev.tipo == "puerta_abierta":
        return [{"nivel": "warn", "codigo": "PUERTA_ABIERTA", "zona": ev.zona,
                 "mensaje": f"Puerta/ventana abierta con HVAC en marcha ({ev.intensidad:.0f} %)"}]
    if ev.tipo == "ola_calor":
        return [{"nivel": "info", "codigo": "OLA_CALOR", "zona": "EDIF",
                 "mensaje": f"Temperatura exterior +{ev.intensidad:.1f} °C: vigilancia de demanda"}]
    if ev.tipo == "sobreocupacion":
        return [{"nivel": "warn", "codigo": "SOBREOCUPACION", "zona": ev.zona,
                 "mensaje": f"{ev.intensidad:.0f} % sobre el aforo de diseño"}]
    if ev.tipo == "pico_carga":
        return [{"nivel": "warn", "codigo": "CARGA_EXTRA", "zona": ev.zona,
                 "mensaje": f"+{ev.intensidad:.0f} kW de equipos no previstos"}]
    return []  # sensor: lo detecta el supervisor (SENSOR_CONGELADO)
