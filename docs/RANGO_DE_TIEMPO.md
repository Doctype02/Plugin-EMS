# Rango de tiempo de las gráficas (Tiempo real y Resultados)

Todas las gráficas de **Tiempo real** y de la pestaña **Año 2026** de **Resultados** siguen el selector de tiempo de
Grafana (arriba a la derecha). Esta nota es la convención para cualquier gráfica nueva en esos dashboards, la escriba
quien la escriba (personas u otras sesiones de Claude Code).

## Cómo se comporta

| Dashboard | Cómo se elige | Qué muestran las gráficas |
|---|---|---|
| Tiempo real | Nada (predeterminado) | El día completo que se simula en el Edificio 3D (variables ocultas `dia0` y `ahora`) |
| Tiempo real | Arrastrar sobre una gráfica (p. ej. 08:00–12:00) | Ese tramo de horas **del día del Edificio 3D** (variables ocultas `h0` y `h1`, 0–24); «Ver todo» vuelve al día completo |
| Resultados | Nada (predeterminado: 2–8 nov 2026) | Año 2026 completo |
| Resultados | Arrastrar sobre una gráfica, o el selector de tiempo | Ese tramo de 2026 (días u horas); «Ver todo» vuelve al rango anterior |

En Tiempo real **el selector de tiempo de Grafana está oculto**: el día que se simula no tiene por qué ser el de hoy
(el 3D puede estar en el 2 de diciembre mientras hoy es 5), y el calendario de Grafana confundía los dos. El tramo de
horas es siempre del día simulado y se mantiene al cambiar de día en la franja «Qué se está simulando».

**Las gráficas de barras no cambian con el tramo**: en Tiempo real siempre muestran el día completo (por horas) y en
Resultados siempre el año 2026 (por meses). El tramo sólo se elige y se aplica en las gráficas de líneas.

El paso se adapta a la longitud del rango para que las barras sigan legibles: horas en ≤ 3 días, días en ≤ 62 días y
meses en rangos más largos. Los indicadores del instante de Tiempo real (Consumo, Solar, Energía hoy, Costo de hoy…)
no cambian con el tramo.

## Bloque para una gráfica nueva

**Tiempo real** (Flux; requiere `import "date"` y `option location = timezone.location(name: "America/Panama")`).
Después del bloque se consulta `range(start: dia0, stop: dia1)` (o `stop: ahora` para lo ya simulado):

```flux
hoy0 = date.truncate(t: now(), unit: 1d)
sigue3d = true
dia3d = time(v: "${dia0}")
dia0 = date.add(d: duration(v: int(v: float(v: "${h0}") * 3600000000000.0)), to: dia3d)
dia1 = date.add(d: duration(v: int(v: float(v: "${h1}") * 3600000000000.0)), to: dia3d)
ahora_sim = int(v: time(v: "${ahora}"))
ahora = time(v: if ahora_sim < int(v: dia0) + 1000000000 then int(v: dia0) + 1000000000 else if ahora_sim > int(v: dia1) then int(v: dia1) else ahora_sim)
largo = int(v: dia1) - int(v: dia0)
paso_linea = if largo > int(v: 3d) then 1h else 5m
paso_barra = if largo > int(v: 62d) then 1mo else if largo > int(v: 3d) then 1d else 1h
// sólo en gráficas nativas de Grafana (timeseries), cuyo eje es el del selector:
off = if sigue3d then duration(v: int(v: hoy0) - int(v: dia3d)) else 0s   // |> timeShift(duration: off)
```

**Resultados**, pestaña Año 2026: consultar `range(start: ini, stop: fin)` y agregar con `paso_mes` / `paso_dia` /
`paso_semana`:

```flux
cerca = (a, b) => int(v: a) - int(v: b) < 60000000000 and int(v: b) - int(v: a) < 60000000000
por_defecto = cerca(a: v.timeRangeStart, b: 2026-11-02T05:00:00Z) and cerca(a: v.timeRangeStop, b: 2026-11-09T05:00:00Z)
ini = if por_defecto then 2026-01-01T05:00:00Z else v.timeRangeStart
fin = if por_defecto then 2027-01-01T05:00:00Z else v.timeRangeStop
largo = int(v: fin) - int(v: ini)
paso_mes = if largo > int(v: 62d) then 1mo else if largo > int(v: 3d) then 1d else 1h
paso_dia = if largo > int(v: 3d) then 1d else 1h
paso_semana = if largo > int(v: 120d) then 1w else if largo > int(v: 14d) then 1d else 1h
```

Reglas: no volver a escribir fechas fijas (`2026-01-01T05:00:00Z`) en `range()`; no llamar `mes`, `dia`, `linea` o
`barra` a nada del bloque (hay consultas que ya usan esos nombres para funciones). Se edita en
`deploy/arch/grafana/dashboards-src/` y se regenera con `tools/dashboards_pestanas.py`; si no hay un Grafana a mano para
regenerar, el mismo cambio de la consulta se aplica también en `deploy/arch/grafana/dashboards/` (las consultas son
idénticas en los dos sitios).
