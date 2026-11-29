"""Gráficas de consumo, costo, demanda, irradiación, CO₂ y tipo de consumo (panel EMS en modo «Gráfica»).

- Resultados (pestaña «Año»): línea base frente a EMS durante 2026, por meses (medida `anual`, `python -m ems anual`).
- Tiempo real (pestaña «Resumen»): línea base frente a EMS en el día simulado del Edificio 3D (escenarios `sim`,
  `sim_base` y `sim_pron` que escribe el servicio ems-demo; variables dia0/ahora del dashboard).

Uso: python tools/graficas_ems.py   (sobre deploy/arch/grafana/dashboards-src; idempotente)
"""
import json
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
SRC = RAIZ / "deploy/arch/grafana/dashboards-src"
DS = {"type": "influxdb", "uid": "ems-influx"}
IDS = range(200, 230)

# ----------------------------------------------------------------------------------------------- año (Resultados)
ANUAL = '''import "timezone"

option location = timezone.location(name: "America/Panama")

anual = (esc, campo) => from(bucket: "ems")
  |> range(start: 2026-01-01T05:00:00Z, stop: 2027-01-01T05:00:00Z)
  |> filter(fn: (r) => r._measurement == "anual" and r.escenario == esc and r._field == campo)
serie = (esc, campo, nombre, cada, f) => anual(esc: esc, campo: campo)
  |> aggregateWindow(every: cada, fn: f, timeSrc: "_start", createEmpty: false)
  |> map(fn: (r) => ({_time: r._time, _value: r._value, _field: nombre}))
'''

Q_ANUAL = {
    "consumo": ANUAL + '''
union(tables: [
    serie(esc: "base", campo: "p_total_kw", nombre: "Línea base", cada: 1w, f: mean),
    serie(esc: "ems", campo: "p_total_kw", nombre: "Con EMS", cada: 1w, f: mean),
    serie(esc: "ems", campo: "p_red_kw", nombre: "Red", cada: 1w, f: mean),
    serie(esc: "ems", campo: "p_fv_kw", nombre: "Paneles solares", cada: 1w, f: mean),
    serie(esc: "ems", campo: "dem15_kw", nombre: "Demanda máx (EMS, por mes)", cada: 1mo, f: max),
])
  // la última semana del año queda incompleta (1 día): se omite para no falsear la media
  |> filter(fn: (r) => r._time < 2026-12-31T05:00:00Z)
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "costo": ANUAL + '''
cargo_kw = 15.03
fijo = 10.03
mes = (esc, nombre) => {
    c = serie(esc: esc, campo: "costo_energia_usd", nombre: "c", cada: 1mo, f: sum)
    k = serie(esc: esc, campo: "e_kwh", nombre: "k", cada: 1mo, f: sum)
    d = serie(esc: esc, campo: "dem15_kw", nombre: "d", cada: 1mo, f: max)
    t = union(tables: [c, k, d]) |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
    usd = t |> map(fn: (r) => ({_time: r._time, _field: nombre, _value: r.c + r.d * cargo_kw + fijo}))
    kwh = t |> map(fn: (r) => ({_time: r._time, _field: nombre + " [etiqueta]", _value: r.k}))
    return union(tables: [usd, kwh])
}
union(tables: [mes(esc: "base", nombre: "Línea base"), mes(esc: "ems", nombre: "Con EMS")])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "demanda": ANUAL + '''
dem = (esc, nombre) => {
    d = serie(esc: esc, campo: "dem15_kw", nombre: "d", cada: 1mo, f: max)
    v = d |> map(fn: (r) => ({_time: r._time, _field: nombre, _value: r._value}))
    l = d |> map(fn: (r) => ({_time: r._time, _field: nombre + " [etiqueta]", _value: r._value}))
    return union(tables: [v, l])
}
union(tables: [dem(esc: "base", nombre: "Línea base"), dem(esc: "ems", nombre: "Con EMS")])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "irradiacion": ANUAL + '''
dia = serie(esc: "base", campo: "irr_wm2", nombre: "Irradiación media del día", cada: 1d, f: mean)
media = dia
  |> timedMovingAverage(every: 1d, period: 30d)
  |> map(fn: (r) => ({_time: r._time, _value: r._value, _field: "Tendencia (media de 30 días)"}))
  |> filter(fn: (r) => r._time <= 2026-12-31T05:00:00Z)
union(tables: [dia, media])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "co2": ANUAL + '''
b = serie(esc: "base", campo: "co2_kg", nombre: "b", cada: 1mo, f: sum)
e = serie(esc: "ems", campo: "co2_kg", nombre: "e", cada: 1mo, f: sum)
union(tables: [b, e])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> map(fn: (r) => ({_time: r._time, "Línea base": r.b / 1000.0, "Con EMS": r.e / 1000.0, "Evitado": (r.b - r.e) / 1000.0}))''',
    "tipos": ANUAL + '''
union(tables: [
    serie(esc: "base", campo: "e_hvac_kwh", nombre: "Línea base · HVAC", cada: 1mo, f: sum),
    serie(esc: "base", campo: "e_luces_kwh", nombre: "Línea base · Iluminación", cada: 1mo, f: sum),
    serie(esc: "base", campo: "e_equipos_kwh", nombre: "Línea base · Cargas de equipos", cada: 1mo, f: sum),
    serie(esc: "ems", campo: "e_hvac_kwh", nombre: "Con EMS · HVAC", cada: 1mo, f: sum),
    serie(esc: "ems", campo: "e_luces_kwh", nombre: "Con EMS · Iluminación", cada: 1mo, f: sum),
    serie(esc: "ems", campo: "e_equipos_kwh", nombre: "Con EMS · Cargas de equipos", cada: 1mo, f: sum),
])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
}

# ----------------------------------------------------------------------------------------- día (Tiempo real)
DIA = '''import "date"
import "math"
import "timezone"

option location = timezone.location(name: "America/Panama")

// día que se está simulando en el Edificio 3D (variables del dashboard dia0/ahora, leídas una vez por refresco del reloj
// de la simulación)
dia0 = time(v: "${dia0}")
dia1 = date.add(d: 1d, to: dia0)
ahora = time(v: "${ahora}")
med = (esc, campo, hasta) => from(bucket: "ems")
  |> range(start: dia0, stop: hasta)
  |> filter(fn: (r) => r._measurement == "medidor" and r.escenario == esc and r._field == campo)
nombrar = (tables=<-, nombre) => tables |> map(fn: (r) => ({_time: r._time, _value: r._value, _field: nombre}))
'''

Q_DIA = {
    "consumo": DIA + '''
dmax = med(esc: "sim", campo: "demanda_15min_kw", hasta: ahora) |> max() |> findColumn(fn: (key) => true, column: "_value")
dm = if length(arr: dmax) > 0 then dmax[0] else 0.0
union(tables: [
    med(esc: "sim_base", campo: "p_total_kw", hasta: dia1) |> nombrar(nombre: "Línea base"),
    med(esc: "sim_pron", campo: "p_total_kw", hasta: dia1) |> nombrar(nombre: "Con EMS (pronóstico)"),
    med(esc: "sim", campo: "p_total_kw", hasta: ahora) |> nombrar(nombre: "Consumo real"),
    med(esc: "sim", campo: "p_red_kw", hasta: ahora) |> map(fn: (r) => ({r with _value: math.mMax(x: r._value, y: 0.0)})) |> nombrar(nombre: "Red"),
    med(esc: "sim", campo: "p_fv_kw", hasta: ahora) |> nombrar(nombre: "Paneles solares"),
    array.from(rows: [{_time: dia0, _value: dm, _field: "Demanda máx del día"}, {_time: date.add(d: -1s, to: dia1), _value: dm, _field: "Demanda máx del día"}]),
])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "costo": DIA + '''
hora = (esc, nombre) => {
    r = med(esc: esc, campo: "p_red_kw", hasta: dia1)
    p = med(esc: esc, campo: "precio_usd_kwh", hasta: dia1)
    t = med(esc: esc, campo: "p_total_kw", hasta: dia1)
    j = union(tables: [r, p, t]) |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
    usd = j |> map(fn: (r) => ({_time: r._time, _value: r.p_red_kw * r.precio_usd_kwh * 0.25}))
      |> aggregateWindow(every: 1h, fn: sum, timeSrc: "_start", createEmpty: false) |> nombrar(nombre: nombre)
    kwh = j |> map(fn: (r) => ({_time: r._time, _value: r.p_total_kw * 0.25}))
      |> aggregateWindow(every: 1h, fn: sum, timeSrc: "_start", createEmpty: false) |> nombrar(nombre: nombre + " [etiqueta]")
    return union(tables: [usd, kwh])
}
union(tables: [hora(esc: "sim_base", nombre: "Línea base"), hora(esc: "sim_pron", nombre: "Con EMS")])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "irradiacion": DIA + '''
med(esc: "sim_pron", campo: "irr_wm2", hasta: dia1) |> nombrar(nombre: "Irradiación")
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
    "co2": DIA + '''
co2 = (esc, nombre) => med(esc: esc, campo: "p_red_kw", hasta: dia1)
  |> map(fn: (r) => ({r with _value: r._value * 0.25 * 0.31}))
  |> cumulativeSum()
  |> nombrar(nombre: nombre)
b = co2(esc: "sim_base", nombre: "b")
e = co2(esc: "sim_pron", nombre: "e")
union(tables: [b, e])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> map(fn: (r) => ({_time: r._time, "Línea base (acumulado)": r.b, "Con EMS (acumulado)": r.e, "CO₂ evitado": r.b - r.e}))''',
    "tipos": DIA + '''
kwh = (esc, campo, nombre) => med(esc: esc, campo: campo, hasta: dia1)
  |> map(fn: (r) => ({r with _value: r._value * 0.25}))
  |> aggregateWindow(every: 1h, fn: sum, timeSrc: "_start", createEmpty: false)
  |> nombrar(nombre: nombre)
union(tables: [
    kwh(esc: "sim_base", campo: "p_hvac_kw", nombre: "Línea base · HVAC"),
    kwh(esc: "sim_base", campo: "p_luces_kw", nombre: "Línea base · Iluminación"),
    kwh(esc: "sim_base", campo: "p_equipos_kw", nombre: "Línea base · Cargas de equipos"),
    kwh(esc: "sim_pron", campo: "p_hvac_kw", nombre: "Con EMS · HVAC"),
    kwh(esc: "sim_pron", campo: "p_luces_kw", nombre: "Con EMS · Iluminación"),
    kwh(esc: "sim_pron", campo: "p_equipos_kw", nombre: "Con EMS · Cargas de equipos"),
])
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")''',
}
Q_DIA["consumo"] = Q_DIA["consumo"].replace('import "date"', 'import "array"\nimport "date"', 1)


def grafica(pid, titulo, desc, q, kind, unit, x, y, w, h, dec=0, label="kWh", max_mes=False):
    g = _grafica(pid, titulo, desc, q, kind, unit, x, y, w, h, dec, label)
    g["options"]["monthlyMax"] = max_mes
    return g


def _grafica(pid, titulo, desc, q, kind, unit, x, y, w, h, dec=0, label="kWh"):
    return {"id": pid, "type": "doctype02-ems-panel", "title": titulo, "description": desc, "datasource": DS,
            "gridPos": {"x": x, "y": y, "w": w, "h": h},
            "targets": [{"refId": "A", "datasource": DS, "query": q}],
            "options": {"mode": "grafica", "chartKind": kind, "yUnit": unit, "decimals": dec, "labelUnit": label},
            "fieldConfig": {"defaults": {}, "overrides": []}}


def resultados():
    f = SRC / "ems-resultados.json"
    d = json.loads(f.read_text())
    d["panels"] = [p for p in d["panels"] if p.get("id") not in IDS]
    y0 = -1000  # la fila «Año» va después del Resumen y antes de «Negocio»
    fila = {"id": 200, "type": "row", "title": "Año 2026", "collapsed": True,
            "gridPos": {"x": 0, "y": y0, "w": 24, "h": 1}, "panels": [
                grafica(201, "Consumo del edificio en el año (media semanal)", "Potencia media de cada semana (kW): línea base y con EMS, lo que da la red y lo que dan los paneles; en rojo, la demanda máxima de cada mes con EMS. Al pasar el cursor se ven los valores de esa semana.", Q_ANUAL["consumo"], "lineas", "kW", 0, y0 + 1, 24, 10),
                grafica(202, "Costo de operación por mes", "Factura de cada mes: energía comprada (los excedentes se acreditan) + cargo por demanda máxima + cargo fijo. Dentro de la barra, la energía consumida (kWh).", Q_ANUAL["costo"], "barras", "USD", 0, y0 + 11, 12, 10),
                grafica(203, "Consumo por tipo y mes", "Energía de cada mes por tipo: HVAC, iluminación y cargas de equipos (estas no se regulan). Izquierda: línea base; derecha: con EMS.", Q_ANUAL["tipos"], "barras", "kWh", 12, y0 + 11, 12, 10),
                grafica(204, "Demanda máxima de cada mes", "Pico de potencia de 15 min de cada mes (kW), que es lo que se cobra como cargo por demanda. Dentro de la barra, el valor. Al pasar el cursor se ven los dos.", Q_ANUAL["demanda"], "barras", "kW", 0, y0 + 21, 12, 9, label="kW"),
                grafica(205, "CO₂ por mes", "CO₂ de la energía comprada a la red (factor 0,31 kg/kWh) y el evitado por el EMS, en toneladas.", Q_ANUAL["co2"], "barras", "t CO₂", 12, y0 + 21, 12, 9, dec=1),
                grafica(206, "Irradiación solar por día", "Irradiación media de cada día (W/m²) del archivo meteorológico de Ciudad de Panamá, y su tendencia (media de 30 días): la temporada seca (enero–abril) tiene más sol que la lluviosa.", Q_ANUAL["irradiacion"], "lineas", "W/m²", 0, y0 + 30, 24, 8),
            ]}
    # primera pestaña del dashboard (antes de «Negocio»)
    pos = 0
    ref_y = 0
    fila["gridPos"]["y"] = ref_y
    for p in fila["panels"]:
        p["gridPos"]["y"] += ref_y - y0
    for p in d["panels"]:
        if p["gridPos"]["y"] >= ref_y:
            p["gridPos"]["y"] += 1
        for q in p.get("panels", []):
            if q["gridPos"]["y"] >= ref_y:
                q["gridPos"]["y"] += 1
    d["panels"].insert(pos, fila)
    f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    print("ems-resultados: fila «Año» con 6 gráficas")


def tiempo_real():
    f = SRC / "ems-tiempo-real.json"
    d = json.loads(f.read_text())
    d["panels"] = [p for p in d["panels"] if p.get("id") not in IDS]
    # la gráfica de consumo reemplaza a «Consumo pagado frente al límite» (id 9) en su sitio
    i9 = next(i for i, p in enumerate(d["panels"]) if p.get("id") == 9)
    g9 = d["panels"][i9]["gridPos"]
    d["panels"][i9] = grafica(9, "Consumo del día", "Día simulado en el Edificio 3D: línea base (sin EMS), pronóstico con EMS para todo el día, consumo real hasta la hora simulada, aporte de la red y de los paneles, y la demanda máxima del día.", Q_DIA["consumo"], "lineas", "kW", g9["x"], g9["y"], g9["w"], g9["h"])
    y = g9["y"] + g9["h"]
    nuevos = [
        grafica(210, "Costo de operación por hora", "Costo de la energía comprada en cada hora del día simulado, línea base frente a EMS. Dentro de la barra, la energía consumida (kWh).", Q_DIA["costo"], "barras", "USD", 0, y, 12, 9, dec=2),
        grafica(211, "Consumo por tipo y hora", "Energía de cada hora por tipo (HVAC, iluminación, cargas de equipos). Izquierda: línea base; derecha: con EMS.", Q_DIA["tipos"], "barras", "kWh", 12, y, 12, 9, dec=1),
        grafica(212, "CO₂ del día", "CO₂ acumulado de la energía comprada a la red en el día simulado (kg), línea base frente a EMS, y el evitado.", Q_DIA["co2"], "lineas", "kg CO₂", 0, y + 9, 12, 8, dec=1),
        grafica(213, "Irradiación solar del día", "Irradiación horizontal del día simulado (W/m²), del archivo meteorológico.", Q_DIA["irradiacion"], "lineas", "W/m²", 12, y + 9, 12, 8),
    ]
    alto = 17
    for p in d["panels"]:
        if p.get("id") != 9 and p["gridPos"]["y"] >= y:
            p["gridPos"]["y"] += alto
        for q in p.get("panels", []):
            if q["gridPos"]["y"] >= y:
                q["gridPos"]["y"] += alto
    for k, p in enumerate(nuevos):
        d["panels"].insert(i9 + 1 + k, p)
    f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
    print("ems-tiempo-real: consumo del día + 4 gráficas")


if __name__ == "__main__":
    resultados()
    tiempo_real()
