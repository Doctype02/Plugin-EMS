# EMS Edificio — panel de Grafana (`doctype02-ems-panel`)

Panel de Grafana con el **edificio inteligente del Proyecto 2 en 3D isométrico**, según el modelo
OpenStudio/EnergyPlus del equipo: **5 plantas de 20 × 20 m** (PB, P1–P4, 2000 m²), **26 zonas acondicionadas**
(Z01–Z26) más el núcleo del elevador en cada planta, **6 unidades exteriores VRF** en la azotea, **5 PTAC** de
pared en los baños y, en la variante «con FV», **6 campos fotovoltaicos** sobre la losa de la P4. Cada zona
se colorea según la vista elegida y muestra el estado del
EMS (ocupación, HVAC, iluminación, potencia, alarmas). Reutiliza la base técnica del panel BMS
(`Doctype02/Plugin-BMS`): scaffolding de Grafana, encabezado de indicadores, insignias de estado,
sparklines y pantalla completa. El plano y los equipos son propios del edificio del EMS.

### El edificio

| Planta | Zonas                                                                                                                                                 | Climatización                                               |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| PB     | Z01 Recepción, Z02 Cubículos, Z03 Sala de conferencias (en L), Z04 Pasillo, Z05 Baños, **Z06 Cuarto de servidores** (única zona crítica, 22 °C fijos) | VRF-PB (Z01–Z04), VRF-SRV (Z06), PTAC-PB (Z05)              |
| P1–P4  | Oficina 1, Oficina 2, Oficina abierta (135 m²), Pasillo, Baños — P1 = Z07–Z11, P2 = Z12–Z16, P3 = Z17–Z21, P4 = Z22–Z26                               | VRF-P1…P4 (las 4 zonas que no son baño), PTAC-P1…P4 (baños) |

Los datos del panel (`src/building/modelData.ts`) **no se editan a mano**: los genera
`python tools/generar_modelo_panel.py` desde `config/edificio.yaml` (y el núcleo del elevador desde
`data/energyplus/modelo_parametros.json`). Tras cambiar el YAML, vuelva a generarlo y corra `npm run test:ci`:
una prueba compara los parámetros térmicos del panel con los de `ems/config.py::zonas`
(`src/building/__fixtures__/thermal_ref.json`, generado por el mismo script).

![Planta 2 con interiores animados y flujo de energía](docs/vista_estado_oscuro.png)

| Vista de conjunto con la planta de respaldo          | Corte de red: el edificio en la planta y los paneles |
| ---------------------------------------------------- | ---------------------------------------------------- |
| ![Edificio y planta](docs/vista_edificio_planta.png) | ![Corte de energía](docs/vista_corte_energia.png)    |

| Toma de carga escalonada tras la transferencia | Falla de una unidad VRF (azotea)       |
| ---------------------------------------------- | -------------------------------------- |
| ![Toma de carga](docs/vista_toma_de_carga.png) | ![Falla VRF](docs/vista_falla_vrf.png) |

| Detalle y control de una zona              | Control del edificio                         |
| ------------------------------------------ | -------------------------------------------- |
| ![Detalle](docs/vista_detalle_control.png) | ![Control](docs/vista_control_deslastre.png) |

| Controladores VRF/PTAC                         | ¿Qué pasaría si…? una zona a 28 °C durante 8 h |
| ---------------------------------------------- | ---------------------------------------------- |
| ![Controladores](docs/vista_controladores.png) | ![Qué pasaría si](docs/vista_que_pasaria.png)  |

| Las 3 líneas (L1, L2, L3): corriente, tensión y potencia | Vista exterior de noche                 |
| -------------------------------------------------------- | --------------------------------------- |
| ![Las 3 líneas](docs/vista_tres_lineas.png)              | ![Noche](docs/vista_exterior_noche.png) |

| En vivo: datos en tiempo real del gemelo (sábado, paneles cubriendo la carga) |
| ----------------------------------------------------------------------------- |
| ![En vivo](docs/vista_en_vivo.png)                                            |

En el dashboard «Edificio 3D (en vivo)» el panel lee InfluxDB (modo demostración desactivado). El edificio, el
título y la curva del día muestran el **consumo total**; los paneles se restan sólo para lo que se paga («Pagado
hoy», costo y la línea «Pagado» de la curva). El medidor general mide la importación de la red.

Lo que se elige en el panel en vivo (eventos simulados, personas fijadas, ajustes de unidades y de sensores,
controles manuales) se envía al gemelo, que lo guarda: sigue vigente al recargar la página, desde otro navegador
y tras reiniciar el servidor, y aparece en «Tiempo real» → «Simulación elegida en el Edificio 3D» con quién lo eligió
y cuánto le queda.

**Barra de tiempo (en vivo y en demostración).** Reproducir/pausar, velocidad (Real, 1 min/s, 10 min/s, 1 h/s),
días de la semana, calendario (año y mes con un clic, fecha escrita dd/mm/aaaa y teclado), hora del día y «Ahora». En vivo cada cambio mueve el reloj del gemelo digital del
servidor: el 3D, «Tiempo real» y los demás dashboards muestran los mismos datos (fechados con la hora real; la hora
simulada va en `ts_sim`) y la elección queda guardada. Mientras el gemelo aplica el cambio la barra dice «Aplicando…».

La tarjeta «Las 3 líneas» de la pestaña Resumen muestra la corriente, la tensión línea-neutro y la potencia de
L1, L2 y L3, el desbalance y la corriente por línea a lo largo del día (en escalones; al pasar el cursor se lee
el valor de cada línea). En vivo salen del medidor (`i_l1_a`…`i_l3_a`, `v_l*_v`, `p_l*_kw`, `desbalance_pct`); en
demostración se calculan con el mismo reparto que el gemelo: climatización y ascensor trifásicos equilibrados,
iluminación y tomacorrientes monofásicos por zona y el UPS de los servidores en L1. Los colores de las líneas
son los mismos que en el dashboard «Tiempo real».

Capturas de la versión 1.7 (modo demostración). La planta de respaldo (grupo electrógeno, tanque de diésel con su
nivel y tablero de transferencia) aparece junto al edificio en la vista de conjunto, y la tarjeta «Fuentes de
energía» muestra por dónde circula la potencia: red, planta, paneles y UPS de los servidores.

## Uso rápido

1. **Elige la hora** en la barra de tiempo: arrastra la hora del día (bandas de noche, jornada y punta
   tarifaria), cambia el día de la semana, pausa o acelera (tiempo real, 1 min/s, 10 min/s, 1 h/s).
   _Ahora_ vuelve a la hora real de Panamá.
2. **Explora**: pasa el mouse por una zona o por una unidad VRF de la azotea (ventana con capacidad, carga,
   potencia, COP, estado y zonas que atiende); clic en una zona para su detalle y control.
3. **Resumen** (pestaña por defecto): estado general, curva de demanda del día (medida y prevista) frente al
   límite, energía, costo y CO₂ del día, desglose HVAC/iluminación/equipos, tabla de zonas y medidor general.
4. **Controla** (pestaña _Control_): plano de zonas con su temperatura, parámetros del EMS con su efecto
   estimado, acciones rápidas de 5 min a 1 h, zonas en manual con el tiempo restante.
5. **Simula** (pestaña _Simular_): alarmas y accidentes, y «¿qué pasaría si…?».
6. Botón **?** del escenario: guía breve.

## Qué muestra

- **Edificio 3D** (SVG, sin dependencias), con un **selector de plantas** a la izquierda en forma de corte del
  edificio (Edificio, Azotea, P4…PB): cada fila muestra el peor estado de la planta (barra de color), la
  temperatura media, los kW y un indicador de alarmas. Al abrir el panel se muestra la planta de la alarma
  más grave (sin alarmas, la PB; opción _Planta inicial_). La escena se encuadra con el tamaño real del
  panel (nada recortado) y los rótulos tienen tamaño fijo en pantalla; se gira en pasos de 90°:
  - _Planta_ (vista explotada): una planta grande en corte con rótulos de zona «Z07 · Oficina 1 / 24.5°»
    (sin encimarse), contorno de cada zona con el color de su estado, muros de fondo completos y ventanas,
    fachada de vidrio con antepecho, divisiones bajas, el núcleo del elevador y el **interior de cada zona**
    (atenuado cuando la escala es pequeña): estaciones de los cubículos, escritorios de las oficinas y
    bancadas de la oficina abierta, mesa de la sala de conferencias (en L), mostrador y sofás de la
    recepción, racks del cuarto de servidores, cubículos y lavamanos de los baños (con su PTAC de pared) y
    plantas del pasillo. Apagada la vista explotada, la planta se ve por fuera.
  - _Azotea_: las 6 unidades VRF con su potencia y los 6 campos FV con su generación, a tamaño completo.
  - _Edificio_: el volumen apilado (PB abajo, azotea arriba) con cada planta como una franja separada; la
    fachada de cada zona lleva el color de la vista y una tarjeta por planta (estado, °C, kW, alarmas y
    evento activo) lleva a esa planta con un clic. Con la vista explotada apagada, el volumen es compacto.
- **Animaciones internas**:
  - personas sentadas en su puesto y ~30 % caminando hacia el pasillo y de regreso;
  - aire frío que baja de los difusores cuando el compresor enfría (difusor naranja y en pausa si el
    limitador de demanda lo bloquea);
  - halo de las luminarias según el nivel de dimerización;
  - LEDs de los racks parpadeando;
  - ventiladores de las unidades VRF girando (más rápido cuanto más potencia piden sus zonas);
  - montante eléctrica con flujo cuya velocidad sigue la potencia total.

  Botón ⏸ para pausarlas; se apagan solas con _prefers-reduced-motion_.

- **Seis vistas**:
  - _Estado_: verde, naranja, rojo o gris por zona; los críticos sin reconocer parpadean.
  - _Temperatura_: escala divergente respecto al setpoint (gris = dentro de ±0.5 °C).
  - _Ocupación_: personas sobre la planta.
  - _Potencia_: densidad en W/m².
  - _Iluminación_: nivel de dimerización.
  - _HVAC_: compresor enfriando, en espera, bloqueado por el limitador de demanda o apagado.
- Las **ventanas** se iluminan cuando la zona tiene luz encendida. **Azotea** con parapeto, escotilla y las
  **6 unidades VRF** (VRF-PB, VRF-P1…P4 y VRF-SRV) en una franja de mantenimiento junto al borde norte, con
  carcasa, rejillas del serpentín, ventiladores, tuberías de refrigerante y franja LED de estado: azul
  enfriando, naranja con compresores limitados por DR, gris en espera, rojo intermitente en falla. Ventana
  emergente al pasar el mouse. Los PTAC de los baños se listan en el detalle y la ventana de la zona.
- **Fotovoltaica** (variante con FV): 6 campos sobre la losa de la P4 dibujados como filas de módulos que
  cubren la fracción activa (60 %) de cada campo; el color y el brillo siguen la generación, con un rótulo
  `FV · kW`. Opción _Fotovoltaica en la azotea_: _Automático_ (en vivo se muestra si el medidor trae `p_fv_kw`;
  en demostración se simula con FV), _Con FV_ o _Sin FV_. El medidor y el _Resumen_ muestran la generación,
  la red neta (importación, o exportación si es negativa), la energía FV del día y la curva FV del día; el
  costo y el CO₂ del día se calculan sobre la energía neta.
- **Composición**: en la vista en corte las plantas ocupan la escena en diagonal y la azotea va en un
  recuadro en la esquina libre; sombras suaves bajo cada nivel, plaza con juntas, acceso y árboles discretos.
- **Brújula** con la orientación de la vista y la posición real del sol en Panamá a la hora simulada
  (elevación, azimut, irradiancia y temperatura exterior). Íconos de línea propios (sin emojis) y paleta
  sobria: el estado de cada zona es un tinte del piso con el color pleno en el borde y el rótulo.
- **Eventos** sobre el edificio: marcador sobre cada zona afectada, fuego y humo en un incendio, edificio
  oscurecido en un corte de energía, banner de emergencia con acciones.
- **Encabezado**: cuatro indicadores por vista (potencia, demanda de 15 min frente al límite, personas,
  alarmas, FP, corriente, energía del día, …).
- **Panel lateral**:
  - _Alarmas_: se pueden reconocer una a una o todas.
  - _Medidor_: P, Q, S, FP, V, I, barra de demanda frente al límite y desglose por uso.
  - _Detalle de zona_: métricas con tendencias, parámetros de diseño y alarmas de la zona.

## Control del edificio

Requiere rol **Editor** o **Admin** en Grafana y la opción _Permitir control del edificio_.

- **Por zona** (en el detalle): HVAC auto/encender/apagar, setpoint fijo (20–28 °C), nivel de luces,
  y cantidad de personas (los enchufes no se regulan), durante 5 min, 15 min, 30 min, 1 h o 4 h (tiempo simulado en demostración). El control manual tiene prioridad sobre las reglas
  del EMS y el limitador de demanda hasta que vence; _Volver a automático_ lo libera. Las zonas en manual
  muestran una insignia **M**. La zona crítica (Z06, cuarto de servidores) no se puede controlar.
- **Del edificio** (pestaña _Control_): plano de las 5 plantas (clic para controlar una zona), límite de
  demanda (potencia máxima del edificio: 170 kW; 42–561 kW, el rango que acepta Node-RED) y setpoint
  con ocupación del EMS (20–28 °C) con deslizador y campo numérico validados, y el efecto estimado (kW de
  HVAC por °C del modelo RC). Acciones rápidas _Pre-enfriar_, _Modo eco_, _Deslastre_ y _Cierre_ con
  duración elegible. Zonas en manual con barra de tiempo restante, y registro de comandos.
- **Confirmación y estado del envío**: aplicar parámetros, acciones rápidas, ocupación del edificio,
  _Todo a automático_ y apagar el HVAC de una zona piden confirmación en línea; un aviso fijo muestra
  _Enviando…_, _Aplicado_ o el error de Node-RED, y los controles quedan deshabilitados mientras se envía.
- **Modo demostración**: los comandos se aplican al simulador del navegador y el efecto se ve de inmediato
  (temperatura, potencia, demanda).
- **Modo en vivo**: el panel hace `POST` a _URL de control_ (por defecto `http://localhost:1880/ems/control`).
  El flujo de Node-RED valida el comando, lo publica en `ems/edificio1/ems/override` o
  `…/ems/parametros` y sus reglas lo respetan. El navegador del usuario debe poder llegar a esa URL (CORS
  habilitado en el flujo). La duración de los overrides se cuenta en tiempo real del servidor.

## Control de la cantidad de personas

Escenario de simulación (el EMS reacciona a las personas: luces, setpoint por ocupación, ventilación y calor
interno ≈ 75 W sensibles por persona):

- **Por zona** (detalle de la zona → _Personas_ → _Fijar_): número exacto de 0 al doble del aforo, durante
  5 min a 4 h. Con 0 la zona pasa a vacancia; sobre el aforo sube la carga térmica. Tiene prioridad sobre el
  horario y sobre el evento de sobreocupación.
- **Edificio** (pestaña _Control_ → _Personas en el edificio_): % del horario normal (Vacío 0 %, Media 50 %,
  Normal 100 %, Evento 130 %, hasta 200 %) durante 30 min a 8 h; _Según horario_ lo libera.
- Las zonas con personas fijadas aparecen en _En manual_ y con la marca de control manual.
- En vivo: `POST /ems/control {tipo: "ocupacion", zona | "*", personas | porcentaje, duracion_min}` →
  Node-RED → `ems/edificio1/sim/control {accion: "ocupacion", …}` → gemelo en Python
  (`Edificio.fijar_ocupacion`).

## Simular alarmas, accidentes y «¿qué pasaría si…?»

Pestaña **Simular** → _Alarmas y accidentes_: se elige el evento, dónde (plano de zonas, o una de las 6 VRF o
los 5 PTAC),
intensidad y duración, y se inicia. El gemelo aplica el efecto físico y el supervisor emite las alarmas:

| Evento                     | Efecto en el gemelo                                                                                                                                    | Alarmas                                                 |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| Incendio                   | Central de incendio: climatización de todo el edificio detenida (NFPA 90A), evacuación en 5 min, iluminación de evacuación, 150 kW de calor en la zona | `INCENDIO`, `TEMP_ALTA`                                 |
| Corte de energía           | Medidor de acometida en 0, sólo la carga crítica (servidores) en UPS durante la autonomía elegida, sin climatización; la FV se desconecta              | `CORTE_ENERGIA`, `EN_UPS` (zona `EDIF`) → `UPS_AGOTADO` |
| Falla de unidad VRF / PTAC | Todas sus zonas sin enfriamiento (libre flotación RC)                                                                                                  | `FALLA_VRF`, `TEMP_ALTA`                                |
| Falla de terminal          | Una zona sin enfriamiento                                                                                                                              | `FALLA_TERMINAL`                                        |
| Puerta o ventana abierta   | Aire exterior caliente y húmedo                                                                                                                        | `PUERTA_ABIERTA`                                        |
| Falla de sensor            | Lectura congelada → modo seguro                                                                                                                        | `SENSOR_CONGELADO`                                      |
| Ola de calor               | Exterior +1…8 °C                                                                                                                                       | `OLA_CALOR`, `PICO_DEMANDA`                             |
| Sobreocupación             | Personas sobre el aforo                                                                                                                                | `SOBREOCUPACION`                                        |
| Pico de carga              | kW extra de equipos (el limitador responde)                                                                                                            | `CARGA_EXTRA`, `DR_ACTIVO`                              |

La temperatura sin enfriamiento usa el modelo RC calibrado de cada zona
(`T = Teq + (T0 − Teq)·e^(−t/τ)`, con UA, infiltración, terreno, losas entre plantas y capacitancia de
`model.ts`, iguales a `ems/config.py::zonas`).

_¿Qué pasaría si…?_ (`building/projection.ts`, `building/comfort.ts`):

- **Temperatura sostenida**: una zona a X °C durante H horas → PMV/PPD (ISO 7730), pérdida de rendimiento
  (Seppänen et al. 2006, ≈ 2 %/°C sobre 25 °C) y su costo, energía extra o ahorrada; en servidores, rango
  ASHRAE TC 9.9 (18–27 °C, A1 ≤ 32 °C), factor X de fallas y vida de las baterías del UPS (mitad por cada
  8 °C sobre 25 °C).
- **Sin enfriamiento**: curva de temperatura y minutos hasta cada umbral (26/28/30 °C; 27/32/35 °C en
  servidores), con botón para simularlo en el edificio.
- **Ola de calor**: energía, costo, pico y horas sobre el límite de demanda durante 1, 3 o 7 días.

Supuestos económicos: 7.5 USD/h de costo laboral y el promedio de las tarifas de punta y fuera de punta del
YAML (editables en `projection.ts`).

En **modo en vivo** el evento se envía a Node-RED (`POST /ems/control {tipo: "evento"}`), que lo publica en
`ems/edificio1/sim/control` y lo aplica el gemelo en Python (`ems/eventos.py`).

## Modo demostración

Activado por defecto. Simula el edificio en el navegador con la misma lógica que el EMS en Python
(`ems/control.py`): ocupación de 8 a 18 h (baños y pasillos con su propio horario), setpoints por ocupación
(24/27 °C), pre-enfriamiento de 60 min, termostato con histéresis, luz natural, luces apagadas en zonas vacías y limitador
de demanda (170 kW, sobre la importación neta si hay FV). Incluye las cargas fijas del modelo (ascensor
14.86 kW × horario `elevador`, extractores de los baños) y, con FV, la generación
`Σárea × 0.6 × 0.24 × 0.96 × G/1000` (≈ 55 kW a 1000 W/m²). La opción _Control simulado_ → _Línea base E+_
reproduce la operación del modelo EnergyPlus: setpoint constante 22 °C las 24 h (baños 24 °C, servidores 22 °C
fijos), luces y equipos por horario, ventiladores continuos y sin limitador (pico ≈ 130 kW).
La hora, el día y la velocidad se eligen en la barra de tiempo (_Velocidad inicial_ en las opciones; la
pantalla se refresca 5 veces por segundo cuando se acelera). Cada día laborable inyecta un incidente distinto
para que se vean las alarmas:

- sensor congelado en los cubículos (Z02);
- falla del terminal VRF de la Oficina 1 P2 (Z12);
- sala de conferencias (Z03) por encima de su aforo.

Se desactivan en _Simular → Incidentes de demostración diarios_.

## Modo en vivo (InfluxDB)

Apague _Datos de demostración_ y agregue estas consultas Flux al panel, con el datasource InfluxDB (Flux,
uid `ems-influx`). El esquema de datos está en [`../docs/CONTRATO.md`](../docs/CONTRATO.md). El panel acepta
tanto formato ancho (`pivot`) como largo (etiquetas `_field`/`_measurement`).

```flux
// A — zonas (último valor + tendencia para el detalle)
from(bucket: "ems")
  |> range(start: v.timeRangeStart, stop: v.timeRangeStop)
  |> filter(fn: (r) => r._measurement == "zona" and r.escenario == "live")
  |> aggregateWindow(every: 5m, fn: last, createEmpty: false)
  |> pivot(rowKey: ["_time", "zona"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
```

```flux
// B — medidor general
from(bucket: "ems")
  |> range(start: v.timeRangeStart, stop: v.timeRangeStop)
  |> filter(fn: (r) => r._measurement == "medidor" and r.escenario == "live")
  |> aggregateWindow(every: 5m, fn: last, createEmpty: false)
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
```

```flux
// C — estado del EMS (DR, límite, latencia)
from(bucket: "ems")
  |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "ems" and r.escenario == "live")
  |> last()
  |> pivot(rowKey: ["_time"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
```

```flux
// D — alarmas (se consideran activas las de la última hora)
from(bucket: "ems")
  |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "alarma" and r.escenario == "live")
  |> pivot(rowKey: ["_time", "zona", "codigo", "nivel"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
```

```flux
// E — unidades VRF/PTAC (pestaña Controladores; opcional: sin ella se estima con las zonas)
from(bucket: "ems")
  |> range(start: -1h)
  |> filter(fn: (r) => r._measurement == "unidad" and r.escenario == "live")
  |> last()
  |> pivot(rowKey: ["_time", "unidad"], columnKey: ["_field"], valueColumn: "_value")
  |> group()
```

Como el simulador corre más rápido que el reloj real, use el rango `now/d` → `now/d+1d`.

### Controladores

La pestaña _Controladores_ lista las 11 unidades (6 VRF + 5 PTAC) con potencia, carga, COP real, modo y zonas,
y permite ajustar su controlador local: encender/apagar, modo (_Auto_, _Frío local_, _Ventilación_), capacidad
máxima, setpoint propio y factor de COP, por un tiempo o hasta liberar. En el detalle de cada zona, _Datos del
sensor_ compara lo que lee el controlador con el valor real y permite forzar la lectura (desfase o valor fijo
de temperatura, HR, presencia, congelado). La unidad VRF-SRV y la zona Z06 (servidores) piden confirmación.
Contrato: `tipo: "unidad"` y `tipo: "sensor"` en [`../docs/CONTRATO.md`](../docs/CONTRATO.md) §2.1.

## Desarrollo

```bash
npm ci
```

```bash
npm run dev        # webpack en modo watch
```

```bash
npm run test:ci    # pruebas unitarias (modelo vs. Python, simulador, FV, eventos, confort, reloj, control…)
```

```bash
npm run build      # dist/ listo para /var/lib/grafana/plugins/doctype02-ems-panel
```

```bash
npm run server     # Grafana de desarrollo con el dashboard aprovisionado (requiere Docker)
```

```bash
npm run e2e        # pruebas e2e con @grafana/plugin-e2e (requiere el servidor anterior)
```

El plugin no está firmado. Grafana debe permitirlo con
`GF_PLUGINS_ALLOW_LOADING_UNSIGNED_PLUGINS=doctype02-ems-panel`. Cualquier cambio en `src/plugin.json`
requiere reiniciar el servidor de Grafana.

| Archivo                                                   | Contenido                                                                                    |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| `src/building/model.ts`                                   | Tipos del edificio y funciones derivadas (parámetros térmicos, potencia FV)                  |
| `src/building/modelData.ts`                               | Datos generados por `tools/generar_modelo_panel.py` desde `config/edificio.yaml` (no editar) |
| `src/building/iso.ts`                                     | Proyección isométrica, rotación, vista explotada y orden de pintado                          |
| `src/building/telemetry.ts`                               | Tipos, lectura de data frames según el contrato y estado por zona                            |
| `src/building/simulator.ts`                               | Simulador determinista para el modo demostración                                             |
| `src/building/views.ts`                                   | Escalas de color, leyendas y rótulos por vista                                               |
| `src/building/interior.ts`                                | Mobiliario, puestos, difusores y luminarias de cada zona                                     |
| `src/building/control.ts`                                 | Comandos del operador: validación, overrides locales y envío a Node-RED                      |
| `src/components/Building3D.tsx`                           | Escena SVG: pisos, vista exterior, montante eléctrica                                        |
| `src/components/ZoneInterior.tsx`                         | Zona en corte con interiores y animaciones                                                   |
| `src/components/Rooftop.tsx`                              | Unidades exteriores VRF con ventiladores animados y campos fotovoltaicos                     |
| `src/components/ZoneControl.tsx`, `BuildingControl.tsx`   | Controles por zona y del edificio                                                            |
| `src/building/events.ts`                                  | Catálogo de eventos simulados (fallas, accidentes, condiciones extremas)                     |
| `src/building/comfort.ts`                                 | PMV/PPD, rendimiento, factor X de ASHRAE, vida de baterías                                   |
| `src/building/projection.ts`                              | «¿Qué pasaría si…?»: temperatura sostenida, libre flotación, ola de calor                    |
| `src/building/clock.ts`                                   | Reloj de la simulación (hora, día, velocidad)                                                |
| `src/components/TimeBar.tsx`                              | Barra de tiempo                                                                              |
| `src/components/SimulatePanel.tsx`, `EmergencyBanner.tsx` | Pestaña Simular y banner de emergencia                                                       |
| `src/components/ZoneMiniMap.tsx`, `MiniChart.tsx`         | Plano de zonas y gráfico liviano                                                             |
| `src/components/VrfTooltip.tsx`, `HelpOverlay.tsx`        | Ventana de las unidades VRF y guía de uso                                                    |
| `src/components/EmsPanel.tsx`                             | Panel: encabezado, controles, panel lateral y tooltip                                        |
