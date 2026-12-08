# Planta de respaldo del edificio

Diseño del sistema de respaldo eléctrico del edificio de oficinas de 5 plantas (2 000 m², Ciudad de Panamá) y
de su integración con el EMS y con los paneles solares. Los números salen del gemelo digital
(`ems/edificio.py`), no de factores de simultaneidad genéricos: se simula un corte de red de 24 h y se mide lo
que realmente consume el tablero de emergencia. Parámetros en `config/edificio.yaml → respaldo`.

## 1. Qué se respalda

| Tablero de emergencia (con planta) | Fuera del respaldo |
|---|---|
| Los 6 sistemas VRF (5 de planta + el del cuarto de servidores) | Tomacorrientes de oficina (PC, impresoras) |
| Ascensor (14,9 kW) | PTAC de los baños (5 equipos de pared) |
| Iluminación de todas las zonas | Extractores de los baños |
| Cuarto de servidores (1,8 kW de TI, a través del UPS) | |

Durante el corte el EMS pasa a **modo emergencia**: iluminación al 70 %, consigna de 25 °C con ocupación (nadie
puede pedir menos de 24 °C), terminales de pasillo apagados, arranque escalonado de los compresores (2 cada
5 min) y límite del 80 % sobre la potencia de la planta.

## 2. Carga de diseño

Corte de 24 h simulado con el archivo climático de Panamá (EPW TMYx):

| Caso | Pico de carga | Energía en 24 h | Comentario |
|---|---|---|---|
| Día de diseño (13 abr, 33,5 °C) con EMS | **87,7 kW** | 859 kWh | caso de dimensionado |
| Día de diseño sin EMS (sin reglas de emergencia) | 103,5 kW | 1 456 kWh | contingencia: EMS fuera de servicio |
| Día laborable típico (5 nov, 28 °C) con EMS | 52,0 kW | 533 kWh | |
| Fin de semana (edificio vacío) | 8,9 kW | 88 kWh/día | servidores y cargas en espera |

Con el EMS las zonas ocupadas se mantienen en 25–26 °C de media y el cuarto de servidores no pasa de 23 °C.
La toma de carga es gradual (≤ 10 kW por paso de 5 min) gracias al arranque escalonado y a la rampa del inverter.

## 3. Generador

**Grupo de 150 kVA · 480 V trifásico · fp 0,8**: 150 kVA (120 kW) en emergencia (*standby*) y **137,5 kVA (110 kW)
continuos (*prime*)**. Los grupos electrógenos se especifican en kVA porque el alternador se limita por corriente;
el motor, por potencia activa (kW). En `config/edificio.yaml` se dan los kVA y el fp; los kW se calculan.

- El EMS limita la planta al 80 % de la potencia continua en kW (88 kW, por el motor) y el gemelo informa además la
  potencia aparente que entrega el alternador (`s_gen_kva`), su carga en kVA (`gen_carga_kva_pct`, sobre 137,5 kVA) y
  su factor de potencia (`gen_fp`). Con la carga del edificio (fp ≈ 0,9) la carga en kVA queda por debajo de la de kW.

- Carga en el pico de diseño: 87,7 / 110 = **80 %** (criterio habitual: no superar el 80 % de la potencia continua).
- Contingencia sin EMS: 103,5 kW = 94 % de la potencia continua, dentro de la potencia de emergencia (120 kW).
- Arranques: los VRF son inverter (≈ 1,5 × la corriente nominal durante unos segundos) y el ascensor lleva
  variador; sólo los PTAC arrancan de forma directa (≈ 5 ×), pero son equipos de 1 kW. El gemelo simula ese pico
  (`p_pico_kw`) y, como el EMS arranca como máximo 2 terminales cada 5 min, nunca coinciden más de 2–3 unidades:
  el pico de arranque no pasa de unos 25–35 kW y no obliga a sobredimensionar la planta.
- Un equipo mayor no conviene: trabajaría más horas en baja carga y obligaría a desperdiciar más energía solar.

Corriente a plena carga: 137,5 kVA / (√3 · 480 V) = 165 A → interruptor de la planta de 200 A.

## 4. Transferencia automática y UPS

- **Transferencia automática (ATS)** de 250 A, 480 V, 4 polos. Detecta la falta de red, arranca la planta y
  transfiere el tablero de emergencia en ≈ 1 min, por bloques; al volver la red espera 5 min con red estable,
  retransfiere (transición abierta: nunca se interconectan red y planta, Res. JTIA 343) y deja la planta 5 min
  enfriando en vacío (NFPA 110).
- **UPS de servidores**: 3 kVA / 2,7 kW, en línea de doble conversión, 20 min de autonomía con la carga de TI.

### Dimensionamiento del UPS

| Paso | Cálculo | Resultado |
|---|---|---|
| Carga de TI del cuarto de servidores | del modelo del edificio (zona Z06) | 1,8 kW |
| Potencia aparente | 1,8 kW ÷ 0,9 (factor de potencia de las fuentes) | 2,0 kVA |
| Margen de crecimiento del 25 % | 2,0 kVA × 1,25 | 2,5 kVA |
| **Tamaño comercial** | siguiente tamaño normalizado | **3 kVA / 2,7 kW** |
| Carga del UPS | 1,8 kW ÷ 2,7 kW | 67 % (recomendado ≤ 80 %) |
| Autonomía requerida | 1 min de arranque de la planta + apagado ordenado si no arranca | 20 min |
| Energía de baterías | 1,8 kW × 20 min ÷ 0,90 (rendimiento del inversor) | 0,67 kWh |
| Con envejecimiento (× 1,25) y descarga al 80 % | 0,67 × 1,25 ÷ 0,80 | **≈ 1,0 kWh** (p. ej. 6 baterías de 12 V y 14 Ah en serie, 72 V) |

Topología en línea de doble conversión (los servidores no ven la transferencia). El UPS sólo alimenta la carga
de TI; el aire del cuarto de servidores va en el tablero de emergencia, porque 20 minutos sin frío no ponen en
riesgo los equipos (el cuarto no pasa de 23 °C en un corte con planta). La entrada del UPS cuelga de la línea L1.

### Secuencia de un corte (nada cambia de golpe)

| Momento | Qué ocurre |
|---|---|
| 0 s | Cae la red. El UPS sostiene los servidores y la iluminación mínima (25 %) del cuarto de servidores; el resto del edificio queda sin tensión |
| 0–60 s | La planta arranca, calienta y estabiliza tensión y frecuencia (`arranque_s: 60`) |
| 60 s | La transferencia le pasa el primer bloque: iluminación de las zonas (al 70 %) |
| 90 s | Segundo bloque: ventiladores de los terminales VRF |
| 2 min | Tercer bloque: ascensor |
| 3 min | Termina la protección de rearranque de los compresores; el VRF de los servidores vuelve primero |
| 5 min en adelante | **Toma de carga escalonada**: el EMS devuelve los terminales de 2 en 2 cada 5 min, la zona más caliente primero. Los paneles se resincronizan y aportan en cuanto la carga supera el mínimo de la planta |
| durante la espera | Las zonas se calientan (≈ +1 °C en las ocupadas) y luego se estabilizan en la consigna de emergencia de 25 °C |
| vuelve la red | La transferencia **verifica la red 5 min**; la planta sigue con la carga (`transferencia: verificando_red`) |
| + 5 min | **Retransferencia** (transición abierta): los compresores paran y vuelven por turnos; la planta queda 5 min en vacío enfriándose y se apaga |
| + 5 a 13 min | Los tomacorrientes y los PTAC vuelven **planta por planta**, uno cada 2 min (PB primero) |
| + 10 min | La fotovoltaica se reconecta a la red (5 min con tensión y frecuencia normales, NEC 705 / IEEE 1547) |
| medianoche | Llega el camión y se repone el diésel gastado (antes el tanque se rellenaba al instante) |

Con un paso de simulación de 5 min, el minuto de arranque y los bloques se reflejan en la energía del primer paso
(80 % de la iluminación, por ejemplo) y en los campos `gen_estado` (`arrancando`, `en_carga`, `enfriamiento`,
`apagada`), `gen_arranque_restante_s` y `transferencia` del medidor.

Cada compresor añade además unos segundos de pico al arrancar (campo `p_pico_kw`); como entran por turnos, nunca
se suman más de 2–3.

### Normativa de Panamá aplicada

El Reglamento para las Instalaciones Eléctricas (RIE) adopta como documento base la NFPA 70 (NEC) edición 2020
(Res. JTIA 035 de 2023). El gemelo sigue estas reglas:

| Norma | Qué exige | En el gemelo |
|---|---|---|
| NEC 701 / NFPA 110 tipo 60 | Reserva legalmente requerida con energía en ≤ 60 s | Arranque de la planta en 60 s, carga por bloques |
| NFPA 110 (retransferencia) | Espera ≥ 5 min con red estable antes de retransferir; enfriamiento ≥ 5 min en vacío | 5 min y 5 min |
| Res. JTIA 343 | Red y planta nunca interconectadas; alumbrado que nunca quede en oscuridad total | Transferencia abierta (microcorte); cuarto de servidores ≥ 25 % de luz |
| NEC 705 / UL 1741 (IEEE 1547) | El inversor FV se desconecta al perder la red y espera 5 min con tensión normal | 5 min tras formar la planta la red y 5 min tras la retransferencia |
| ASME A17.1 / NFPA 72 | Con alarma de incendio los ascensores van a la planta de salida y quedan fuera de servicio | Ascensor en espera a los 2 min de la alarma |
| ASEP (calidad del servicio técnico) | Tensión en el punto de entrega ± 5 %; interrupción permanente ≥ 3 min | Caída de tensión del alimentador ≤ 4,5 % |

## 5. Paneles solares en paralelo con la planta

La fotovoltaica de la azotea (55 kW pico) no se desconecta durante el corte: la planta forma la red y el inversor
se vuelve a sincronizar 5 min después (IEEE 1547). Para no dañar el motor diésel, el controlador recorta la
generación solar de modo que la planta nunca baje del **30 % de su carga (33 kW)**; por debajo de ese punto el
diésel no quema bien (*wet stacking*).

| Corte de 24 h | Solar aprovechada | Solar recortada | Diésel con paneles | Diésel sin paneles |
|---|---|---|---|---|
| Día de diseño | 307 kWh | 28 kWh | 212 L | 285 L |
| Día típico | 109 kWh | 78 kWh | 181 L | 207 L |

Los paneles ahorran entre un 13 % y un 26 % del diésel según el día.

## 6. Combustible

Curva de consumo: 0,03 L/h por kW nominal en vacío + 0,24 L por kWh entregado (≈ 30 L/h al 100 %, 16,5 L/h al
50 %, 3,3 L/h en vacío).

**Tanque de 600 L**: 2 días del día de diseño sin sol (2 × 285 L) o casi 3 días con paneles.

## 7. Limitaciones a tener en cuenta

- **Baja carga de noche y en fin de semana.** Con el edificio vacío la planta entrega 3–9 kW (3–8 % de su
  potencia). Es aceptable en cortes cortos; en cortes de varios días conviene una prueba mensual con carga o un
  banco de carga para limpiar el motor.
- **En fin de semana casi toda la energía solar se recorta**, porque la carga del edificio ya está por debajo
  del mínimo de la planta. Un banco de baterías pequeño permitiría apagar la planta en esas horas; no está
  incluido en este diseño.
- Las cifras son de un gemelo digital validado contra EnergyPlus con datos simulados; la selección final de
  equipos debe confirmarse con el proveedor (curva de consumo real, altitud y temperatura de operación).

## 8. Cómo se ve y cómo se prueba

- **Panel 3D**: la planta está dibujada en el patio técnico junto al edificio (grupo electrógeno, tanque con su
  nivel y tablero de transferencia) y la tarjeta «Fuentes de energía» muestra por dónde circula la potencia.
- **Dashboard «Tiempo real» → pestaña «Respaldo»**: fuente actual, potencia y carga de la planta, combustible,
  autonomía, las tres fuentes (red, planta y paneles) y la ficha de diseño.
- **Simular un corte**: panel → pestaña «Simular» → «Corte de energía». Para probar el caso sin planta, lanzar
  además «Falla de la planta de respaldo».
- Pruebas automáticas: `tests/test_ems.py` (`test_corte_con_planta_de_respaldo_y_paneles`,
  `test_corte_sin_planta_solo_ups_de_servidores`) y `tests/test_eventos.py`.
