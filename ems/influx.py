"""Escritura a InfluxDB 2.x según docs/CONTRATO.md (§3)."""
from __future__ import annotations

import os

import pandas as pd

CAMPOS_ZONA = ["temp_c", "setpoint_c", "ocupantes", "ocupado", "lux", "luces_nivel", "equipos_nivel",
               "hvac_on", "hvac_enable", "p_luces_kw", "p_equipos_kw", "p_hvac_kw", "p_total_kw",
               "temp_real_c", "hr_pct", "hr_real_pct", "ocupado_real", "sensor_forzado",
               # sólo mientras el sensor está forzado (ems/controladores.py)
               "sensor_temp_offset_c", "sensor_temp_fijo_c", "sensor_hr_fijo_pct", "sensor_presencia",
               "sensor_congelado", "sensor_restante_min"]
CAMPOS_UNIDAD = ["p_kw", "q_frio_kw", "carga_pct", "cop", "modo", "encendido", "capacidad_pct", "setpoint_c",
                 "cop_factor", "forzado", "restante_min", "falla", "sin_energia"]
# 0 red · 1 arranque de la planta · 2 en planta · 3 verificando la red · 4 reconexión por plantas · 5 UPS · 6 sin energía
TRANSFERENCIA_COD = {"red": 0, "arranque_planta": 1, "planta": 2, "verificando_red": 3, "reconexion_por_plantas": 4,
                     "ups": 5, "sin_energia": 6}
# 0 apagada · 1 arrancando · 2 en carga · 3 enfriamiento · 4 falla
GEN_ESTADO_COD = {"apagada": 0, "arrancando": 1, "en_carga": 2, "enfriamiento": 3, "falla": 4}

CAMPOS_MEDIDOR = ["p_total_kw", "p_critica_kw", "p_no_critica_kw", "p_hvac_kw", "p_luces_kw", "p_equipos_kw",
                  "p_fija_kw", "q_kvar", "s_kva", "fp", "v_ll", "i_a", "e_kwh", "demanda_15min_kw", "t_ext_c",
                  "hr_pct", "irr_wm2", "precio_usd_kwh", "p_fv_kw", "p_red_kw", "e_fv_kwh", "red_ok", "ups_kw", "ups_min", "ups_kva", "ups_carga_pct",
                  # pico de arranque de los compresores (potencia y corriente instantáneas)
                  "p_pico_kw", "p_arranque_kw", "n_arranques_equipos", "i_pico_a",
                  # las tres líneas del sistema trifásico
                  "i_l1_a", "i_l2_a", "i_l3_a", "v_l1_v", "v_l2_v", "v_l3_v", "p_l1_kw", "p_l2_kw", "p_l3_kw",
                  "desbalance_pct", "i_gen_a",
                  # secuencia de transferencia y estado de la planta (como números, ver medidor())
                  "transferencia_cod", "gen_estado_cod", "gen_arranque_restante_s",
                  # planta de respaldo (docs/PLANTA_RESPALDO.md)
                  "modo_energia_cod", "p_gen_kw", "gen_carga_pct", "s_gen_kva", "gen_carga_kva_pct", "gen_fp", "gen_combustible_l", "gen_combustible_pct",
                  "gen_consumo_l_h", "gen_autonomia_h", "e_gen_kwh", "p_fv_recortada_kw",
                  # día simulado elegido en el panel (AAAA-MM-DD) y su desfase respecto de hoy
                  "dia_simulado", "desfase_dias", "t_sim_ms", "velocidad"]


def _num(v):
    if isinstance(v, bool):
        return int(v)
    return float(v)


class Escritor:
    """Envoltura del cliente oficial. Sin INFLUX_URL queda deshabilitado (no-op)."""

    def __init__(self, url: str | None = None, token: str | None = None, org: str | None = None,
                 bucket: str | None = None, edificio: str | None = None):
        self.url = url or os.getenv("INFLUX_URL")
        self.token = token or os.getenv("INFLUX_TOKEN", "")
        self.org = org or os.getenv("INFLUX_ORG", "utp")
        self.bucket = bucket or os.getenv("INFLUX_BUCKET", "ems")
        self.edificio = edificio or os.getenv("EMS_EDIFICIO", "edificio1")
        self.habilitado = bool(self.url)
        self._buf: list = []
        if self.habilitado:
            from influxdb_client import InfluxDBClient, Point, WritePrecision
            from influxdb_client.client.write_api import SYNCHRONOUS

            self.Point, self.WP = Point, WritePrecision
            self.cliente = InfluxDBClient(url=self.url, token=self.token, org=self.org, timeout=10_000)
            self.api = self.cliente.write_api(write_options=SYNCHRONOUS)

    # ------------------------------------------------------------------ puntos
    def _p(self, medida: str, ts, tags: dict, campos: dict):
        p = self.Point(medida).tag("edificio", self.edificio)
        for k, v in tags.items():
            p = p.tag(k, str(v))
        for k, v in campos.items():
            if v is None:
                continue
            p = p.field(k, v if isinstance(v, str) else _num(v))
        self._buf.append(p.time(pd.Timestamp(ts).to_pydatetime(), self.WP.S))

    def zona(self, ts, z: dict, escenario: str = "live"):
        if not self.habilitado:
            return
        tags = {"zona": z["zona"], "nombre": z["nombre"], "tipo": z["tipo"],
                "critica": "si" if z["critica"] else "no", "escenario": escenario}
        self._p("zona", ts, tags, {k: z[k] for k in CAMPOS_ZONA if k in z})

    def unidad(self, ts, u: dict, escenario: str = "live"):
        if self.habilitado:
            self._p("unidad", ts, {"unidad": u["unidad"], "tipo": u["tipo"], "escenario": escenario},
                    {k: (-1.0 if k == "restante_min" and u[k] is None and u.get("forzado") else u[k])
                     for k in CAMPOS_UNIDAD if k in u})

    def medidor(self, ts, m: dict, escenario: str = "live"):
        if self.habilitado:
            if "modo_energia" in m:
                # como número para no mezclar tipos en las consultas: 1 red, 2 planta de respaldo, 3 UPS, 0 sin energía
                m = {**m, "modo_energia_cod": {"red": 1, "generador": 2, "ups": 3}.get(m["modo_energia"], 0)}
            if "transferencia" in m:
                m = {**m, "transferencia_cod": TRANSFERENCIA_COD.get(m["transferencia"], 0)}
            if "gen_estado" in m:
                m = {**m, "gen_estado_cod": GEN_ESTADO_COD.get(m["gen_estado"], 0)}
            self._p("medidor", ts, {"escenario": escenario}, {k: m[k] for k in CAMPOS_MEDIDOR if k in m})

    def ems(self, ts, est: dict, escenario: str = "live"):
        if self.habilitado:
            campos = {"dr_activo": est.get("dr_activo", False), "limite_kw": est.get("limite_kw", 0),
                      "n_alarmas": est.get("n_alarmas", 0), "latencia_ms": est.get("latencia_ms", 0.0)}
            # actividad de cada regla del EMS (zonas afectadas en el paso) → dashboard «Reglas del EMS»
            for k, v in (est.get("reglas") or {}).items():
                if isinstance(v, (int, float, bool)):
                    campos[f"r_{k}"] = v
            ms = est.get("modo_seguro")
            campos["r_modo_seguro"] = len(ms) if isinstance(ms, (list, tuple, set)) else (ms or 0)
            if isinstance(est.get("manual"), list):
                campos["r_manual"] = len(est["manual"])
            self._p("ems", ts, {"escenario": escenario, "modo": est.get("modo", "?")}, campos)

    def alarma(self, a: dict, escenario: str = "live"):
        if self.habilitado:
            self._p("alarma", a["ts"], {"escenario": escenario, "nivel": a["nivel"], "codigo": a["codigo"],
                                        "zona": a["zona"]},
                    {"mensaje": a["mensaje"], "valor": a.get("valor") if a.get("valor") is not None else 0.0})

    def reloj(self, ts, t_sim, velocidad: float):
        """Reloj de la simulación (escenario live, hora real): qué día y hora se simulan y a qué velocidad
        (0 = en pausa). «Tiempo real», «Zonas» y «Alarmas» lo leen para saber qué día del escenario `sim` mostrar."""
        if self.habilitado:
            t_sim = pd.Timestamp(t_sim)
            self._p("reloj", ts, {"escenario": "live"},
                    {"t_sim_ms": float(t_sim.value // 1_000_000), "velocidad": float(velocidad),
                     "dia_simulado": t_sim.strftime("%Y-%m-%d")})

    def selecciones(self, ts, sels: list[dict], escenario: str = "live"):
        """Selecciones activas del operador desde el panel 3D (eventos, ajustes, sensores, personas). Se escriben
        en cada paso mientras duran, para que «Tiempo real» y el panel (al recargar) sepan qué está simulado."""
        if not self.habilitado:
            return
        self._p("simulacion", ts, {"escenario": escenario, "tipo": "resumen"}, {"n_activas": len(sels)})
        for s in sels:
            campos = {"detalle": str(s.get("detalle") or ""), "usuario": str(s.get("usuario") or ""),
                      "objetivo": str(s.get("objetivo") or ""), "clase": str(s.get("clase") or ""),
                      "restante_min": float(s["restante_min"]) if s.get("restante_min") is not None else -1.0}
            for k in ("transcurrido_min", "intensidad", "personas", "porcentaje"):
                if s.get(k) is not None:
                    campos[k] = float(s[k])
            self._p("simulacion", ts, {"escenario": escenario, "tipo": s["tipo"], "id": s["id"]}, campos)

    def auditoria(self, a: dict):
        """Orden recibida por el endpoint de control (hora real, no simulada): quién, qué y con qué resultado."""
        if self.habilitado:
            self._p("auditoria", a.get("ts") or pd.Timestamp.now(tz="UTC"),
                    {"tipo": a.get("tipo", "?"), "resultado": "aceptada" if a.get("ok") else "rechazada"},
                    {"usuario": str(a.get("usuario") or "(sin nombre)"), "objetivo": str(a.get("objetivo") or ""),
                     "codigo": int(a.get("codigo", 0)), "ip": str(a.get("ip") or ""), "detalle": str(a.get("detalle") or "")})

    def pronostico(self, serie: pd.Series, modelo: str, real: pd.Series | None = None):
        if not self.habilitado:
            return
        for ts, v in serie.items():
            campos = {"p_kw_pred": float(v)}
            if real is not None and ts in real.index and pd.notna(real[ts]):
                campos["p_kw_real"] = float(real[ts])
            self._p("pronostico", ts, {"modelo": modelo}, campos)

    def kpi(self, ts, escenario: str, campos: dict):
        if self.habilitado:
            limpios = {k: float(v) for k, v in campos.items()
                       if isinstance(v, (int, float)) and pd.notna(v) and abs(float(v)) != float("inf")}
            self._p("kpi", ts, {"escenario": escenario}, limpios)

    def flush(self, forzar: bool = False):
        if self.habilitado and self._buf and (forzar or len(self._buf) >= 500):
            self.api.write(bucket=self.bucket, org=self.org, record=self._buf)
            self._buf = []

    def cerrar(self):
        if self.habilitado:
            self.flush(forzar=True)
            self.cliente.close()


def exportar_resultado(esc: Escritor, res, escenario: str):
    """Sube una simulación offline completa (para comparar escenarios en Grafana)."""
    for z in res.zonas.to_dict("records"):
        esc.zona(z["ts"], z, escenario)
        esc.flush()
    for ts, m in res.medidor.iterrows():
        esc.medidor(ts, m.to_dict(), escenario)
        esc.flush()
    for e in res.estado.to_dict("records"):
        esc.ems(e["ts"], e, escenario)
        esc.flush()
    for a in res.alarmas.to_dict("records"):
        esc.alarma(a, escenario)
    esc.flush(forzar=True)
