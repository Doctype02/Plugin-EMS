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

from .kpi import serie_fv
from .simulacion import simular

ESCENARIOS = {"base": "baseline", "ems": "reglas_dr"}


def horario(cfg: dict, controlador: str, anio: int = 2026, dias: float | None = None) -> pd.DataFrame:
    """Simula el año (o `dias`) y lo resume por hora (kW medios, kWh, costo, CO₂, demanda máxima de 15 min)."""
    dias = dias or (366 if pd.Timestamp(f"{anio}-12-31").dayofyear == 366 else 365)
    r = simular(cfg, controlador, dias=dias, inicio=f"{anio}-01-01 00:00")
    m = r.medidor.copy()
    paso_h = cfg["edificio"]["paso_min"] / 60
    fv = serie_fv(m, cfg) if cfg.get("fv") else pd.Series(0.0, index=m.index)
    red = m["p_total_kw"] - fv
    imp, exp_ = red.clip(lower=0), (-red).clip(lower=0)
    n15 = max(int(round(15 / cfg["edificio"]["paso_min"])), 1)
    dem15 = imp.rolling(n15, min_periods=1).mean()
    tar = cfg["tarifa"]
    df = pd.DataFrame({
        "p_total_kw": m["p_total_kw"],
        "p_red_kw": imp,
        "p_fv_kw": fv,
        "p_hvac_kw": m["p_hvac_kw"],
        "p_luces_kw": m["p_luces_kw"],
        "p_equipos_kw": m["p_equipos_kw"] + m["p_fija_kw"],
        "e_kwh": m["p_total_kw"] * paso_h,
        "e_red_kwh": imp * paso_h,
        "e_fv_kwh": fv * paso_h,
        "e_hvac_kwh": m["p_hvac_kw"] * paso_h,
        "e_luces_kwh": m["p_luces_kw"] * paso_h,
        "e_equipos_kwh": (m["p_equipos_kw"] + m["p_fija_kw"]) * paso_h,
        # costo de la energía comprada (los excedentes se acreditan) y CO₂ de la energía comprada
        "costo_energia_usd": (imp * m["precio_usd_kwh"] - exp_ * tar.get("precio_excedente_usd_kwh", 0.0)) * paso_h,
        "co2_kg": imp * paso_h * tar["factor_co2_kg_kwh"],
        "dem15_kw": dem15,
        "irr_wm2": m["irr_wm2"],
        "t_ext_c": m["t_ext_c"],
    }, index=m.index)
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
