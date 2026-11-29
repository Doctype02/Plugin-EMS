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
| reglas | 23,068.59 | 132.54 | 97.48 | 47.13 | 20,563.27 | -0.95 | 41,837.99 | 223,014.74 | 1.50 | 623.24 | 0.04 | 83.10 |
| reglas_dr | 23,068.59 | 132.54 | 97.48 | 47.13 | 20,563.27 | -0.95 | 41,837.99 | 223,014.74 | 1.50 | 623.24 | 0.04 | 83.10 |
| mpc | 22,959.93 | 144.01 | 98.01 | 47.38 | 20,671.92 | -12.43 | 39,990.70 | 209,610.51 | 1.58 | 588.84 | 0.04 | 83.54 |
| baseline_fv | 36,322.61 | 112.16 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas_fv | 17,412.00 | 114.55 | 97.48 | 52.06 | 18,910.61 | -2.39 | 40,356.76 | 212,266.74 | 1.56 | 595.66 | 0.05 | 76.42 |
| reglas_dr_fv | 17,412.00 | 114.55 | 97.48 | 52.06 | 18,910.61 | -2.39 | 40,356.76 | 212,266.74 | 1.56 | 595.66 | 0.05 | 76.42 |
| mpc_fv | 17,304.23 | 130.87 | 98.01 | 52.36 | 19,018.38 | -18.71 | 37,634.57 | 192,514.07 | 1.68 | 544.96 | 0.05 | 76.85 |

## Pronóstico día siguiente

| fuente | modelo | mae_kw | rmse_kw | mape_pct | error_pico_kw | r2 |
|---|---|---|---|---|---|---|
| EnergyPlus (año 2006, 4 semanas de validación) | regresion | 2.29 | 3.02 | 3.71 | -2.37 | 0.99 |
| EnergyPlus (año 2006, 4 semanas de validación) | persistencia | 3.31 | 4.49 | 5.41 | 0.00 | 0.98 |
| EnergyPlus (año 2006, 4 semanas de validación) | sarimax | 2.87 | 6.20 | 5.02 | 2.08 | 0.96 |
| Gemelo digital (reglas_dr, 1 semana de validación) | regresion | 2.58 | 5.39 | 6.34 | 33.02 | 0.98 |
| Gemelo digital (reglas_dr, 1 semana de validación) | persistencia | 2.85 | 6.09 | 4.92 | 36.32 | 0.97 |
| Gemelo digital (reglas_dr, 1 semana de validación) | sarimax | 13.92 | 29.02 | 131.32 | -16.68 | 0.36 |

## Pruebas normales y anómalas

| id | prueba | superada | confort_pct | demanda_max_kw | detalle_checks |
|---|---|---|---|---|---|
| P01 | Perfil normal (semana) | True | 99.32 | 102.10 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P02 | Ola de calor +4 °C | False | 96.74 | 127.90 | confort=OK;confort_vs_baseline=FALLA;energia_menor_baseline=OK;estabilidad=OK;disponibilidad=OK |
| P03 | Ocupación fuera de horario (evento nocturno en la sala de conferencias Z03) | True | 99.44 | 101.50 | recuperacion=OK;estabilidad=OK;disponibilidad=OK |
| P04 | Sensor congelado en cubículos Z02 (4 h) | True | 99.43 | 101.50 | alarma_SENSOR_CONGELADO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P05 | Sensor fuera de rango en Oficina 2 P1 Z08 (85 °C) | True | 99.43 | 101.50 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P06 | Sensor ruidoso en Oficina 1 P1 Z07 (σ = 2 °C) | True | 99.43 | 101.50 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P07 | Falla del terminal VRF de la Oficina 1 P2 Z12 (10–14 h) | True | 99.10 | 101.50 | alarma_TEMP_ALTA=OK;estabilidad=OK;disponibilidad=OK |
| P08 | Pico de carga +25 kW en Oficina 2 P2 Z13 (13–15 h) con límite de 100 kW | True | 99.23 | 102.50 | alarma_DR_ACTIVO=OK;respuesta_dr=OK;estabilidad=OK;disponibilidad=OK |
| P09 | Pérdida del 30 % de comandos | True | 99.43 | 101.50 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P10 | Sobrecalentamiento del cuarto de servidores (falla del VRF-SRV, 2 h) | True | 99.43 | 101.50 | alarma_SERVIDOR_TEMP=OK;estabilidad=OK;disponibilidad=OK |

## Confiabilidad, disponibilidad y latencia

- **pruebas_superadas**: 9
- **pruebas_total**: 10
- **confiabilidad_logica_pct**: 97.368
- **disponibilidad_pct**: 100.000
- **latencia_media_ms**: 1.300
- **latencia_p99_ms**: 2.692

## Paridad Python ⇄ Node-RED

- **pasos**: 2016
- **pasos_distintos**: 0
- **max_dif_kw**: 0.000
- **alarmas_python**: 17
- **alarmas_nodered**: 17
- **latencia_media_nodered_ms**: 1.632

## Escalamiento en Panamá (mejor escenario por VPN)

| adopcion_pct | area_m2 | edificios_equivalentes | energia_ahorrada_gwh_anio | demanda_evitada_mw | ahorro_musd_anio | inversion_musd | co2_evitado_kt_anio |
|---|---|---|---|---|---|---|---|
| 5.00 | 300,000.00 | 151.52 | 40.61 | -0.14 | 6.34 | 8.91 | 12.59 |
| 15.00 | 900,000.00 | 454.55 | 121.84 | -0.43 | 19.02 | 26.73 | 37.77 |
| 30.00 | 1,800,000.00 | 909.09 | 243.69 | -0.87 | 38.03 | 53.45 | 75.54 |

## Sensibilidad

| parametro | valor | ahorro_pct | energia_ahorrada_anual_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | confort_pct |
|---|---|---|---|---|---|---|---|---|---|---|
| referencia | - | 52.09 | 245,901.25 | -2.39 | 40,308.05 | 211,913.27 | 1.56 | 594.75 | 0.05 | nan |
| tarifa | 70% | 52.09 | 245,901.25 | -2.39 | 28,215.64 | 124,168.74 | 2.30 | 369.56 | 0.05 | nan |
| capex | 70% | 52.09 | 245,901.25 | -2.39 | 40,308.05 | 229,553.27 | 1.10 | 892.50 | 0.04 | nan |
| tarifa | 130% | 52.09 | 245,901.25 | -2.39 | 52,400.47 | 299,657.79 | 1.19 | 819.93 | 0.05 | nan |
| capex | 130% | 52.09 | 245,901.25 | -2.39 | 40,308.05 | 194,273.27 | 2.03 | 434.42 | 0.06 | nan |
| ems.setpoint_ocupado_c | 23.00 | 48.56 | 229,228.35 | -14.38 | 35,557.66 | 177,443.67 | 1.79 | 506.29 | 0.05 | 97.32 |
| ems.setpoint_ocupado_c | 25.00 | 55.66 | 262,776.24 | 12.77 | 45,669.67 | 250,818.07 | 1.37 | 694.59 | 0.04 | 93.34 |
| ems.limite_demanda_kw | 153 | 52.09 | 245,901.25 | -2.39 | 40,308.05 | 211,913.27 | 1.56 | 594.75 | 0.05 | 97.05 |
| ems.limite_demanda_kw | 187 | 52.09 | 245,901.25 | -2.39 | 40,308.05 | 211,913.27 | 1.56 | 594.75 | 0.05 | 97.05 |
| ems.luces_desocupado_ems | 0.10 | 50.08 | 236,434.20 | -4.56 | 38,248.69 | 196,970.21 | 1.66 | 556.40 | 0.05 | 96.75 |
| ems.luces_desocupado_ems | 0.30 | 46.02 | 217,263.17 | -8.07 | 34,264.42 | 168,059.68 | 1.86 | 482.21 | 0.05 | 96.18 |
| edificio.t_suelo_c | 24.00 | 52.36 | 239,823.75 | 1.02 | 39,976.01 | 209,503.95 | 1.58 | 588.57 | 0.05 | 98.01 |
| edificio.t_suelo_c | 30.00 | 51.86 | 252,087.35 | -7.16 | 40,399.29 | 212,575.29 | 1.56 | 596.45 | 0.05 | 93.96 |
| ocupacion | 80% | 54.05 | 253,595.73 | 1.10 | 42,142.68 | 225,225.60 | 1.49 | 628.91 | 0.05 | 98.05 |
| ocupacion | 120% | 51.18 | 242,841.60 | -2.92 | 39,733.40 | 207,743.51 | 1.59 | 584.05 | 0.05 | 96.89 |
