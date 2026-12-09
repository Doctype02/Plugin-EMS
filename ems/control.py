"""Algoritmos de control del EMS.

- `Baseline`: operación típica sin EMS (horarios fijos, setpoint 22.5 °C, ventilación de diseño).
- `Reglas`: setpoints por ocupación con retardo de vacancia, pre-enfriamiento escalonado, aire apagado fuera
  de horario (noches y fines de semana, con protección por calor), rampa de consigna, arranque escalonado de
  los terminales, aprovechamiento de luz natural y corte de standby; el termostato local hace on/off con
  histéresis.
- `ReglasDR`: Reglas + respuesta a la demanda (deslastre escalonado con histéresis sobre la demanda
  de 15 min).
- `MPC`: ReglasDR para luces/equipos + MPC simplificado (horizonte finito, búsqueda exhaustiva de
  la modulación del HVAC por zona con modelo RC) que minimiza costo energético + confort + pico.

Todos usan sólo valores *medidos* (temperatura del sensor, ocupación, lux, medidor), nunca el estado
real del modelo, y pasan por el `Supervisor`, que valida sensores, genera alarmas y fuerza modo seguro.
"""
from __future__ import annotations

from collections import defaultdict, deque

import numpy as np
import pandas as pd

from .config import horario, zonas
from .edificio import LUX_ARTIFICIAL, Q_PERSONA_KW, RHO_CP, fraccion_carga


def precio(cfg: dict, t: pd.Timestamp) -> float:
    tar = cfg["tarifa"]
    a, b = tar["hora_punta"]
    if t.dayofweek < 5 and a <= t.hour < b:
        return tar["precio_punta_usd_kwh"]
    return tar["precio_fuera_punta_usd_kwh"]


def hora(t: pd.Timestamp) -> float:
    return t.hour + t.minute / 60.0


# ============================================================================ Supervisor
class Supervisor:
    """Validación de sensores y alarmas (con detección por flanco)."""

    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.e = cfg["ems"]
        self.paso = cfg["edificio"]["paso_min"]
        self.hist = defaultdict(lambda: deque(maxlen=6))
        self.cont = defaultdict(int)
        self.activas: set[tuple[str, str]] = set()
        self.invalidos: set[str] = set()
        # aforo de diseño por zona (personas) para las alertas de ocupación
        self.aforo = {z.id: z.ocupantes for z in zonas(cfg) if z.ocupantes > 0}

    def sensor_valido(self, zid: str, temp: float) -> bool:
        h = self.hist[zid]
        h.append(temp)
        if temp is None or not np.isfinite(temp) or temp < 5 or temp > 50:
            motivo = "SENSOR_FUERA_RANGO"
        elif len(h) == h.maxlen and np.ptp(h) < 0.005:
            motivo = "SENSOR_CONGELADO"
        elif len(h) >= 4 and np.sum(np.abs(np.diff(list(h))) > 1.2) >= 3:
            motivo = "SENSOR_FUERA_RANGO"
        else:
            motivo = None
        if motivo:
            self.invalidos.add(zid)
            self._motivo = motivo
            return False
        self.invalidos.discard(zid)
        return True

    def _cond(self, clave: tuple[str, str], activa: bool, pasos: int = 1) -> bool:
        """True sólo en el flanco de subida tras 'pasos' consecutivos."""
        self.cont[clave] = self.cont[clave] + 1 if activa else 0
        if self.cont[clave] >= pasos and clave not in self.activas:
            self.activas.add(clave)
            return True
        if not activa:
            self.activas.discard(clave)
        return False

    def evaluar(self, t, tel: list[dict], med: dict, limite_kw: float, dr_activo: bool) -> list[dict]:
        al = []

        def add(nivel, codigo, zona, msg, valor=None):
            al.append({"ts": t.isoformat(), "nivel": nivel, "codigo": codigo, "zona": zona,
                       "mensaje": msg, "valor": valor})

        # el pre-enfriamiento (hasta `precool_max_min` antes de la entrada) enciende el aire sin gente a propósito
        o = self.cfg["ocupacion"]
        adelanto = max(self.e.get("precool_max_min", 0), self.e.get("precool_min", 0)) / 60
        en_precool = t.dayofweek < 5 and o["hora_entrada"] - adelanto <= hora(t) < o["hora_entrada"] + 0.5
        # ocupación sostenida 15 min sobre el aforo: alerta (> aforo_alerta_pct) o crítica (≥ aforo_critico_pct)
        pct_alerta = self.e.get("aforo_alerta_pct", 100)
        pct_crit = self.e.get("aforo_critico_pct", 125)
        pasos_ocup = max(1, int(15 / self.paso))
        personas = aforo_total = 0
        for z in tel:
            cap = self.aforo.get(z["zona"])
            n = z.get("ocupantes")
            if not cap or n is None:
                continue
            personas += n
            aforo_total += cap
            pct = 100 * n / cap
            texto = f"{n} personas en {z['zona']} (aforo {cap}, {pct:.0f} %)"
            if self._cond((z["zona"], "OCUP_CRIT"), pct >= pct_crit, pasos_ocup):
                add("crit", "OCUPACION_CRITICA", z["zona"], texto, n)
            if self._cond((z["zona"], "OCUP_ALTA"), pct_alerta < pct < pct_crit, pasos_ocup):
                add("warn", "OCUPACION_ALTA", z["zona"], texto, n)
        if aforo_total:
            pct = 100 * personas / aforo_total
            if self._cond(("EDIF", "OCUP"), pct > pct_alerta):
                add("crit" if pct >= pct_crit else "warn", "OCUPACION_EDIFICIO", "EDIF",
                    f"{personas} personas en el edificio (aforo {aforo_total}, {pct:.0f} %)", personas)
        for z in tel:
            zid, tm = z["zona"], z["temp_c"]
            valido = self.sensor_valido(zid, tm)
            if self._cond((zid, "SENSOR"), not valido):
                add("crit", getattr(self, "_motivo", "SENSOR_FUERA_RANGO"), zid,
                    f"Sensor de temperatura no confiable ({tm}) → modo seguro", tm)
            if not valido:
                continue
            if self._cond((zid, "TEMP_ALTA"), z["ocupado"] and tm > self.e["confort_max_c"], 3):
                add("warn", "TEMP_ALTA", zid, f"{tm:.1f} °C > {self.e['confort_max_c']} °C con ocupación", tm)
            if self._cond((zid, "TEMP_BAJA"), z["ocupado"] and tm < self.e["confort_min_c"], 3):
                add("info", "TEMP_BAJA", zid, f"{tm:.1f} °C < {self.e['confort_min_c']} °C con ocupación", tm)
            if z["tipo"] == "servidores" and self._cond((zid, "SERVIDOR_TEMP"), tm > self.e["alarma_servidor_c"], 2):
                add("crit", "SERVIDOR_TEMP", zid, f"Cuarto de servidores a {tm:.1f} °C", tm)
            if not z["critica"] and self._cond(
                    (zid, "HVAC_SIN_OCUP"), z["hvac_on"] and not z["ocupado"] and not en_precool, int(60 / self.paso)):
                add("info", "HVAC_ON_SIN_OCUPACION", zid, "HVAC encendido > 60 min sin ocupación")
        if self._cond(("EDIF", "PICO"), med["demanda_15min_kw"] > limite_kw):
            add("warn", "PICO_DEMANDA", "EDIF", f"Demanda 15 min {med['demanda_15min_kw']:.1f} kW > {limite_kw} kW",
                med["demanda_15min_kw"])
        if self._cond(("EDIF", "DR"), dr_activo):
            add("info", "DR_ACTIVO", "EDIF", "Respuesta a la demanda activada")
        return al


# ============================================================================ Controladores
class Controlador:
    nombre = "base"
    usa_dr = False
    secuencial = False   # rampa de setpoint + arranque escalonado de los terminales (EMS)

    def __init__(self, cfg: dict):
        self.cfg = cfg
        self.e = cfg["ems"]
        self.zonas = zonas(cfg)
        self.zmap = {z.id: z for z in self.zonas}
        self.sup = Supervisor(cfg)
        self.limite_kw = self.e["limite_demanda_kw"]
        self.dr_activo = False
        self.dr_etapa = 0
        self._dr_cont = 0
        self.alarmas: list[dict] = []
        self.ultimo_ocupado: dict[str, pd.Timestamp] = {}
        self._luz: dict[str, tuple[pd.Timestamp, float]] = {}   # último recálculo de luz natural por zona
        self.modo_seguro: set[str] = set()
        self.reglas: dict[str, int] = {}
        self.emergencia = False   # edificio alimentado por la planta de respaldo (sin red)
        self._modo_prev: str | None = None
        self.resp = (cfg.get("respaldo") or {})

    # ---------------------------------------------------------------- utilidades
    def ocupado_efectivo(self, t, z: dict) -> bool:
        if z["ocupado"]:
            self.ultimo_ocupado[z["zona"]] = t
            return True
        u = self.ultimo_ocupado.get(z["zona"])
        return u is not None and (t - u) <= pd.Timedelta(minutes=self.e["retardo_vacancia_min"])

    def luz_natural(self, t, z: dict) -> float:
        """Nivel de luces con aprovechamiento de luz natural, sin parpadeos: se recalcula cada
        `luces_recalculo_min` (no en cada paso); si falta luz sube enseguida, pero sólo atenúa si sobra al menos
        `luces_banda_bajar` (histéresis). Entre recálculos mantiene el último nivel."""
        lux_dia = max(z["lux"] - LUX_ARTIFICIAL * z["luces_nivel"], 0.0)
        pedido = float(np.clip((self.e["lux_objetivo"] - lux_dia) / LUX_ARTIFICIAL, 0.1, 1.0))
        pedido = round(round(pedido / 0.05) * 0.05, 2)
        previo = self._luz.get(z["zona"])
        if previo is not None:
            t0, nivel = previo
            if t - t0 < pd.Timedelta(minutes=self.e.get("luces_recalculo_min", 0)):
                return nivel
            if pedido < nivel and nivel - pedido < self.e.get("luces_banda_bajar", 0.0) - 1e-9:
                pedido = nivel
        self._luz[z["zona"]] = (t, pedido)
        return pedido

    def horario_laboral(self, t) -> bool:
        o = self.cfg["ocupacion"]
        return t.dayofweek < 5 and o["hora_entrada"] - 0.5 <= hora(t) < o["hora_salida"] + 0.5

    def arranque_planta(self, t, zid: str, tipo: str) -> tuple[bool, float] | None:
        """Encendido escalonado por planta (`ems.arranque_por_planta`). Dentro de la ventana sin reglas de
        temperatura de un día laborable devuelve (encendido, consigna) de la zona; fuera de ella, None."""
        ap = self.e.get("arranque_por_planta")
        if not ap or t.dayofweek >= 5:
            return None
        h = hora(t)
        ini, fin = ap.get("sin_reglas_temperatura_h", [ap["inicio_h"], self.cfg["ocupacion"]["hora_entrada"]])
        ini0, paso = self.turno_arranque(t)
        ini = min(ini, ini0)
        orden = list(ap.get("orden", []))
        # la ventana incluye el paso en que arranca la última planta (si no, competiría por el turno con las
        # zonas que vuelven a las reglas normales)
        paso_h = self.cfg["edificio"]["paso_min"] / 60.0
        fin = max(fin, ini0 + (len(orden) - 1) * paso / 60.0 + paso_h)
        if not ini <= h < fin - 1e-9:
            return None
        planta = self.zmap[zid].planta
        if tipo in (ap.get("excluir_tipos") or []) or planta not in orden:
            return False, float(ap["setpoint_c"])
        ini0, paso = self.turno_arranque(t)
        inicio = ini0 + orden.index(planta) * paso / 60.0
        return h >= inicio - 1e-9, float(ap["setpoint_c"])

    def turno_arranque(self, t) -> tuple[float, float]:
        """Hora del primer encendido y minutos entre plantas. Tras un día sin actividad (lunes) el edificio está
        caliente: empieza antes y más espaciado (`tras_descanso`) para enfriarlo poco a poco antes de abrir."""
        ap = self.e["arranque_por_planta"]
        td = ap.get("tras_descanso")
        if td and (t - pd.Timedelta(days=1)).dayofweek >= 5:
            return float(td["inicio_h"]), float(td["intervalo_min"])
        return float(ap["inicio_h"]), float(ap["intervalo_min"])

    def precool(self, t, temp_c: float | None = None) -> bool:
        """Pre-enfriamiento antes de la entrada. Con la temperatura de la zona aplica el arranque óptimo: cuanto
        más caliente está (lunes tras el fin de semana apagado), antes empieza, hasta `precool_max_min`.
        Con `ems.arranque_por_planta` no hay pre-enfriamiento por temperatura: manda el horario por planta."""
        if self.e.get("arranque_por_planta"):
            return False
        o = self.cfg["ocupacion"]
        h = hora(t)
        adelanto = self.e["precool_min"]
        if temp_c is not None:
            exceso = temp_c - (self.e["setpoint_ocupado_c"] + self.e.get("precool_margen_c", 1.5))
            adelanto = min(adelanto + max(exceso, 0.0) * self.e.get("precool_min_por_grado", 0.0),
                           max(self.e.get("precool_max_min", adelanto), adelanto))
        return t.dayofweek < 5 and o["hora_entrada"] - adelanto / 60 <= h < o["hora_entrada"]

    def antes_de_entrada(self, t) -> bool:
        """Madrugada de un día laborable: el edificio aún no abre (tope de potencia del pre-enfriamiento)."""
        return t.dayofweek < 5 and hora(t) < self.cfg["ocupacion"]["hora_entrada"]

    # ------------------------------------------------------------------ interfaz
    def decidir(self, t: pd.Timestamp, tel: list[dict], med: dict) -> dict[str, dict]:
        self.alarmas = self.sup.evaluar(t, tel, med, self.limite_kw, self.dr_activo)
        self.emergencia = med.get("modo_energia") == "generador"
        self._t = t
        cmds = self._decidir(t, tel, med)
        if self.secuencial:
            self._secuenciar(tel, cmds)
        if self.usa_dr:
            self._respuesta_demanda(med, cmds, tel)
        # modo seguro: sensor inválido → capacidad fija, sin depender del termostato
        self.modo_seguro = set(self.sup.invalidos)
        for z in self.zonas:
            if z.critica:
                cmds.setdefault(z.id, {})
        for zid in self.modo_seguro:
            c = cmds.setdefault(zid, {})
            mod = 1.0 if self.zmap[zid].critica else 0.55
            c.update({"hvac_enable": True, "hvac_mod": mod, "setpoint_c": self.e["setpoint_ocupado_c"]})
        for zid, c in cmds.items():
            if zid not in self.modo_seguro and "hvac_mod" not in c:
                c["hvac_mod"] = None
            # el cuarto de servidores nunca queda a oscuras: ninguna regla (DR, emergencia) baja de su mínimo
            z = self.zmap.get(zid)
            if z is not None and z.min_luces > 0 and "luces_nivel" in c:
                c["luces_nivel"] = max(c["luces_nivel"], z.min_luces)
        return cmds

    def _decidir(self, t, tel, med) -> dict[str, dict]:
        raise NotImplementedError

    def estado(self, t) -> dict:
        return {"ts": t.isoformat(), "origen": "python", "modo": self.nombre, "dr_activo": self.dr_activo,
                "dr_etapa": self.dr_etapa, "limite_kw": self.limite_kw, "n_alarmas": len(self.sup.activas),
                "modo_seguro": sorted(self.modo_seguro), "reglas": dict(self.reglas)}

    # ------------------------------------------------- rampa de setpoint y arranque escalonado
    def _secuenciar(self, tel: list[dict], cmds: dict):
        """Transiciones graduales en vez de escalones.

        1. Rampa de setpoint: la consigna enviada cambia como máximo `rampa_setpoint_c_h` °C por hora
           respecto a la que tiene el terminal. Un terminal que arranca parte de la temperatura medida, así
           el compresor sube de carga poco a poco en lugar de arrancar al 100 %.
        2. Arranque escalonado: como máximo `arranques_max_paso` terminales pasan de apagado a encendido en
           cada paso, por orden de urgencia (T − consigna); el resto espera al paso siguiente. Evita que todos
           los compresores arranquen a la vez (pico de arranque del pre-enfriamiento y del fin de un corte).
        """
        paso_c = self.e.get("rampa_setpoint_c_h", 0.0) * self.cfg["edificio"]["paso_min"] / 60.0
        n_max = int(self.e.get("arranques_max_paso", 0) or 0)
        tz = {z["zona"]: z for z in tel}
        nuevos = []
        for zid, c in cmds.items():
            z = tz.get(zid)
            if z is None or z["critica"] or not c.get("hvac_enable"):
                continue
            if not z["hvac_enable"] and c.get("ventilacion") != "fija":
                nuevos.append((-(z["temp_c"] - c["setpoint_c"]), zid))
        espera = {zid for _, zid in sorted(nuevos)[n_max:]} if n_max > 0 else set()
        n_rampa = 0
        for zid, c in cmds.items():
            z = tz.get(zid)
            if z is None or z["critica"] or "setpoint_c" not in c:
                continue
            if zid in espera:
                c["hvac_enable"] = False
                continue
            if paso_c <= 0 or not c.get("hvac_enable"):
                continue
            objetivo = c["setpoint_c"]
            previo = z["setpoint_c"] if z["hvac_enable"] else max(objetivo, min(z["temp_c"], 30.0))
            sp = previo + max(-paso_c, min(paso_c, objetivo - previo))
            c["setpoint_c"] = round(sp, 2)
            if abs(c["setpoint_c"] - objetivo) > 1e-6:
                n_rampa += 1
        self.reglas.update({"rampa_setpoint": n_rampa, "arranque_espera": len(espera),
                            "arranques": len(nuevos) - len(espera)})

    # ------------------------------------------------------- respuesta a la demanda
    def _respuesta_demanda(self, med: dict, cmds: dict, tel: list[dict]):
        """Limitador de demanda máxima en dos niveles.

        1. Rotación de compresores: con un presupuesto `limite − margen − cargas no HVAC`, se concede
           capacidad a las zonas que piden frío en orden de urgencia (T − setpoint); las demás quedan
           forzadas a 0 este paso. Zonas a menos de `dr_margen_confort_c` del límite de confort siempre
           reciben frío (el confort tiene prioridad sobre el límite de demanda).
        2. Si la demanda de 15 min aún supera el límite: deslastre de iluminación no crítica (con histéresis de
           salida de `dr_histeresis_kw` durante 3 pasos). Los enchufes no se regulan.
        """
        e_cfg = self.cfg["edificio"]
        banda = self.e["banda_histeresis_c"]
        t_ext = med["t_ext_c"]
        solicitudes, p_comp_actual = [], 0.0
        for z in tel:
            zid = z["zona"]
            p = self.zmap[zid]
            if p.critica or zid not in cmds or zid in self.sup.invalidos:
                continue
            c = cmds[zid]
            cop = p.cop * (1 - 0.012 * (t_ext - 30.0))
            fan = p.fan_kw if z["hvac_enable"] and (z["ocupado"] or z["hvac_on"]) else 0.0
            if z["hvac_on"]:
                p_comp_actual += max(z["p_hvac_kw"] - fan, 0.0)
            if not c.get("hvac_enable"):
                continue
            sp = c["setpoint_c"]
            if c.get("hvac_mod") is not None:
                pide = c["hvac_mod"]
            else:
                quiere = z["temp_c"] > sp + banda or (z["hvac_on"] and z["temp_c"] > sp - banda)
                # el terminal VRF modula con el error dentro de la banda (misma ley que el termostato)
                pide = fraccion_carga(z["temp_c"], sp, banda) if quiere else 0.0
            if pide > 0:
                # el confort sólo tiene prioridad sobre el límite donde hay gente
                solicitudes.append((z["temp_c"] - sp, zid, pide * p.hvac_kw / max(cop, 1.0), p.hvac_kw / max(cop, 1.0),
                                    bool(z["ocupado"]) and z["temp_c"] > self.e["confort_max_c"] - self.e["dr_margen_confort_c"],
                                    bool(z["hvac_on"])))
        # en emergencia el límite es la planta de respaldo (carga máxima) y la potencia medida, la de la planta
        limite = self.limite_kw
        p_medida = med.get("p_red_kw", med["p_total_kw"])
        precool_tope = self.e.get("limite_precool_kw")
        if not self.emergencia and precool_tope and self.antes_de_entrada(self._t):
            # antes de abrir no hay prisa: el pre-enfriamiento se reparte bajo un tope de potencia
            limite = min(limite, float(precool_tope))
        if self.emergencia:
            g = self.resp.get("generador") or {}
            limite = float(g.get("potencia_kw", limite)) * float(g.get("carga_max", 0.8))
            p_medida = med.get("p_gen_kw", med["p_total_kw"])
        presupuesto = limite - 3.0 - (p_medida - p_comp_actual)
        forzadas = 0
        # orden: confort con gente, luego los compresores que ya están en marcha (terminan su trabajo antes de
        # ceder el turno: rotarlos en cada paso los dejaría siempre arrancando en rampa) y después por urgencia
        for urg, zid, kw, kw_max, emergencia, _en_marcha in sorted(solicitudes, key=lambda x: (not x[4], not x[5], -x[0], x[1])):
            c = cmds[zid]
            if emergencia or kw <= presupuesto:
                presupuesto -= kw
                continue
            if c.get("hvac_mod") is not None and presupuesto > 0:
                c["hvac_mod"] = round(max(presupuesto / kw_max, 0.0), 3)
                presupuesto = 0.0
            else:
                c["hvac_mod"] = 0.0
            forzadas += 1

        d = med["p_gen_kw"] if self.emergencia else med["demanda_15min_kw"]
        if d > limite:
            self.dr_etapa, self._dr_cont = 2, 0
        elif self.dr_etapa == 2 and d < limite - self.e["dr_histeresis_kw"]:
            self._dr_cont += 1
            if self._dr_cont >= 3:
                self.dr_etapa, self._dr_cont = 0, 0
        if self.dr_etapa < 2:
            self.dr_etapa = 1 if forzadas else 0
        self.dr_activo = self.dr_etapa > 0
        self.reglas.update({"rotacion_compresores": forzadas, "dr_etapa": self.dr_etapa})
        if self.dr_etapa >= 2:
            for zid, c in cmds.items():
                if self.zmap[zid].critica:
                    continue
                if "luces_nivel" in c:
                    c["luces_nivel"] = round(c["luces_nivel"] * self.e["dr_luces_nivel"], 3)


class Baseline(Controlador):
    """Operación del modelo E+: setpoint por horario de cada zona (22 °C en horario, 28 °C fuera),
    luces por horario, equipos sin control y ventiladores continuos (o en horario, según la zona)."""
    nombre = "baseline"

    def _decidir(self, t, tel, med):
        h = hora(t)
        dow = t.dayofweek
        cmds = {}
        for z in tel:
            if z["critica"]:
                continue
            p = self.zmap[z["zona"]]
            sp = horario(self.cfg, p.horario_ac, dow, h)
            en_horario = sp < 27.5
            cmds[z["zona"]] = {
                "hvac_enable": True,
                "setpoint_c": sp,
                "ventilacion": "fija" if (p.ventilador == "continuo" or en_horario) else "dcv",
                "luces_nivel": horario(self.cfg, p.horario_luces, dow, h),
                "equipos_nivel": 1.0,
            }
        return cmds


class Reglas(Controlador):
    nombre = "reglas"
    secuencial = True

    def _reglas_zona(self, t, z: dict) -> dict:
        ocup = self.ocupado_efectivo(t, z)
        r = self.reglas
        ap = self.arranque_planta(t, z["zona"], z["tipo"]) if not self.emergencia else None
        if ap is not None:
            # ventana de encendido escalonado: sin reglas de temperatura, sólo el turno de la planta
            en, sp = ap
            r["ocupadas" if z["ocupado"] else "arranque_planta" if en else "apagadas"] += 1
            if z["ocupado"]:   # las luces se apagan en cuanto la zona queda vacía (sin retardo de vacancia)
                luces, equipos = self.luz_natural(t, z), 1.0
            else:
                self._luz.pop(z["zona"], None)   # al volver la gente se recalcula al momento
                luces, equipos = self.e["luces_desocupado_ems"], 1.0   # los enchufes no se regulan
                r["standby"] += 1
            return {"hvac_enable": en, "setpoint_c": sp, "ventilacion": "dcv", "luces_nivel": luces, "equipos_nivel": equipos}
        if z["ocupado"]:
            r["ocupadas"] += 1
        elif ocup:
            r["vacancia"] += 1
        em = self.resp.get("emergencia") or {} if self.emergencia else None
        # arranque óptimo con enclavamiento: una vez iniciado, el pre-enfriamiento sigue hasta la entrada
        # (si no, al enfriarse el aire la zona se apagaría y la masa del edificio seguiría caliente al abrir)
        pre = self.precool(t, z["temp_c"]) or (
            self.antes_de_entrada(t) and bool(z["hvac_enable"]) and z["setpoint_c"] < self.e["setpoint_desocupado_c"]
            and hora(t) >= self.cfg["ocupacion"]["hora_entrada"] - self.e.get("precool_max_min", self.e["precool_min"]) / 60)
        if ocup or pre:
            sp, en = self.e["setpoint_ocupado_c"], True
            if not ocup:
                r["precool"] += 1
            if em is not None:
                # con la planta de respaldo: consigna de emergencia (nunca por debajo del mínimo)
                sp = max(float(em.get("setpoint_c", 25.0)), float(em.get("setpoint_min_c", 24.0)), sp)
        elif self.horario_laboral(t):
            sp, en = self.e["setpoint_desocupado_c"], True
            r["setback"] += 1
        else:
            # noches, sábados y domingos: el aire queda apagado y la zona sigue al clima exterior; sólo
            # arranca como protección si supera `t_proteccion_max_c` y enfría hasta `t_proteccion_retorno_c`
            t_max, t_ret = self.e.get("t_proteccion_max_c", 32.0), self.e.get("t_proteccion_retorno_c", 30.0)
            sp = t_ret
            en = z["temp_c"] > t_max or (z["hvac_enable"] and z["temp_c"] > t_ret)
            r["proteccion_alta" if en else "apagadas"] += 1
        if z["ocupado"]:   # las luces se apagan en cuanto la zona queda vacía (sin retardo de vacancia)
            luces = self.luz_natural(t, z)
            equipos = 1.0
            if luces < 1.0:
                r["luz_natural"] += 1
        else:
            self._luz.pop(z["zona"], None)   # al volver la gente se recalcula al momento
            luces = self.e["luces_desocupado_ems"]
            equipos = 1.0   # los enchufes no se regulan (sólo se apagan las luces)
            r["standby"] += 1
        vent = "dcv"
        if z["temp_c"] < self.e["confort_min_c"] + 1.0:
            # protección por baja temperatura (losa al terreno a 18 °C en el modelo E+): ventilador con
            # aire exterior para recuperar temperatura, sin compresor
            en, vent = True, "fija"
            r["proteccion_baja"] += 1
        if em is not None:
            # emergencia: iluminación limitada y terminales de pasillo apagados
            luces = min(luces, float(em.get("luces_nivel", 0.7)))
            if z["tipo"] in (em.get("tipos_sin_hvac") or []):
                en = False
            r["emergencia"] += 1
        return {"hvac_enable": en, "setpoint_c": sp, "ventilacion": vent,
                "luces_nivel": luces, "equipos_nivel": equipos}

    def _decidir(self, t, tel, med):
        self.reglas = {k: 0 for k in ("ocupadas", "vacancia", "setback", "apagadas", "proteccion_alta",
                                      "proteccion_baja", "luz_natural", "standby", "emergencia", "arranque_planta")}
        self.reglas.update({"precool": 0, "fuera_horario": int(not self.horario_laboral(t))})
        cmds = {z["zona"]: self._reglas_zona(t, z) for z in tel if not z["critica"]}
        # toma de carga escalonada: al pasar a la planta de respaldo (o al volver a la red) todos los terminales
        # se paran y el arranque escalonado los devuelve por turnos, la zona más caliente primero
        modo = med.get("modo_energia", "red")
        self.reglas["rearranque"] = 0
        if self._modo_prev is not None and modo != self._modo_prev and modo in ("red", "generador"):
            for c in cmds.values():
                if c["hvac_enable"]:
                    c["hvac_enable"] = False
                    self.reglas["rearranque"] += 1
        self._modo_prev = modo
        return cmds


class ReglasDR(Reglas):
    nombre = "reglas_dr"
    usa_dr = True


class MPC(ReglasDR):
    """MPC simplificado por zona: modulación constante en el horizonte (move blocking)."""
    nombre = "mpc"

    def _decidir(self, t, tel, med):
        cmds = super()._decidir(t, tel, med)
        H = self.e["mpc_horizonte_pasos"]
        dt = self.cfg["edificio"]["paso_min"] / 60.0
        niveles = self.e["mpc_niveles"]
        pr = precio(self.cfg, t)
        e_cfg = self.cfg["edificio"]
        p_otros_base = med["p_total_kw"] - med["p_hvac_kw"]
        t_ext = med["t_ext_c"]
        for z in tel:
            if z["critica"] or z["zona"] not in cmds:
                continue
            c = cmds[z["zona"]]
            if not c["hvac_enable"]:
                continue
            p = self.zmap[z["zona"]]
            ocup = self.ocupado_efectivo(t, z) or self.precool(t)
            sup = c["setpoint_c"] + (0.5 if ocup else 1.0)
            inf = c["setpoint_c"] - 1.5
            g_vent = z["ocupantes"] * e_cfg["ventilacion_m3s_persona"] * RHO_CP
            irr = {o: med.get(f"irr_{o}", med["irr_wm2"] * 0.4) for o in ("N", "E", "S", "W")}
            irr["H"] = med["irr_wm2"]
            q_sol = p.shgc * sum(a * irr[o] for o, a in p.ventanas.items()) / 1000.0
            q_sol += sum(k * irr[o] for o, k in p.sol_opaco.items())
            q_int = z["ocupantes"] * Q_PERSONA_KW + z["p_luces_kw"] + z["p_equipos_kw"] + q_sol + p.fan_kw
            t_suelo = e_cfg["t_suelo_c"]
            dt_cielo = e_cfg.get("delta_t_cielo_c", 0.0)
            cop = p.cop * (1 - 0.012 * (t_ext - 30.0))
            p_otros_hvac = med["p_hvac_kw"] - z["p_hvac_kw"]
            mejor, j_min = 0.0, np.inf
            for m in niveles:
                T, J = z["temp_c"], 0.0
                p_elec = m * p.hvac_kw / max(cop, 1.0) + p.fan_kw
                for _ in range(H):
                    T += dt * (p.ua * (t_ext - dt_cielo - T) + (p.g_inf + g_vent) * (t_ext - T)
                               + p.ua_suelo * (t_suelo - T) + q_int - m * p.hvac_kw) / p.c
                    viol = max(0.0, T - sup) + max(0.0, inf - T)
                    exceso = max(0.0, p_otros_base + p_otros_hvac + p_elec - self.limite_kw)
                    J += pr * p_elec * dt + self.e["mpc_peso_confort"] * viol * dt + self.e["mpc_peso_pico"] * exceso
                if J < j_min - 1e-9:
                    mejor, j_min = m, J
            c["hvac_mod"] = mejor
        return cmds


CONTROLADORES = {c.nombre: c for c in (Baseline, Reglas, ReglasDR, MPC)}


def crear(nombre: str, cfg: dict) -> Controlador:
    return CONTROLADORES[nombre](cfg)
