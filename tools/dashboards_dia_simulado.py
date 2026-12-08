"""Hace que las consultas de los dashboards en vivo muestren el DÍA SIMULADO en el Edificio 3D.

El servicio ems-demo escribe los datos con la hora simulada (escenario `sim`) y el reloj de la simulación en la
medida `reloj` (hora real). Cada consulta busca qué día se simula, toma sólo los datos de ese día y los dibuja sobre
el eje de hoy (timeShift), y las tarjetas «ahora» leen el último dato hasta la hora simulada.

Uso: python tools/dashboards_dia_simulado.py  (sobre deploy/arch/grafana/dashboards-src; idempotente)
"""
import json
import re
from pathlib import Path

RAIZ = Path(__file__).resolve().parents[1]
FUENTES = ["ems-tiempo-real"]  # Zonas y Alarmas se eliminaron (05/12/2026)
MARCA = "// día que se está simulando en el Edificio 3D"

PRE = f'''option location = timezone.location(name: "America/Panama")

{MARCA} (variables del dashboard dia0/ahora, leídas una vez por refresco del reloj
// de la simulación): sus datos se dibujan sobre el eje de hoy
dia0 = time(v: "${{dia0}}")
dia1 = date.add(d: 1d, to: dia0)
ahora = time(v: "${{ahora}}")
off = duration(v: int(v: date.truncate(t: now(), unit: 1d)) - int(v: dia0))
'''

VAR_Q = """import "array"
import "date"
import "timezone"

option location = timezone.location(name: "America/Panama")

r = from(bucket: "ems")
  |> range(start: -15m)
  |> filter(fn: (r) => r._measurement == "reloj" and r.escenario == "live" and r._field == "t_sim_ms")
  |> last()
  |> findColumn(fn: (key) => true, column: "_value")
t = if length(arr: r) > 0 then time(v: int(v: r[0]) * 1000000) else now()
array.from(rows: [{_value: string(v: %s)}])"""


def variables():
    """Variables ocultas con el día simulado: se consultan una vez por refresco (no en cada panel)."""
    def var(nombre, expr):
        # skipUrlSync False + allowCustomValue: el panel de sincronización las fija por la URL al instante
        return {"type": "query", "name": nombre, "label": nombre, "hide": 2, "refresh": 2,
                "datasource": {"type": "influxdb", "uid": "ems-influx"}, "query": VAR_Q % expr,
                "definition": "", "skipUrlSync": False, "allowCustomValue": True, "current": {}, "options": []}
    return [var("dia0", "date.truncate(t: t, unit: 1d)"), var("ahora", "date.add(d: 1s, to: t)")]


PRE_ANTERIOR = re.compile(r"option location = .*?\n\n// día que se está simulando en el Edificio 3D.*?\noff = duration\(.*?\)\n", re.S)


def transformar(q: str) -> str:
    if MARCA in q and "${dia0}" not in q:
        # versión anterior (buscaba el reloj en cada consulta): se cambia por las variables del dashboard
        return PRE_ANTERIOR.sub(lambda m: PRE, q, count=1)
    if MARCA in q or "from(bucket" not in q:
        return q
    if any(m in q for m in ('"simulacion"', '"reloj"', '"auditoria"', '"kpi"', '"pronostico"')):
        return q
    imports = re.findall(r'^import "[^"]+"\n', q, flags=re.M)
    cuerpo = re.sub(r'^import "[^"]+"\n', "", q, flags=re.M)
    cuerpo = re.sub(r'^option location = .*\n', "", cuerpo, flags=re.M).lstrip("\n")
    cuerpo = cuerpo.replace('r.escenario == "live"', 'r.escenario == "sim"')
    # el desplazamiento al eje de hoy va después de los filtros (sólo sobre los datos de la gráfica)
    cuerpo = re.sub(r"range\(start: v\.timeRangeStart, stop: v\.timeRangeStop\)\n((?:  \|> filter\(.*\n)*)",
                    lambda m: "range(start: dia0, stop: dia1)\n" + m.group(1) + "  |> timeShift(duration: off)\n", cuerpo)
    cuerpo = cuerpo.replace("range(start: date.truncate(t: now(), unit: 1d))", "range(start: dia0, stop: ahora)")
    cuerpo = re.sub(r"range\(start: -\d+[smhd]\)", "range(start: dia0, stop: ahora)", cuerpo)
    imp = sorted(set(imports) | {'import "date"\n', 'import "timezone"\n'})
    return "".join(imp) + "\n" + PRE + "\n" + cuerpo


def recorrer(o, n):
    if isinstance(o, dict):
        for k, v in o.items():
            if k == "query" and isinstance(v, str):
                nuevo = transformar(v)
                if nuevo != v:
                    o[k] = nuevo
                    n[0] += 1
            else:
                recorrer(v, n)
    elif isinstance(o, list):
        for v in o:
            recorrer(v, n)


def main():
    for nombre in FUENTES:
        f = RAIZ / "deploy/arch/grafana/dashboards-src" / f"{nombre}.json"
        d = json.loads(f.read_text())
        n = [0]
        recorrer(d.get("panels", []), n)
        # el eje de las gráficas es el día de hoy (00:00–24:00), sobre el que se dibuja el día simulado
        d["time"] = {"from": "now/d", "to": "now/d"}
        lista = [v for v in d.setdefault("templating", {}).setdefault("list", []) if v.get("name") not in ("dia0", "ahora")]
        d["templating"]["list"] = variables() + lista
        f.write_text(json.dumps(d, ensure_ascii=False, indent=2) + "\n")
        print(f"{nombre}: {n[0]} consultas al día simulado")


if __name__ == "__main__":
    main()
