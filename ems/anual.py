"""Año completo sin EMS (línea base) y con EMS (reglas + respuesta a la demanda), los dos con paneles.

Alimenta las gráficas por meses del dashboard «Resultados»: consumo, red, paneles, demanda máxima, costo, CO₂,
consumo por tipo e irradiación. Se guarda por hora en `resultados/anual_horario.csv` y en InfluxDB
(medida `anual`, etiqueta `escenario` = `base` | `ems`).

    python -m ems anual            # simula 2026 (≈ 11 min) y exporta si hay INFLUX_URL
"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from .kpi import intervalos_15, serie_fv
from .simulacion import simular

ESCENARIOS = {"base": "baseline", "ems": "reglas_dr"}


def horario(cfg: dict, controlador: str, anio: int = 2026, dias: float | None = None) -> pd.DataFrame:
    """Simula el año (o `dias`) en intervalos estándar de 15 min (medidor y paneles) y lo resume por hora (kW medios,
    kWh = suma de los 4 intervalos × 15/60, costo, CO₂ y demanda máxima de 15 min)."""
    dias = dias or (366 if pd.Timestamp(f"{anio}-12-31").dayofyear == 366 else 365)
    r = simular(cfg, controlador, dias=dias, inicio=f"{anio}-01-01 00:00")
    m = r.medidor.copy()
    fv = serie_fv(m, cfg) if cfg.get("fv") else pd.Series(0.0, index=m.index)
    # estándar de medición: intervalos de 15 min para el medidor y los paneles (kpi.intervalos_15)
    q = intervalos_15(m, fv)
    c = m[["p_hvac_kw", "p_luces_kw", "p_equipos_kw", "p_fija_kw", "irr_wm2", "t_ext_c"]].resample("15min").mean().loc[q.index]
    h15 = 0.25
    tar = cfg["tarifa"]
    df = pd.DataFrame({
        "p_total_kw": q["total"],
        "p_red_kw": q["imp"],
        "p_fv_kw": q["fv"],
        "p_hvac_kw": c["p_hvac_kw"],
        "p_luces_kw": c["p_luces_kw"],
        "p_equipos_kw": c["p_equipos_kw"] + c["p_fija_kw"],
        "e_kwh": q["total"] * h15,
        "e_red_kwh": q["imp"] * h15,
        "e_fv_kwh": q["fv"] * h15,
        "e_hvac_kwh": c["p_hvac_kw"] * h15,
        "e_luces_kwh": c["p_luces_kw"] * h15,
        "e_equipos_kwh": (c["p_equipos_kw"] + c["p_fija_kw"]) * h15,
        # costo de la energía comprada (los excedentes se acreditan) y CO₂ de la energía comprada
        "costo_energia_usd": (q["imp"] * q["precio"] - q["exp"] * tar.get("precio_excedente_usd_kwh", 0.0)) * h15,
        "co2_kg": q["imp"] * h15 * tar["factor_co2_kg_kwh"],
        "dem15_kw": q["imp"],   # demanda de 15 min = el promedio del intervalo
        "irr_wm2": c["irr_wm2"],
        "t_ext_c": c["t_ext_c"],
    }, index=q.index)
    agg = {c: ("mean" if c.startswith(("p_", "irr", "t_")) else "max" if c == "dem15_kw" else "sum") for c in df}
    return df.resample("1h").agg(agg)


def correr(cfg: dict, salida: Path, anio: int = 2026, escritor=None) -> pd.DataFrame:
    partes = []
    for esc, ctrl in ESCENARIOS.items():
        print(f"[anual] simulando {anio} · {esc} ({ctrl}) …")
        h = horario(cfg, ctrl, anio)
        h.insert(0, "escenario", esc)
        partes.append(h)
    tabla = pd.concat(partes)
    salida.mkdir(parents=True, exist_ok=True)
    tabla.to_csv(salida / "anual_horario.csv", index_label="ts")
    resumen = tabla.groupby("escenario")[["e_kwh", "e_red_kwh", "e_fv_kwh", "costo_energia_usd", "co2_kg"]].sum()
    resumen["demanda_max_kw"] = tabla.groupby("escenario")["dem15_kw"].max()
    print(resumen.round(1).to_string())
    if escritor is not None and escritor.habilitado:
        exportar(tabla, escritor)
    return tabla


def exportar(tabla: pd.DataFrame, escritor) -> None:
    for esc, h in tabla.groupby("escenario"):
        for ts, fila in h.drop(columns="escenario").iterrows():
            escritor._p("anual", ts, {"escenario": esc},
                        {k: float(v) for k, v in fila.items() if pd.notna(v) and np.isfinite(v)})
            escritor.flush()   # en tandas de 500 (un servidor pequeño no acepta 8 760 horas de una vez)
        escritor.flush(forzar=True)
    print(f"[anual] exportado a InfluxDB (medida anual, {len(tabla)} horas)")


def exportar_csv(ruta: Path, escritor) -> None:
    """Exporta un año ya simulado (otro equipo puede simularlo y aquí sólo se carga)."""
    if not escritor.habilitado:
        raise SystemExit("Defina INFLUX_URL e INFLUX_TOKEN")
    tabla = pd.read_csv(ruta, index_col="ts", parse_dates=["ts"])
    exportar(tabla, escritor)
