# Resumen de resultados (generado automáticamente)

## Auditoría energética (línea base)

- **area_m2**: 1,980.000
- **energia_semana_kwh**: 43,631.854
- **energia_anual_mwh**: 568.772
- **eui_kwh_m2_anio**: 287.259
- **demanda_max_15min_kw**: 131.582
- **factor_carga**: 0.493
- **fp_medio**: 0.910
- **costo_anual_usd**: 112,870.198
- **co2_anual_t**: 176.319
- **confort_pct**: 100.000

## Clasificación de cargas

| uso | clasificacion | e_kwh | participacion_pct | e_anual_mwh |
|---|---|---|---|---|
| HVAC (zonas no críticas) | no crítica / diferible | 30,831.42 | 70.67 | 401.91 |
| Iluminación (zonas no críticas) | no crítica / atenuable | 4,640.43 | 10.64 | 60.49 |
| Enchufes y equipos (zonas no críticas) | no crítica / deslastrable | 5,528.10 | 12.67 | 72.06 |
| Cuarto de servidores (Z06) | crítica | 1,819.24 | 4.17 | 23.71 |
| Cargas fijas del edificio | crítica / mixta | 811.50 | 1.86 | 10.58 |

## Validación del gemelo digital contra EnergyPlus (año completo)

- **NMBE horario (%)**: 5.611
- **CV(RMSE) horario (%)**: 13.454
- **Cumple ASHRAE Guideline 14**: True
- **Energía anual E+ (kWh)**: 552,472.200
- **Energía anual modelo (kWh)**: 521,410.064

## Escenarios (4 semanas tipo con el EPW de Panamá, mismo clima y ocupación)

| escenario | energia_kwh | demanda_max_15min_kw | confort_pct | ahorro_pct | energia_ahorrada_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | co2_evitado_t_anio |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 43,631.85 | 131.58 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas | 23,224.18 | 107.90 | 98.49 | 46.77 | 20,407.68 | 23.69 | 45,964.08 | 252,954.33 | 1.36 | 700.08 | 0.04 | 82.47 |
| reglas_dr | 23,224.13 | 107.90 | 98.49 | 46.77 | 20,407.73 | 23.69 | 45,964.18 | 252,955.04 | 1.36 | 700.08 | 0.04 | 82.47 |
| mpc | 23,073.28 | 112.13 | 98.67 | 47.12 | 20,558.58 | 19.45 | 45,507.81 | 249,643.57 | 1.38 | 691.58 | 0.04 | 83.08 |
| baseline_fv | 36,322.61 | 112.16 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas_fv | 17,567.59 | 93.00 | 98.49 | 51.63 | 18,755.02 | 19.16 | 43,925.06 | 238,158.88 | 1.43 | 662.11 | 0.05 | 75.79 |
| reglas_dr_fv | 17,567.54 | 93.00 | 98.49 | 51.63 | 18,755.07 | 19.16 | 43,925.16 | 238,159.60 | 1.43 | 662.11 | 0.05 | 75.79 |
| mpc_fv | 17,417.58 | 97.02 | 98.67 | 52.05 | 18,905.03 | 15.14 | 43,508.96 | 235,139.60 | 1.44 | 654.36 | 0.05 | 76.40 |

## Pronóstico día siguiente

| fuente | modelo | mae_kw | rmse_kw | mape_pct | error_pico_kw | r2 |
|---|---|---|---|---|---|---|
| EnergyPlus (año 2006, 4 semanas de validación) | regresion | 2.29 | 3.02 | 3.71 | -2.37 | 0.99 |
| EnergyPlus (año 2006, 4 semanas de validación) | persistencia | 3.31 | 4.49 | 5.41 | 0.00 | 0.98 |
| EnergyPlus (año 2006, 4 semanas de validación) | sarimax | 2.87 | 6.20 | 5.02 | 2.08 | 0.96 |
| Gemelo digital (reglas_dr, 1 semana de validación) | regresion | 2.65 | 4.98 | 7.39 | 15.22 | 0.98 |
| Gemelo digital (reglas_dr, 1 semana de validación) | persistencia | 2.93 | 5.70 | 5.46 | 17.78 | 0.97 |
| Gemelo digital (reglas_dr, 1 semana de validación) | sarimax | 12.57 | 25.40 | 120.91 | -4.07 | 0.48 |

## Pruebas normales y anómalas

| id | prueba | superada | confort_pct | demanda_max_kw | detalle_checks |
|---|---|---|---|---|---|
| P01 | Perfil normal (semana) | True | 99.76 | 93.10 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P02 | Ola de calor +4 °C | False | 98.26 | 108.00 | confort=OK;confort_vs_baseline=FALLA;energia_menor_baseline=OK;estabilidad=OK;disponibilidad=OK |
| P03 | Ocupación fuera de horario (evento nocturno en la sala de conferencias Z03) | True | 99.80 | 92.10 | recuperacion=OK;estabilidad=OK;disponibilidad=OK |
| P04 | Sensor congelado en cubículos Z02 (4 h) | True | 99.79 | 92.10 | alarma_SENSOR_CONGELADO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P05 | Sensor fuera de rango en Oficina 2 P1 Z08 (85 °C) | True | 99.79 | 92.10 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P06 | Sensor ruidoso en Oficina 1 P1 Z07 (σ = 2 °C) | True | 99.79 | 92.10 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P07 | Falla del terminal VRF de la Oficina 1 P2 Z12 (10–14 h) | True | 99.46 | 92.10 | alarma_TEMP_ALTA=OK;estabilidad=OK;disponibilidad=OK |
| P08 | Pico de carga +25 kW en Oficina 2 P2 Z13 (13–15 h) con límite de 100 kW | True | 99.60 | 102.40 | alarma_DR_ACTIVO=OK;respuesta_dr=OK;estabilidad=OK;disponibilidad=OK |
| P09 | Pérdida del 30 % de comandos | True | 99.79 | 92.10 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P10 | Sobrecalentamiento del cuarto de servidores (falla del VRF-SRV, 2 h) | True | 99.79 | 92.10 | alarma_SERVIDOR_TEMP=OK;estabilidad=OK;disponibilidad=OK |

## Confiabilidad, disponibilidad y latencia

- **pruebas_superadas**: 9
- **pruebas_total**: 10
- **confiabilidad_logica_pct**: 97.368
- **disponibilidad_pct**: 100.000
- **latencia_media_ms**: 2.544
- **latencia_p99_ms**: 3.897

## Paridad Python ⇄ Node-RED

- **pasos**: 2016
- **pasos_distintos**: 0
- **max_dif_kw**: 0.000
- **alarmas_python**: 8
- **alarmas_nodered**: 8
- **latencia_media_nodered_ms**: 2.261

## Escalamiento en Panamá (mejor escenario por VPN)

| adopcion_pct | area_m2 | edificios_equivalentes | energia_ahorrada_gwh_anio | demanda_evitada_mw | ahorro_musd_anio | inversion_musd | co2_evitado_kt_anio |
|---|---|---|---|---|---|---|---|
| 5.00 | 300,000.00 | 151.52 | 40.31 | 3.59 | 6.96 | 8.91 | 12.50 |
| 15.00 | 900,000.00 | 454.55 | 120.92 | 10.77 | 20.89 | 26.73 | 37.49 |
| 30.00 | 1,800,000.00 | 909.09 | 241.84 | 21.53 | 41.79 | 53.45 | 74.97 |

## Sensibilidad

| parametro | valor | ahorro_pct | energia_ahorrada_anual_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | confort_pct |
|---|---|---|---|---|---|---|---|---|---|---|
| referencia | - | 51.66 | 243,867.74 | 24.89 | 44,910.06 | 245,306.19 | 1.40 | 680.45 | 0.05 | nan |
| tarifa | 70% | 51.66 | 243,867.74 | 24.89 | 31,437.04 | 147,543.78 | 2.05 | 429.55 | 0.05 | nan |
| capex | 70% | 51.66 | 243,867.74 | 24.89 | 44,910.06 | 262,946.19 | 0.98 | 1,014.93 | 0.04 | nan |
| tarifa | 130% | 51.66 | 243,867.74 | 24.89 | 58,383.08 | 343,068.59 | 1.06 | 931.34 | 0.05 | nan |
| capex | 130% | 51.66 | 243,867.74 | 24.89 | 44,910.06 | 227,666.19 | 1.81 | 500.34 | 0.06 | nan |
| ems.setpoint_ocupado_c | 23.00 | 48.10 | 227,087.68 | 3.13 | 38,380.10 | 197,923.71 | 1.65 | 558.85 | 0.05 | 98.45 |
| ems.setpoint_ocupado_c | 25.00 | 55.25 | 260,826.28 | 28.93 | 48,278.39 | 269,747.37 | 1.29 | 743.17 | 0.05 | 94.70 |
| ems.limite_demanda_kw | 153 | 51.66 | 243,867.74 | 24.89 | 44,910.06 | 245,306.19 | 1.40 | 680.45 | 0.05 | 98.19 |
| ems.limite_demanda_kw | 187 | 51.66 | 243,867.74 | 24.89 | 44,910.06 | 245,306.19 | 1.40 | 680.45 | 0.05 | 98.19 |
| ems.luces_desocupado_ems | 0.10 | 49.65 | 234,365.80 | 22.95 | 42,886.41 | 230,622.29 | 1.46 | 642.76 | 0.05 | 98.04 |
| ems.luces_desocupado_ems | 0.30 | 45.57 | 215,132.87 | 18.98 | 38,810.44 | 201,046.36 | 1.63 | 566.86 | 0.05 | 97.69 |
| edificio.t_suelo_c | 24.00 | 51.95 | 237,941.65 | 25.43 | 44,083.70 | 239,309.99 | 1.42 | 665.06 | 0.05 | 98.97 |
| edificio.t_suelo_c | 30.00 | 51.41 | 249,895.44 | 23.69 | 45,620.84 | 250,463.72 | 1.37 | 693.68 | 0.05 | 95.24 |
| ocupacion | 80% | 53.63 | 251,627.80 | 25.40 | 46,217.07 | 254,790.06 | 1.35 | 704.79 | 0.05 | 99.11 |
| ocupacion | 120% | 50.75 | 240,786.81 | 24.04 | 44,273.22 | 240,685.16 | 1.42 | 668.59 | 0.05 | 98.09 |
