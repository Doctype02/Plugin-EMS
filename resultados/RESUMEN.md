# Resumen de resultados (generado automáticamente)

## Auditoría energética (línea base)

- **area_m2**: 1,980.000
- **energia_semana_kwh**: 43,631.634
- **energia_anual_mwh**: 568.770
- **eui_kwh_m2_anio**: 287.257
- **demanda_max_15min_kw**: 131.426
- **factor_carga**: 0.494
- **fp_medio**: 0.910
- **costo_anual_usd**: 112,841.552
- **co2_anual_t**: 176.319
- **confort_pct**: 100.000

## Clasificación de cargas

| uso | clasificacion | e_kwh | participacion_pct | e_anual_mwh |
|---|---|---|---|---|
| HVAC (zonas no críticas) | no crítica / diferible | 30,831.20 | 70.66 | 401.91 |
| Iluminación (zonas no críticas) | no crítica / atenuable | 4,640.38 | 10.64 | 60.49 |
| Enchufes y equipos (zonas no críticas) | no crítica / deslastrable | 5,528.10 | 12.67 | 72.06 |
| Cuarto de servidores (Z06) | crítica | 1,819.24 | 4.17 | 23.71 |
| Cargas fijas del edificio | crítica / mixta | 811.50 | 1.86 | 10.58 |

## Validación del gemelo digital contra EnergyPlus (año completo)

- **NMBE horario (%)**: 5.610
- **CV(RMSE) horario (%)**: 13.470
- **Cumple ASHRAE Guideline 14**: True
- **Energía anual E+ (kWh)**: 552,472.200
- **Energía anual modelo (kWh)**: 521,411.147

## Escenarios (4 semanas tipo con el EPW de Panamá, mismo clima y ocupación)

| escenario | energia_kwh | demanda_max_15min_kw | confort_pct | ahorro_pct | energia_ahorrada_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | co2_evitado_t_anio |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| baseline | 43,631.63 | 131.43 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas | 23,236.33 | 107.88 | 98.50 | 46.74 | 20,395.31 | 23.55 | 45,913.49 | 252,587.26 | 1.36 | 699.13 | 0.04 | 82.42 |
| reglas_dr | 23,236.29 | 107.88 | 98.50 | 46.74 | 20,395.35 | 23.55 | 45,913.58 | 252,587.89 | 1.36 | 699.14 | 0.04 | 82.42 |
| mpc | 23,101.90 | 111.33 | 98.72 | 47.05 | 20,529.73 | 20.10 | 45,566.66 | 250,070.61 | 1.37 | 692.68 | 0.04 | 82.96 |
| baseline_fv | 36,322.39 | 112.16 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas_fv | 17,579.40 | 92.96 | 98.50 | 51.60 | 18,742.99 | 19.20 | 43,907.25 | 238,029.66 | 1.43 | 661.77 | 0.05 | 75.74 |
| reglas_dr_fv | 17,579.36 | 92.96 | 98.50 | 51.60 | 18,743.03 | 19.20 | 43,907.34 | 238,030.29 | 1.43 | 661.78 | 0.05 | 75.74 |
| mpc_fv | 17,445.86 | 93.46 | 98.72 | 51.97 | 18,876.53 | 18.70 | 44,091.68 | 239,367.87 | 1.42 | 665.21 | 0.05 | 76.28 |

## Pronóstico día siguiente

| fuente | modelo | mae_kw | rmse_kw | mape_pct | error_pico_kw | r2 |
|---|---|---|---|---|---|---|
| EnergyPlus (año 2006, 4 semanas de validación) | regresion | 2.29 | 3.02 | 3.71 | -2.37 | 0.99 |
| EnergyPlus (año 2006, 4 semanas de validación) | persistencia | 3.31 | 4.49 | 5.41 | 0.00 | 0.98 |
| EnergyPlus (año 2006, 4 semanas de validación) | sarimax | 2.87 | 6.20 | 5.02 | 2.08 | 0.96 |
| Gemelo digital (reglas_dr, 1 semana de validación) | regresion | 2.65 | 4.97 | 7.42 | 15.17 | 0.98 |
| Gemelo digital (reglas_dr, 1 semana de validación) | persistencia | 2.92 | 5.70 | 5.47 | 17.72 | 0.97 |
| Gemelo digital (reglas_dr, 1 semana de validación) | sarimax | 12.71 | 25.76 | 122.28 | -4.03 | 0.47 |

## Pruebas normales y anómalas

| id | prueba | superada | confort_pct | demanda_max_kw | detalle_checks |
|---|---|---|---|---|---|
| P01 | Perfil normal (semana) | True | 99.76 | 93.00 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P02 | Ola de calor +4 °C | False | 98.27 | 108.00 | confort=OK;confort_vs_baseline=FALLA;energia_menor_baseline=OK;estabilidad=OK;disponibilidad=OK |
| P03 | Ocupación fuera de horario (evento nocturno en la sala de conferencias Z03) | True | 99.81 | 92.00 | recuperacion=OK;estabilidad=OK;disponibilidad=OK |
| P04 | Sensor congelado en cubículos Z02 (4 h) | True | 99.80 | 92.00 | alarma_SENSOR_CONGELADO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P05 | Sensor fuera de rango en Oficina 2 P1 Z08 (85 °C) | True | 99.80 | 92.00 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P06 | Sensor ruidoso en Oficina 1 P1 Z07 (σ = 2 °C) | True | 99.80 | 92.00 | alarma_SENSOR_FUERA_RANGO=OK;temp_real_acotada=OK;estabilidad=OK;disponibilidad=OK |
| P07 | Falla del terminal VRF de la Oficina 1 P2 Z12 (10–14 h) | True | 99.48 | 92.00 | alarma_TEMP_ALTA=OK;estabilidad=OK;disponibilidad=OK |
| P08 | Pico de carga +25 kW en Oficina 2 P2 Z13 (13–15 h) con límite de 100 kW | True | 99.61 | 102.50 | alarma_DR_ACTIVO=OK;respuesta_dr=OK;estabilidad=OK;disponibilidad=OK |
| P09 | Pérdida del 30 % de comandos | True | 99.80 | 92.00 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
| P10 | Sobrecalentamiento del cuarto de servidores (falla del VRF-SRV, 2 h) | True | 99.80 | 92.00 | alarma_SERVIDOR_TEMP=OK;estabilidad=OK;disponibilidad=OK |

## Confiabilidad, disponibilidad y latencia

- **pruebas_superadas**: 9
- **pruebas_total**: 10
- **confiabilidad_logica_pct**: 97.368
- **disponibilidad_pct**: 100.000
- **latencia_media_ms**: 3.878
- **latencia_p99_ms**: 6.463

## Paridad Python ⇄ Node-RED

- **pasos**: 2016
- **pasos_distintos**: 0
- **max_dif_kw**: 0.000
- **alarmas_python**: 8
- **alarmas_nodered**: 8
- **latencia_media_nodered_ms**: 2.520

## Escalamiento en Panamá (mejor escenario por VPN)

| adopcion_pct | area_m2 | edificios_equivalentes | energia_ahorrada_gwh_anio | demanda_evitada_mw | ahorro_musd_anio | inversion_musd | co2_evitado_kt_anio |
|---|---|---|---|---|---|---|---|
| 5.00 | 300,000.00 | 151.52 | 40.28 | 3.57 | 6.96 | 8.91 | 12.49 |
| 15.00 | 900,000.00 | 454.55 | 120.85 | 10.70 | 20.87 | 26.73 | 37.46 |
| 30.00 | 1,800,000.00 | 909.09 | 241.70 | 21.41 | 41.74 | 53.45 | 74.93 |

## Sensibilidad

| parametro | valor | ahorro_pct | energia_ahorrada_anual_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | confort_pct |
|---|---|---|---|---|---|---|---|---|---|---|
| referencia | - | 51.63 | 243,737.91 | 25.30 | 44,962.37 | 245,685.73 | 1.39 | 681.42 | 0.05 | nan |
| tarifa | 70% | 51.63 | 243,737.91 | 25.30 | 31,473.66 | 147,809.47 | 2.04 | 430.24 | 0.05 | nan |
| capex | 70% | 51.63 | 243,737.91 | 25.30 | 44,962.37 | 263,325.73 | 0.98 | 1,016.32 | 0.04 | nan |
| tarifa | 130% | 51.63 | 243,737.91 | 25.30 | 58,451.08 | 343,562.00 | 1.06 | 932.61 | 0.05 | nan |
| capex | 130% | 51.63 | 243,737.91 | 25.30 | 44,962.37 | 228,045.73 | 1.81 | 501.09 | 0.06 | nan |
| ems.setpoint_ocupado_c | 23.00 | 48.08 | 226,954.91 | 3.16 | 38,364.87 | 197,813.25 | 1.65 | 558.56 | 0.05 | 98.46 |
| ems.setpoint_ocupado_c | 25.00 | 55.23 | 260,709.94 | 28.89 | 48,252.98 | 269,562.96 | 1.29 | 742.70 | 0.05 | 94.73 |
| ems.limite_demanda_kw | 153 | 51.63 | 243,737.91 | 25.30 | 44,962.37 | 245,685.73 | 1.39 | 681.42 | 0.05 | 98.19 |
| ems.limite_demanda_kw | 187 | 51.63 | 243,737.91 | 25.30 | 44,962.37 | 245,685.73 | 1.39 | 681.42 | 0.05 | 98.19 |
| ems.luces_desocupado_ems | 0.10 | 49.63 | 234,275.47 | 23.33 | 42,938.69 | 231,001.61 | 1.46 | 643.74 | 0.05 | 98.05 |
| ems.luces_desocupado_ems | 0.30 | 45.57 | 215,107.39 | 20.21 | 39,027.45 | 202,621.03 | 1.62 | 570.90 | 0.05 | 97.68 |
| edificio.t_suelo_c | 24.00 | 51.93 | 237,820.04 | 25.44 | 44,066.71 | 239,186.72 | 1.42 | 664.74 | 0.05 | 98.97 |
| edificio.t_suelo_c | 30.00 | 51.38 | 249,768.59 | 23.92 | 45,641.41 | 250,612.96 | 1.37 | 694.07 | 0.05 | 95.25 |
| ocupacion | 80% | 53.60 | 251,507.51 | 26.24 | 46,350.53 | 255,758.48 | 1.35 | 707.27 | 0.05 | 99.11 |
| ocupacion | 120% | 50.72 | 240,669.71 | 24.06 | 44,258.02 | 240,574.90 | 1.42 | 668.31 | 0.05 | 98.09 |
