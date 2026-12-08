# EMS digital para edificio inteligente — Proyecto 2

UTP · Facultad de Ingeniería Eléctrica · Producción de la Energía Eléctrica (0877) · II Semestre 2026

Sistema de Gestión de Energía (EMS) para el edificio de oficinas del proyecto en **Ciudad de Panamá**
(5 plantas, 2000 m², 26 zonas acondicionadas, 6 sistemas VRF y 5 PTAC; variante con 55 kWp fotovoltaicos),
con los parámetros del modelo **OpenStudio/EnergyPlus** del equipo (`Edificio_Sin_EMS` y `Edificio_Sin_EMS_ConPV`,
importados en `data/energyplus/`, clima EPW Panamá-Albrook TMYx 2011–2025).

Qué incluye:

- **Gemelo digital** del edificio validado contra EnergyPlus (ASHRAE Guideline 14): modelo térmico de aire y
  masa por zona, compresores inverter con rampa y pico de arranque, medidor trifásico con las tres líneas.
- **EMS por reglas** (19 reglas, idénticas en Python y Node-RED): horario y ocupación, encendido escalonado por
  planta, rampa de consigna, luz natural, apagado de luces en zonas vacías, límite de demanda, protecciones y modo emergencia.
- **Planta de respaldo**: generador diésel de 150 kVA (137,5 kVA / 110 kW continuos) con transferencia automática, UPS de los servidores y
  paneles solares en paralelo durante un corte, con toma de carga escalonada.
- **Plataforma IoT** (MQTT + Node-RED + InfluxDB + Grafana): cuatro dashboards con pestañas (Edificio 3D, Tiempo real, Reglas y Resultados) y un panel 3D propio.
- **Resultados y negocio**: escenarios comparados, pronóstico, KPIs técnico-económicos (VPN, TIR, recuperación).
- **Operación segura**: HTTPS, órdenes sólo con sesión, auditoría, copias de seguridad y alertas.

- Plan y división del trabajo: [`docs/PLAN.md`](docs/PLAN.md)
- Contrato de interfaces (MQTT / InfluxDB / variables): [`docs/CONTRATO.md`](docs/CONTRATO.md)
- Encargo del agente de infraestructura: [`docs/AGENTE_INFRA.md`](docs/AGENTE_INFRA.md)
- Despliegue en Arch Linux (systemd): [`docs/DESPLIEGUE_ARCH.md`](docs/DESPLIEGUE_ARCH.md) · plantillas en `deploy/arch/`
- Resultados generados: [`resultados/RESUMEN.md`](resultados/RESUMEN.md)
- Informe técnico: [`docs/INFORME.md`](docs/INFORME.md) · hoja de ruta a un edificio real: [`docs/PILOTO.md`](docs/PILOTO.md)
- Planta de respaldo (generador, UPS y paneles en un corte): [`docs/PLANTA_RESPALDO.md`](docs/PLANTA_RESPALDO.md)
- Seguridad y operación (HTTPS, auditoría, copias, alertas): [`deploy/seguridad/README.md`](deploy/seguridad/README.md)

## Arquitectura

```
clima ─┐                       ┌──────── Node-RED (reglas EMS, nodered/flows.json)
ocupac.├─► gemelo digital ──MQTT┤
       │   (ems/edificio.py)   └──────── comandos ─► actuadores (setpoint, HVAC, luces, enchufes)
       │          │
       │          └── InfluxDB ──► Grafana (tiempo real, zonas, alarmas, resultados)
       └─► escenarios offline (Python) ─► resultados/*.csv, *.png, RESUMEN.md
```

| Módulo | Qué hace |
|---|---|
| `ems/edificio.py` | Modelo térmico 2R2C por zona (aire + masa), compresores inverter con rampa, termostato con histéresis, DCV, cargas, sensores con fallas, medidor (P, Q, S, FP, V, I, demanda 15 min) y planta de respaldo (generador, UPS, paneles en paralelo) |
| `ems/control.py` | Línea base, Reglas (19 reglas: horario, ocupación, aire apagado fuera de horario, pre-enfriamiento escalonado, rampa de consigna, luz natural, standby, protecciones y modo emergencia), Reglas+DR (rotación de compresores + deslastre), MPC simplificado; supervisor de alarmas y modo seguro |
| `ems/pronostico.py` | Pronóstico día siguiente: regresión, persistencia, SARIMAX; MAE / RMSE / MAPE |
| `ems/kpi.py` | Energía, pico, confort, CO₂, VPN, TIR, payback, ROI, costo del kWh evitado, escalamiento Panamá |
| `ems/escenarios.py` | Comparación de escenarios, 10 pruebas normales/anómalas con criterios, sensibilidad |
| `ems/live.py` | Modo en vivo por MQTT (+ InfluxDB) |
| `ems/energyplus_bridge.py` | Puente Python–EnergyPlus (pyenergyplus) con el mismo controlador |
| `nodered/src/*.js` → `flows.json` | Las mismas reglas en Node-RED; `ems/nodered.py` verifica paridad exacta con Python |
| `ems/validacion.py` | Validación y calibración contra EnergyPlus: usos finales, pico, NMBE y CV(RMSE) horarios (ASHRAE G14) |
| `tools/importar_energyplus.py` | Importa el modelo E+ (in.idf, eplusout.sql, floorplan.json, EPW; con y sin FV) a `data/`: series de validación y parámetros de zonas, envolvente, VRF/PTAC y FV (`modelo_parametros.json`) |
| `grafana-ems-panel/` | Panel de Grafana propio: edificio inteligente en 3D (5 plantas, 26 zonas, azotea con 6 unidades VRF y paneles FV) con interiores animados, 6 vistas, barra de tiempo (hora, día, velocidad), alarmas, medidor, **control del edificio**, **simulación de alarmas y accidentes** y **«¿qué pasaría si…?»** (confort ISO 7730, rendimiento, riesgo de servidores); modo demostración o datos de InfluxDB |
| `nodered/src/override.js`, `http_control.js` | Control manual: overrides con prioridad sobre las reglas y endpoint `POST /ems/control` con CORS |
| `ems/eventos.py` | Eventos simulados en el gemelo (incendio, corte de energía con planta de respaldo, falla de la planta, falla VRF/terminal, sensor, ola de calor, sobreocupación, pico de carga) |
| `tools/generar_dashboard_reglas.py`, `tools/dashboards_pestanas.py` | Generan los dashboards de Grafana con pestañas (esquema v2) desde `config/edificio.yaml` y `deploy/arch/grafana/dashboards-src/` |
| `deploy/seguridad/`, `deploy/arch/ems-backup.*`, `deploy/arch/grafana/alertas-ems.yaml` | HTTPS con proxy (las órdenes sólo pasan con sesión de Grafana), copia de seguridad diaria y reglas de alerta |

## Dashboards de Grafana

Seis dashboards con la misma barra de enlaces y pestañas: **Edificio 3D** (gemelo en vivo a pantalla completa),
**Tiempo real** (Resumen · Energía y EMS · Climatización · Respaldo), **Zonas**, **Alarmas** (con la auditoría de
órdenes), **Reglas** (las 19 reglas del EMS, sus parámetros y cuándo actúa cada una) y **Resultados** (con la
pestaña «Negocio»: ahorro anual, inversión, recuperación, VPN, TIR y flujo de caja a 10 años).

**Una sola simulación para todos los dashboards.** Lo que se elige en el Edificio 3D (día, hora, velocidad,
eventos, controles manuales, personas) se guarda en el servicio `ems-demo` del servidor, que corre el mismo
simulador y escribe los datos en InfluxDB: «Tiempo real» muestra exactamente lo que se ve en
el 3D y, arriba, «Qué se está simulando» (día, hora y velocidad). La demostración sigue las mismas reglas y tiempos
que el gemelo en Python (planta de 1 min, vuelta a la red secuencial, rampas, 25 % de luz en servidores). El
gemelo (`ems-simulador`) también puede alimentar los dashboards, pero nunca los dos a la vez.

El edificio 3D muestra el **consumo total** del edificio. Para lo que se paga (energía pagada, costo, demanda
facturable y resultados) se resta lo que producen los paneles solares: consumo − FV = importación de red, que es
lo que mide el medidor general de la acometida («Balance energético de hoy» muestra la resta).

**Rango de tiempo.** Las gráficas de «Tiempo real» y de «Año 2026» (Resultados) siguen el selector de tiempo de
Grafana: en «Hoy», Tiempo real muestra el día del Edificio 3D; con otro rango (p. ej. una semana de 2015), ese rango.
En Resultados, el rango predeterminado muestra el año 2026 por meses y cualquier otro rango lo acota. Convención para
gráficas nuevas: [docs/RANGO_DE_TIEMPO.md](docs/RANGO_DE_TIEMPO.md).

### Capturas

| Tiempo real: consumo en escalones, las tres fuentes y las 3 líneas | Respaldo: planta, combustible, UPS y ficha de diseño |
|---|---|
| ![Tiempo real](docs/img/dash_tiempo_real.png) | ![Respaldo](docs/img/dash_respaldo.png) |

| Reglas: qué hace el EMS ahora | Reglas → Secuencia: arranque escalonado y rampas |
|---|---|
| ![Reglas](docs/img/dash_reglas.png) | ![Secuencia](docs/img/dash_reglas_secuencia.png) |

| Catálogo de las 19 reglas | Zonas | Alarmas y auditoría |
|---|---|---|
| ![Catálogo](docs/img/dash_reglas_catalogo.png) | ![Zonas](docs/img/dash_zonas.png) | ![Alarmas](docs/img/dash_alarmas.png) |

| Resultados: comparación de estrategias | Negocio: ahorro, inversión y flujo de caja |
|---|---|
| ![Resultados](docs/img/dash_resultados.png) | ![Negocio](docs/img/dash_negocio.png) |

## Panel 3D de Grafana

| Operación normal (planta 2) | Corte de red: planta de respaldo y paneles |
|---|---|
| ![Panel EMS 3D](grafana-ems-panel/docs/vista_estado_oscuro.png) | ![Corte de energía](grafana-ems-panel/docs/vista_corte_energia.png) |

El panel (dashboard «Edificio 3D (en vivo)») lee los datos en tiempo real del gemelo desde InfluxDB y dibuja el
edificio de 5 plantas con sus 26 zonas, la azotea con los VRF y los paneles, y la planta de
respaldo junto a la fachada (grupo electrógeno, tanque de diésel y tablero de transferencia).

Ver [`grafana-ems-panel/README.md`](grafana-ems-panel/README.md) (compilar con `npm ci && npm run build`).

## Uso rápido

```bash
pip install -r requirements.txt
```

```bash
python -m ems todo          # todo el análisis → resultados/ (≈1 min)
```

```bash
pytest -q                   # 38 pruebas
```

Comandos individuales: `auditoria`, `pronostico`, `escenarios`, `pruebas`, `sensibilidad`, `paridad`,
`live`, `exportar`, `energyplus`. Cualquier parámetro de `config/edificio.yaml` se puede variar sin editar el archivo:

```bash
python -m ems --set ems.limite_demanda_kw=150 --set tarifa.precio_punta_usd_kwh=0.28 escenarios
```

### Modo en vivo (demo)

Con la plataforma de `infra/` levantada (ver `docs/AGENTE_INFRA.md`) el servicio `simulador` arranca solo.
Sin Docker, con un Mosquitto local:

```bash
python tools/nodered_stub.py --port 1883 &          # sustituto de Node-RED (mismo JS)
```

```bash
python -m ems live --control externo --velocidad 300
```

`--control interno` usa las reglas Python sin Node-RED; `--control baseline` simula el edificio sin EMS.

### EnergyPlus

```bash
export ENERGYPLUS_DIR=/ruta/EnergyPlus-24-2-0
```

```bash
python -m ems energyplus --idf data/energyplus/modelo/in.idf --epw data/clima/PAN_PO_Panama-Albrook.Gelabert.Intl.AP.783842_TMYx.2011-2025.epw
```

`config/energyplus_mapa_5zone.yaml` permite probar el puente con el ejemplo `5ZoneAirCooled.idf` de EnergyPlus.

## Modelo del edificio y validación contra EnergyPlus

Parámetros tomados de los modelos del equipo (`Edificio_Sin_EMS` y `Edificio_Sin_EMS_ConPV`) con
`tools/importar_energyplus.py`: geometría (floorplan.json: PB y P1–P4 de 20 × 20 m), cargas internas por zona,
horarios `BASE_*`/`TEMP_*` (el modelo sin EMS enfría a 22 °C las 24 h; baños a 24 °C), envolvente (muro U 2.48,
techo U 0.61, losa U 4.02, vidrio tintado U 5.71 / SHGC 0.50), 21 terminales VRF en 6 sistemas y 5 PTAC
autodimensionados, ascensor, FV y clima EPW de Panamá. El COP estacional y los parámetros efectivos del modelo
RC se calibran contra la serie horaria de E+ (`python -m ems calibrar`).

| Uso final anual | EnergyPlus | Gemelo digital | Diferencia |
|---|---|---|---|
| Enfriamiento | 318.9 MWh | 286.2 MWh | −10.3 % |
| Ventiladores | 74.9 MWh | 76.0 MWh | +1.6 % |
| Iluminación | 60.6 MWh | 60.9 MWh | +0.5 % |
| Equipos (incl. ascensor) | 98.1 MWh | 87.7 MWh | −10.6 % |
| **Total** | **552.5 MWh** | **521.4 MWh** | **−5.6 %** |

Serie horaria anual: NMBE 5.6 %, CV(RMSE) 13.5 % → **cumple ASHRAE Guideline 14** (±10 %, ≤ 30 %).
Pico anual: 132.7 kW (E+) frente a 114.3 kW. FV (variante ConPV): NMBE < 1 % frente a la generación de E+
(101 MWh/año). El gemelo usa un modelo de dos nodos por zona (aire + masa térmica) con compresores inverter en
rampa; para compararse con E+ usa el terreno a 18 °C del modelo original y para operar, 27 °C.
`python -m ems validar` regenera la tabla y la figura.

## Resultados principales (4 semanas tipo con el EPW, `python -m ems todo`)

Tarifa: 0,15672 USD/kWh, cargo por demanda de 15,03 USD/kW·mes y cargo fijo de 10,03 USD/mes.

Energía, costo y demanda se miden como el medidor de la distribuidora: **promedios de intervalos de 15 min** del
consumo y de los paneles (la red se calcula sobre esos promedios; kWh = Σ intervalos × 15/60).

**Consumo pagado** = carga del edificio − producción de los paneles solares (55 kWp, 7,3 MWh en las 4 semanas).
Es lo que entra por la acometida y se factura; los excedentes se acreditan a 0,10 USD/kWh. El ahorro se compara
contra el mismo edificio sin EMS y con los mismos paneles, así que la inversión es sólo la del EMS:

| Escenario | Consumo pagado 4 sem. (kWh) | Demanda máx. 15 min (kW) | Confort (%) | Ahorro (%) | Pico evitado (kW) | Ahorro anual (USD) | Payback (años) |
|---|---|---|---|---|---|---|---|
| Sin EMS (operación del modelo E+) | 36 323 | 112.2 | 100.0 | — | — | — | — |
| Reglas | 17 580 | 93.0 | 98.5 | 51.6 | 19.2 | 43 907 | 1.4 |
| Reglas + DR (límite 170 kW) | 17 580 | 93.0 | 98.5 | 51.6 | 19.2 | 43 907 | 1.4 |
| MPC | 17 446 | 93.5 | 98.7 | 52.0 | 18.7 | 44 092 | 1.4 |

Estrategia desplegada (Reglas + DR): inversión 58 800 USD, VPN a 10 años ≈ 238 000 USD, TIR 71 %, 76 t de CO₂
evitadas al año. Los enchufes no se regulan, así que no aportan ahorro (sólo se cortan en contingencia).

Referencia, carga del edificio sin restar los paneles: 43 632 kWh sin EMS y 23 236 kWh con Reglas (−46,7 %),
demanda de 131,4 y 107,9 kW (`python -m ems todo` guarda las dos variantes en `resultados/kpi_escenarios.csv`).

Los ahorros de energía vienen de apagar el aire fuera de horario (el modelo sin EMS mantiene 22 °C las 24 h con
los ventiladores encendidos), del setpoint de 24 °C con ocupación, y del apagado de luces. Los enchufes no se regulan (siguen su horario de uso con y sin EMS; sólo se cortan en
contingencia, con la planta de respaldo).

**Encendido de la mañana.** El EMS enciende el VRF de una planta cada 15 minutos (PB 7:00, P1 7:15, P2 7:30,
P3 7:45, P4 8:00), sin pasillos ni baños, y de 6:00 a 8:00 no actúan las reglas de temperatura
(`ems.arranque_por_planta`). **Los lunes**, tras el fin de semana con el aire apagado, el edificio amanece a
28–30 °C: el encendido empieza a las 3:00 y va una planta por hora (PB 3:00, P1 4:00, P2 5:00, P3 6:00, P4 7:00),
sin pasar de 90 kW antes de abrir (`tras_descanso`). Con el encendido de las 7:00 también los lunes, la
recuperación se juntaba con la llegada del personal y el pico llegaba a ≈ 141 kW, por encima del de no tener EMS;
con el arranque del lunes la demanda máxima con EMS queda por debajo de la línea base todos los meses de 2026
(108 frente a 116 kW en el año) y el confort sube al 98,5 %, con un 0,9 % más de energía. La alternativa del
arranque óptimo (cada zona empieza antes cuanto más caliente está) sigue implementada: se activa quitando el
bloque `ems.arranque_por_planta` de `config/edificio.yaml`.

Pronóstico día siguiente (regresión ridge): sobre el año de EnergyPlus MAE 2.3 kW, RMSE 3.0 kW; sobre el gemelo
con ocupación estocástica MAE 2.6 kW, RMSE 5.5 kW (persistencia semanal 2.9 / 6.2 kW). Pruebas: 9/10 superadas:
falla la de ola de calor (P02), porque el confort con EMS (98,3 %) queda por debajo del de
la línea base; con el arranque óptimo pasaban las 10. Latencia de decisión ≈ 4 ms (p99); paridad exacta
Python ⇄ Node-RED en 2016 pasos. Detalle en `resultados/RESUMEN.md`.

## Supuestos y limitaciones

- Datos de sensores **simulados** con el EPW de Panamá y los horarios del modelo E+ (más variación aleatoria de
  ocupación). La serie de EnergyPlus es determinista y favorece al pronóstico; con datos reales de medidor se
  esperan errores mayores.
- El modelo E+ usa la temperatura de terreno por defecto de EnergyPlus (**18 °C**); en Panamá el terreno está a
  26–28 °C. El gemelo opera con **27 °C** (`edificio.t_suelo_c`) y sólo usa 18 °C para compararse con E+
  (`edificio.t_suelo_energyplus_c`); conviene corregirlo también en OpenStudio.
- Tarifa única de **0,15672 USD/kWh** a todas las horas (`tarifa`), más el cargo por demanda.
- La planta de respaldo (150 kVA, 137,5 kVA / 110 kW continuos, tanque de 600 L, UPS de 3 kVA) está dimensionada con la simulación del día de
  diseño; ver `docs/PLANTA_RESPALDO.md` para sus limitaciones (baja carga de noche y en fin de semana).
- Tarifas, CAPEX, factor de emisión y área de oficinas de Panamá son **supuestos documentados** en
  `config/edificio.yaml` y `ems/kpi.py`; deben contrastarse con el pliego tarifario ASEP vigente, cotizaciones
  locales y datos de SNE/INEC antes del informe final.
- El modelo 2R2C por zona integra la humedad sólo para informar la HR (el VRF no la controla).
- El puente EnergyPlus está implementado pero **no se ha ejecutado** en este entorno (ver `docs/PLAN.md`).
