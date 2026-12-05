# Resumen de resultados (generado automáticamente)

## Auditoría energética (línea base)

- **area_m2**: 1,980.000
- **energia_semana_kwh**: 43,631.634
- **energia_anual_mwh**: 568.770
- **eui_kwh_m2_anio**: 287.257
- **demanda_max_15min_kw**: 131.586
- **factor_carga**: 0.493
- **fp_medio**: 0.910
- **costo_anual_usd**: 112,870.409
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
| baseline | 43,631.63 | 131.59 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas | 23,236.33 | 107.88 | 98.50 | 46.74 | 20,395.31 | 23.71 | 45,942.35 | 252,796.65 | 1.36 | 699.67 | 0.04 | 82.42 |
| reglas_dr | 23,236.29 | 107.88 | 98.50 | 46.74 | 20,395.35 | 23.71 | 45,942.44 | 252,797.28 | 1.36 | 699.67 | 0.04 | 82.42 |
| mpc | 23,101.90 | 113.63 | 98.72 | 47.05 | 20,529.73 | 17.96 | 45,179.79 | 247,263.41 | 1.39 | 685.47 | 0.04 | 82.96 |
| baseline_fv | 36,322.39 | 112.16 | 100.00 | nan | nan | nan | nan | nan | nan | nan | nan | nan |
| reglas_fv | 17,579.73 | 92.96 | 98.50 | 51.60 | 18,742.66 | 19.20 | 43,907.01 | 238,027.90 | 1.43 | 661.77 | 0.05 | 75.74 |
| reglas_dr_fv | 17,579.68 | 92.96 | 98.50 | 51.60 | 18,742.70 | 19.20 | 43,907.10 | 238,028.53 | 1.43 | 661.77 | 0.05 | 75.74 |
| mpc_fv | 17,446.49 | 96.21 | 98.72 | 51.97 | 18,875.90 | 15.95 | 43,595.07 | 235,764.39 | 1.44 | 655.96 | 0.05 | 76.28 |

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
| P01 | Perfil normal (semana) | True | 99.76 | 93.10 | confort=OK;demanda_max=OK;estabilidad=OK;disponibilidad=OK |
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
- **latencia_media_ms**: 2.831
- **latencia_p99_ms**: 4.685

## Paridad Python ⇄ Node-RED

- **pasos**: 2016
- **pasos_distintos**: 0
- **max_dif_kw**: 0.000
- **alarmas_python**: 8
- **alarmas_nodered**: 8
- **latencia_media_nodered_ms**: 1.755

## Escalamiento en Panamá (mejor escenario por VPN)

| adopcion_pct | area_m2 | edificios_equivalentes | energia_ahorrada_gwh_anio | demanda_evitada_mw | ahorro_musd_anio | inversion_musd | co2_evitado_kt_anio |
|---|---|---|---|---|---|---|---|
| 5.00 | 300,000.00 | 151.52 | 40.28 | 3.59 | 6.96 | 8.91 | 12.49 |
| 15.00 | 900,000.00 | 454.55 | 120.85 | 10.78 | 20.88 | 26.73 | 37.46 |
| 30.00 | 1,800,000.00 | 909.09 | 241.70 | 21.55 | 41.77 | 53.45 | 74.93 |

## Sensibilidad

| parametro | valor | ahorro_pct | energia_ahorrada_anual_kwh | pico_evitado_kw | ahorro_total_usd_anio | vpn_usd | payback_anios | roi_pct | costo_kwh_evitado_usd | confort_pct |
|---|---|---|---|---|---|---|---|---|---|---|
| referencia | - | 51.63 | 243,735.97 | 24.94 | 44,898.35 | 245,221.21 | 1.40 | 680.23 | 0.05 | nan |
| tarifa | 70% | 51.63 | 243,735.97 | 24.94 | 31,428.84 | 147,484.30 | 2.05 | 429.40 | 0.05 | nan |
| capex | 70% | 51.63 | 243,735.97 | 24.94 | 44,898.35 | 262,861.21 | 0.98 | 1,014.61 | 0.04 | nan |
| tarifa | 130% | 51.63 | 243,735.97 | 24.94 | 58,367.85 | 342,958.12 | 1.06 | 931.06 | 0.05 | nan |
| capex | 130% | 51.63 | 243,735.97 | 24.94 | 44,898.35 | 227,581.21 | 1.81 | 500.18 | 0.06 | nan |
| ems.setpoint_ocupado_c | 23.00 | 48.08 | 226,953.02 | 3.16 | 38,364.77 | 197,812.48 | 1.65 | 558.56 | 0.05 | 98.46 |
| ems.setpoint_ocupado_c | 25.00 | 55.22 | 260,701.19 | 28.89 | 48,252.48 | 269,559.35 | 1.29 | 742.69 | 0.05 | 94.73 |
| ems.limite_demanda_kw | 153 | 51.63 | 243,735.97 | 24.94 | 44,898.35 | 245,221.21 | 1.40 | 680.23 | 0.05 | 98.19 |
| ems.limite_demanda_kw | 187 | 51.63 | 243,735.97 | 24.94 | 44,898.35 | 245,221.21 | 1.40 | 680.23 | 0.05 | 98.19 |
| ems.luces_desocupado_ems | 0.10 | 49.62 | 234,262.65 | 22.97 | 42,874.42 | 230,535.23 | 1.47 | 642.54 | 0.05 | 98.05 |
| ems.luces_desocupado_ems | 0.30 | 45.57 | 215,102.30 | 19.23 | 38,850.23 | 201,335.08 | 1.63 | 567.60 | 0.05 | 97.68 |
| edificio.t_suelo_c | 24.00 | 51.93 | 237,818.05 | 25.44 | 44,066.60 | 239,185.90 | 1.42 | 664.74 | 0.05 | 98.97 |
| edificio.t_suelo_c | 30.00 | 51.38 | 249,764.05 | 23.76 | 45,611.81 | 250,398.20 | 1.37 | 693.52 | 0.05 | 95.25 |
| ocupacion | 80% | 53.60 | 251,505.54 | 25.41 | 46,199.88 | 254,665.32 | 1.35 | 704.47 | 0.05 | 99.11 |
| ocupacion | 120% | 50.72 | 240,667.77 | 24.06 | 44,257.91 | 240,574.10 | 1.42 | 668.30 | 0.05 | 98.09 |
