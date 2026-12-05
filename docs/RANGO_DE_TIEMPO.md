# Rango de tiempo de las gráficas (Tiempo real y Resultados)

Todas las gráficas de **Tiempo real** y de la pestaña **Año 2026** de **Resultados** siguen el selector de tiempo de
Grafana (arriba a la derecha). Esta nota es la convención para cualquier gráfica nueva en esos dashboards, la escriba
quien la escriba (personas u otras sesiones de Claude Code).

## Cómo se comporta

| Dashboard | Rango del selector | Qué muestran las gráficas |
|---|---|---|
| Tiempo real | **Hoy** (predeterminado) | El día que se simula en el Edificio 3D, conectado a su reloj (variables ocultas `dia0` y `ahora`) |
| Tiempo real | Unas horas de hoy (p. ej. arrastrar sobre una gráfica para ampliar, o 08:00–12:00) | Ese mismo tramo horario del día del Edificio 3D |
| Tiempo real | Cualquier otro rango (p. ej. 1–7 mar 2015, en el calendario del selector) | Ese rango tal cual, con lo que la demostración haya simulado en esas fechas |
| Resultados | El predeterminado (2–8 nov 2026, el de «Semana tipo») | Año 2026 completo, por meses |
| Resultados | Cualquier otro rango | Ese rango; los datos anuales (medida `anual`) cubren 2026 |

El paso se adapta a la longitud del rango para que las barras sigan legibles: horas en ≤ 3 días, días en ≤ 62 días y
meses en rangos más largos (la potencia media del consumo semanal pasa a días o meses del mismo modo). Los
indicadores del instante de Tiempo real (Consumo, Solar, Energía hoy, Costo de hoy…) no cambian con el selector.

## Bloque para una gráfica nueva

**Tiempo real** (Flux; requiere `import "date"` y `option location = timezone.location(name: "America/Panama")`).
Después del bloque se consulta `range(start: dia0, stop: dia1)` (o `stop: ahora` para lo ya simulado):

```flux
hoy0 = date.truncate(t: now(), unit: 1d)
ini_r = int(v: v.timeRangeStart) - int(v: hoy0)
fin_r = int(v: v.timeRangeStop) - int(v: hoy0)
sigue3d = ini_r > -60000000000 and fin_r <= int(v: 1d) + 60000000000
dia3d = time(v: "${dia0}")
dia0 = if sigue3d then date.add(d: duration(v: if ini_r < 0 then 0 else ini_r), to: dia3d) else v.timeRangeStart
dia1 = if sigue3d then date.add(d: duration(v: if fin_r > int(v: 1d) then int(v: 1d) else fin_r), to: dia3d) else v.timeRangeStop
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
