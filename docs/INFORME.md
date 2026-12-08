# Informe técnico: EMS para un edificio de oficinas en Ciudad de Panamá

UTP · Facultad de Ingeniería Eléctrica · Producción de la Energía Eléctrica (0877) · II Semestre 2026

## 1. Resumen

Se diseñó, simuló y desplegó un Sistema de Gestión de Energía (EMS) para un edificio de oficinas de 5 plantas
(2 000 m², 26 zonas, 6 sistemas VRF, 5 PTAC y 55 kWp fotovoltaicos) con clima de Ciudad de Panamá. El EMS se
probó sobre un gemelo digital del edificio validado contra EnergyPlus.

Todas las cifras de energía son de **consumo pagado**: la carga del edificio menos lo que producen los paneles
solares (7,3 MWh en las 4 semanas), que es lo que se compra a la red.

| Indicador (4 semanas tipo del año) | Sin EMS | Con EMS (reglas) | Diferencia |
|---|---|---|---|
| Consumo pagado (carga − paneles) | 36 322 kWh | 17 580 kWh | **−51,6 %** |
| Demanda máxima de 15 min (red) | 112,2 kW | 93,0 kW | **−19,2 kW** |
| Costo de la energía | 5 692 USD | 2 590 USD | −55 % |
| Tiempo en confort (21–26 °C con ocupación) | 100,0 % | 98,5 % | −1,5 puntos |

Ahorro anual estimado: **43 907 USD**. Inversión: 58 800 USD. Recuperación: **1,4 años**. Valor presente neto a
10 años: 238 000 USD (tasa del 8 %). Tasa interna de retorno: 71 %. CO₂ evitado: 76 t al año. Los enchufes no se
regulan (no aportan ahorro; sólo se cortan en contingencia). Los paneles están
en los dos casos, por eso no entran en la inversión.

Sin restar los paneles, la carga del edificio baja de 43 632 a 23 236 kWh (−46,7 %).

El EMS ahorra más de la mitad de la energía pagada y baja el pico 19 kW. Los lunes, tras el fin de semana con el aire
apagado, el encendido escalonado empieza a las 3:00 para que el arranque no forme un pico (sección 4).

Estas cifras son de simulación con datos de sensores simulados y con tarifas e inversión supuestas (sección 9).

## 2. El edificio

- 5 plantas de 20 × 20 m (planta baja y cuatro plantas tipo), 26 zonas acondicionadas, 198 personas de aforo.
- Climatización: 5 sistemas VRF de planta (184 900–213 200 BTU/h, es decir 54–62 kW térmicos), uno para el cuarto de servidores y 5 PTAC en baños.
- Envolvente del modelo OpenStudio/EnergyPlus del equipo: muro U 2,48, cubierta U 0,61, vidrio tintado U 5,71 /
  SHGC 0,50, con un 69 % de fachada acristalada.
- Servicio eléctrico de 480 V trifásico. Límite de demanda: 170 kW. Tarifa: 0,15672 USD/kWh, 15,03 USD/kW·mes
  de demanda máxima y 10,03 USD/mes de cargo fijo.
- Fotovoltaica en la azotea: 55 kWp (variante «ConPV» del modelo).

## 3. Gemelo digital

`ems/edificio.py` simula el edificio en pasos de 5 minutos:

- **Modelo térmico de dos nodos por zona** (ISO 13790 simplificado): un nodo de aire, que responde en minutos, y
  un nodo de masa (losas y muros), que responde en horas. Es lo que hace que el interior siga al clima exterior
  con retraso cuando el aire está apagado y que la temperatura cambie de forma gradual.
- **Climatización**: terminales VRF modulantes con termostato e histéresis; los compresores inverter suben de
  carga en rampa (10 % por minuto) y añaden un pico de arranque de unos segundos (1,5 × en VRF, 5 × en PTAC).
- **Cargas**: iluminación, tomacorrientes, servidores y ascensor según los horarios del modelo, con llegada y
  salida gradual del personal.
- **Medidor**: P, Q, S, factor de potencia, demanda de 15 min y las **tres líneas** (corriente, tensión y
  potencia por fase, con el desbalance de las cargas monofásicas).
- **Sensores** con ruido y fallas (congelado, fuera de rango, deriva).
- **Planta de respaldo**, UPS y paneles en paralelo durante un corte (sección 6).

### Validación contra EnergyPlus

Se compara la operación sin EMS del gemelo con la simulación anual de EnergyPlus del mismo edificio, hora a hora,
con los criterios de ASHRAE Guideline 14 (NMBE dentro de ±10 % y CV(RMSE) ≤ 30 %).

| Uso final anual | EnergyPlus | Gemelo | Diferencia |
|---|---|---|---|
| Enfriamiento | 318,9 MWh | 286,2 MWh | −10,3 % |
| Ventiladores | 74,9 MWh | 76,0 MWh | +1,6 % |
| Iluminación | 60,6 MWh | 60,9 MWh | +0,5 % |
| Equipos (incluye ascensor) | 98,1 MWh | 87,7 MWh | −10,6 % |
| **Total** | **552,5 MWh** | **521,4 MWh** | **−5,6 %** |

Serie horaria anual: **NMBE 5,6 %** y **CV(RMSE) 13,5 %**, dentro de los dos criterios. Pico anual: 132,7 kW en
EnergyPlus frente a 114,3 kW en el gemelo.

Una diferencia deliberada: el modelo de EnergyPlus usa el terreno a 18 °C (valor por defecto del programa), que
no corresponde a Panamá. El gemelo usa 18 °C sólo para esta comparación y 27 °C para operar.

## 4. Reglas del EMS

El EMS decide cada 5 minutos con lo que miden los sensores, nunca con el estado interno del modelo. La misma
lógica existe en Python (`ems/control.py`) y en Node-RED (`nodered/src/ems_reglas.js`), y una prueba comprueba
que ambas dan exactamente el mismo resultado (0 diferencias en 2 016 pasos, también durante un corte de red).

| Grupo | Reglas |
|---|---|
| Horario y confort | horario laboral; encendido escalonado por planta; aire apagado fuera de horario; consigna de 24 °C con ocupación; retardo de vacancia de 15 min; espera a 27 °C sin ocupación |
| Secuencia | rampa de consigna (3 °C/h); arranque escalonado (2 terminales cada 5 min); arranque suave del compresor; llegada gradual |
| Iluminación | atenuación por luz natural (500 lux); luces apagadas en zonas vacías. Los enchufes no se regulan (sólo se cortan en contingencia) |
| Demanda | rotación de compresores; deslastre de luces y enchufes |
| Protección y seguridad | protección por calor (32 °C) y por frío; validación de sensores y modo seguro; modo emergencia con la planta; zonas críticas intocables |

Prioridad: protección y seguridad → control manual del operador → límite de demanda → secuencia → horario,
ocupación e iluminación. El dashboard «Reglas» muestra las 19 reglas con sus parámetros y cuántas zonas maneja
cada una en cada momento.

### El encendido de la mañana y el lunes

El EMS enciende el VRF de una planta cada 15 minutos: PB a las 7:00, P1 a las 7:15, P2 a las 7:30, P3 a las 7:45
y P4 a las 8:00, sin pasillos ni baños y con consigna de 24 °C. De 6:00 a 8:00 las reglas que dependen de la
temperatura quedan desactivadas: sólo manda ese horario. Dentro de cada planta los terminales entran de 2 en 2 y
la consigna baja en rampa, así que la potencia sube en escalones.

El lunes es distinto: apagar el aire el fin de semana es lo que más energía ahorra, pero el edificio amanece a
28–30 °C. Con el encendido de las 7:00 la recuperación se juntaba con la llegada del personal: a las 9:00 el aire
llegaba a 115 kW, el pico a ≈ 141 kW y la demanda máxima de cada mes quedaba por encima de la de no tener EMS. Por
eso, tras un día sin actividad, el encendido empieza a las 3:00 y va una planta por hora (PB 3:00, P1 4:00,
P2 5:00, P3 6:00, P4 7:00), sin pasar de 90 kW mientras el edificio está cerrado.

| Encendido del lunes (4 primeras semanas de enero) | Pico | Confort | Energía |
|---|---|---|---|
| Por planta desde las 7:00 | 124 kW | 94,4 % | 17 849 kWh |
| Por planta desde las 4:00, cada 45 min | 110 kW | 95,9 % | 17 974 kWh |
| Por planta desde las 3:00, cada hora (desplegado) | 99 kW | 96,0 % | 18 012 kWh |

En el año 2026 la demanda máxima con EMS queda por debajo de la línea base los 12 meses (108 frente a 116 kW).
La alternativa del arranque óptimo (cada zona empieza antes cuanto más caliente está, hasta 7 horas antes de la
entrada) sigue implementada y se activa quitando el bloque `ems.arranque_por_planta` de la configuración.

Un detalle aprendido en el camino: con un tope de potencia, rotar los compresores en cada paso es
contraproducente, porque todos quedan siempre arrancando en rampa y ninguno entrega su capacidad. El limitador da
prioridad a los que ya están en marcha.

## 5. Resultados

Cuatro semanas tipo de 2026 (febrero, mayo, agosto y noviembre) con el archivo climático de Panamá, el mismo
clima y la misma ocupación para todas las estrategias.

Consumo pagado = carga del edificio − producción de los paneles (lo que se compra a la red). El ahorro se mide
contra el edificio sin EMS con los mismos paneles.

| Escenario | Consumo pagado (kWh) | Demanda máx. de red (kW) | Confort (%) | Ahorro (%) | Ahorro anual (USD) | Recuperación (años) |
|---|---|---|---|---|---|---|
| Sin EMS | 36 323 | 112,2 | 100,0 | — | — | — |
| Reglas | 17 580 | 93,0 | 98,5 | 51,6 | 43 907 | 1,4 |
| Reglas + respuesta a la demanda | 17 580 | 93,0 | 98,5 | 51,6 | 43 907 | 1,4 |
| Control predictivo (MPC) | 17 446 | 93,5 | 98,7 | 52,0 | 44 092 | 1,4 |

Como referencia, la carga del edificio sin restar los paneles: 43 632 kWh sin EMS, 23 236 kWh con Reglas
(−46,7 %) y 23 102 kWh con MPC; demanda de 131,4, 107,9 y 111,3 kW.

Lectura:

- Las tres estrategias ahorran casi lo mismo en energía. El ahorro viene de dejar de climatizar un edificio
  vacío, no de la sofisticación del algoritmo.
- El pico baja 19 kW con Reglas y 19 kW con el control predictivo, gracias al encendido escalonado (los lunes
  desde las 3:00).
- Con el límite de 170 kW, la respuesta a la demanda no llega a actuar. Su funcionamiento se comprueba aparte
  con un límite de 100 kW (prueba P08).

Otras comprobaciones: 9 de 10 pruebas de aceptación (operación normal, sensores congelados o fuera de rango,
falla de un terminal, pico de carga, pérdida del 30 % de las órdenes y sobrecalentamiento de servidores). Falla
la de ola de calor: el confort con EMS (98,3 %) queda por debajo del de la línea base, que el criterio exige no
empeorar. Latencia de decisión de unos 4 ms (percentil 99); pronóstico de demanda del
día siguiente con un error medio de 2,6 kW.

## 6. Planta de respaldo

Diseño completo en [`PLANTA_RESPALDO.md`](PLANTA_RESPALDO.md). En resumen:

- **Generador diésel de 150 kVA (137,5 kVA / 110 kW continuos a fp 0,8)** con transferencia automática, dimensionado con la carga de
  emergencia del día más caluroso del año (87,7 kW, el 80 % de la planta).
- **UPS de 3 kVA** para los servidores, que cubre el minuto de arranque de la planta.
- La planta alimenta los VRF, el ascensor, la iluminación y los servidores; quedan fuera los tomacorrientes de
  oficina y los aires de los baños.
- **Los paneles siguen produciendo** en paralelo con la planta, recortados para que ésta no baje del 30 % de su
  carga. Ahorran entre el 13 % y el 26 % del diésel.
- **Toma de carga escalonada**: tras la transferencia los compresores vuelven de 2 en 2 cada 5 minutos, y lo
  mismo al regresar la red. En modo emergencia: luces al 70 %, consigna de 25 °C y pasillos sin aire.
- Tanque de 600 L: dos días del día de diseño sin sol.

## 7. Plataforma

```
sensores / gemelo ──MQTT──► Node-RED (reglas) ──MQTT──► actuadores
        │                        │
        └──────► InfluxDB ◄──────┘ ──► Grafana (4 dashboards + panel 3D)
```

- **Mosquitto** (MQTT), **Node-RED** (reglas y endpoint de control), **InfluxDB 2** (históricos) y **Grafana 13**
  con un panel propio que muestra el edificio en 3D, la planta de respaldo y el flujo de energía.
- Seis dashboards con pestañas: Edificio 3D, Tiempo real, Zonas, Alarmas, Reglas y Resultados (con la pestaña
  «Negocio»).
- Despliegue con systemd en dos servidores. El público usa HTTPS; las órdenes de control sólo pasan con sesión
  iniciada y cada una queda registrada (quién, qué y resultado). Copia de seguridad diaria y cuatro alertas.

## 8. Calidad

- 63 pruebas automáticas en Python y 128 en el panel.
- Paridad exacta entre la lógica de Python y la de Node-RED.
- Validación del modelo contra EnergyPlus dentro de ASHRAE Guideline 14.

## 9. Supuestos y limitaciones

- **Datos simulados.** No hay mediciones de un edificio real; los sensores son los del gemelo, con ruido y
  fallas inyectadas. Con datos reales se esperan errores mayores, sobre todo en el pronóstico.
- **Tarifa, inversión y factor de emisión son supuestos** documentados en `config/edificio.yaml`. Deben
  contrastarse con el pliego tarifario vigente y con cotizaciones locales antes de usarlos en una propuesta.
- **La línea base es exigente con el EMS a favor.** El modelo sin EMS enfría a 22 °C las 24 horas, todos los
  días. Un edificio que ya apague el aire de noche con un temporizador ahorraría bastante menos.
- El gemelo subestima el enfriamiento anual de EnergyPlus en un 10 % y el pico en un 14 %.
- La planta de respaldo trabaja en baja carga de noche y en fin de semana (3–9 kW), y en esas horas se desperdicia
  casi toda la energía solar. Un banco de baterías lo resolvería; no está incluido.
- El puente directo con EnergyPlus está implementado pero no se ejecutó en este entorno.

## 10. Siguiente paso

Un piloto en un edificio real, en cinco fases y 5–6 meses, empezando por sólo lectura y por una planta antes de
controlar todo el edificio: [`PILOTO.md`](PILOTO.md).
