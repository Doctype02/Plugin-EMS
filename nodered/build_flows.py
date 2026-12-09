"""Genera nodered/flows.json a partir de nodered/src/*.js (python nodered/build_flows.py)."""
import json
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SRC = AQUI / "src"
TAB = "ems_tab"
BROKER = "ems_broker"


RAIZ = AQUI.parent


def _desde_config(codigo: str) -> str:
    """Inyecta en el código JS la tabla VRF y los parámetros del EMS de config/edificio.yaml."""
    import re
    import sys

    sys.path.insert(0, str(RAIZ))
    from ems import config as m_config
    from ems.edificio import BANDA_PROPORCIONAL_C, PLR_MIN

    cfg = m_config.cargar()
    hvac = {z.id: [round(z.hvac_kw, 3), round(z.cop, 3), round(z.fan_kw, 3)] for z in m_config.zonas(cfg)}
    codigo = re.sub(r"/\*@HVAC@\*/\{.*?\}/\*@FIN@\*/", "/*@HVAC@*/" + json.dumps(hvac) + "/*@FIN@*/",
                    codigo, flags=re.S)
    e, o = cfg["ems"], cfg["ocupacion"]
    codigo = re.sub(r"/\*@ARRANQUE@\*/.*?/\*@FIN@\*/", "/*@ARRANQUE@*/" + json.dumps(e.get("arranque_por_planta")) + "/*@FIN@*/",
                    codigo, flags=re.S)
    codigo = re.sub(r"/\*@PLANTAS@\*/\{.*?\}/\*@FIN@\*/",
                    "/*@PLANTAS@*/" + json.dumps({z.id: z.planta for z in m_config.zonas(cfg)}) + "/*@FIN@*/", codigo, flags=re.S)
    codigo = re.sub(r"/\*@AFORO@\*/\{.*?\}/\*@FIN@\*/",
                    "/*@AFORO@*/" + json.dumps({z.id: z.ocupantes for z in m_config.zonas(cfg) if z.ocupantes > 0})
                    + "/*@FIN@*/", codigo, flags=re.S)
    valores = {
        "banda": e["banda_histeresis_c"], "sp_ocupado": e["setpoint_ocupado_c"], "sp_desocupado": e["setpoint_desocupado_c"],
        "precool_min": e["precool_min"], "entrada": o["hora_entrada"], "salida": o["hora_salida"],
        "lux_objetivo": e["lux_objetivo"], "luces_desocupado": e["luces_desocupado_ems"],
        "luces_recalculo_min": e.get("luces_recalculo_min", 0), "luces_banda_bajar": e.get("luces_banda_bajar", 0.0),
        "retardo_vacancia_min": e["retardo_vacancia_min"],
        "limite_kw": e["limite_demanda_kw"], "dr_hist_kw": e["dr_histeresis_kw"], "dr_luces": e["dr_luces_nivel"],
        "dr_margen_confort": e["dr_margen_confort_c"],
        "confort_max": e["confort_max_c"], "confort_min": e["confort_min_c"], "alarma_servidor": e["alarma_servidor_c"],
        "aforo_alerta": e.get("aforo_alerta_pct", 100), "aforo_critico": e.get("aforo_critico_pct", 125),
        "plr_min": PLR_MIN, "banda_prop": BANDA_PROPORCIONAL_C,
        "t_prot_max": e["t_proteccion_max_c"], "t_prot_retorno": e["t_proteccion_retorno_c"],
        "rampa_sp_c_h": e["rampa_setpoint_c_h"], "arranques_max": e["arranques_max_paso"],
        "paso_min": cfg["edificio"]["paso_min"],
        "gen_kw": cfg["respaldo"]["generador"]["potencia_kw"], "gen_carga_max": cfg["respaldo"]["generador"]["carga_max"],
        "sp_emergencia": cfg["respaldo"]["emergencia"]["setpoint_c"],
        "sp_emergencia_min": cfg["respaldo"]["emergencia"]["setpoint_min_c"],
        "luces_emergencia": cfg["respaldo"]["emergencia"]["luces_nivel"],
        "luces_min_servidores": max([float(z.get("min_luces", 0.0)) for z in cfg["zonas"] if z.get("tipo") == "servidores"]
                                    or [0.25]),
        "precool_margen": e["precool_margen_c"], "precool_min_grado": e["precool_min_por_grado"],
        "precool_max_min": e["precool_max_min"], "limite_precool_kw": e["limite_precool_kw"],
    }
    bloque = codigo[codigo.index("const P = Object.assign({"): codigo.index("}, flow.get(\"parametros\")")]
    nuevo = bloque
    for k, v in valores.items():
        nuevo = re.sub(rf"\b{k}: [0-9.]+", f"{k}: {v}", nuevo)
    return codigo.replace(bloque, nuevo)


def _listas(codigo: str) -> str:
    """Inyecta las listas de zonas, críticas, zonas sin aforo, unidades (y las que atienden zonas críticas)
    de config/edificio.yaml."""
    import re
    import sys

    sys.path.insert(0, str(RAIZ))
    from ems import config as m_config

    cfg = m_config.cargar()
    zs = cfg["zonas"]
    lim = cfg["ems"]["limite_demanda_kw"]
    listas = {
        "ZONAS": [z["id"] for z in zs],
        "CRITICAS": [z["id"] for z in zs if z.get("critica")],
        "SIN_PERSONAS": [z["id"] for z in zs if z.get("critica") or not z.get("ocupantes")],
        "UNIDADES": [s["id"] for s in cfg.get("sistemas_vrf", [])],
        "UNIDADES_CRITICAS": [s["id"] for s in cfg.get("sistemas_vrf", [])
                              if any(z["id"] in s["zonas"] and z.get("critica") for z in zs)],
        "LIMITE_KW": [round(lim * 0.25), round(lim * 3.3)],
        "FECHAS_SIM": [str(cfg["edificio"].get("fecha_sim_min", "2011-01-01")),
                       str(cfg["edificio"].get("fecha_sim_max", "2027-12-31"))],
    }
    for k, v in listas.items():
        codigo = re.sub(rf"/\*@{k}@\*/.*?/\*@FIN@\*/", f"/*@{k}@*/{json.dumps(v)}/*@FIN@*/", codigo, flags=re.S)
    return codigo


def fn(id_, nombre, archivo, x, y, wires, outputs=1):
    codigo = _listas((SRC / archivo).read_text(encoding="utf-8"))
    if archivo == "ems_reglas.js":
        codigo = _desde_config(codigo)
    return {"id": id_, "type": "function", "z": TAB, "name": nombre, "func": codigo,
            "outputs": outputs, "timeout": 0, "noerr": 0, "initialize": "", "finalize": "", "libs": [],
            "x": x, "y": y, "wires": wires}


def mqtt_in(id_, nombre, topic, x, y, wires):
    return {"id": id_, "type": "mqtt in", "z": TAB, "name": nombre, "topic": topic, "qos": "0", "datatype": "json",
            "broker": BROKER, "nl": False, "rap": True, "rh": 0, "inputs": 0, "x": x, "y": y, "wires": wires}


def mqtt_out(id_, nombre, x, y, retain="false"):
    return {"id": id_, "type": "mqtt out", "z": TAB, "name": nombre, "topic": "", "qos": "0", "retain": retain,
            "respTopic": "", "contentType": "", "userProps": "", "correl": "", "expiry": "", "broker": BROKER,
            "x": x, "y": y, "wires": []}


def _limite() -> float:
    import sys

    sys.path.insert(0, str(RAIZ))
    from ems import config as m_config

    return m_config.cargar()["ems"]["limite_demanda_kw"]


LIM = _limite()
LIM_BAJO = round(LIM * 0.9)

flows = [
    {"id": TAB, "type": "tab", "label": "EMS Edificio (Proyecto 2)", "disabled": False,
     "info": "Reglas EMS: ocupación + histéresis + luz natural + limitador de demanda.\n"
             "Fuente: nodered/src/*.js — regenerar con `python nodered/build_flows.py`.\n"
             "Contrato de tópicos: docs/CONTRATO.md"},
    {"id": BROKER, "type": "mqtt-broker", "name": "Mosquitto", "broker": "${MQTT_HOST}", "port": "${MQTT_PORT}",
     "clientid": "nodered-ems", "autoConnect": True, "usetls": False, "protocolVersion": "4", "keepalive": "30",
     "cleansession": True, "autoUnsubscribe": True, "birthTopic": "ems/edificio1/nodered/estado", "birthQos": "0",
     "birthRetain": "true", "birthPayload": "{\"en_linea\":true}", "birthMsg": {},
     "closeTopic": "", "closeQos": "0", "closePayload": "", "closeMsg": {},
     "willTopic": "ems/edificio1/nodered/estado", "willQos": "0", "willRetain": "true",
     "willPayload": "{\"en_linea\":false}", "willMsg": {}, "userProps": "", "sessionExpiry": ""},
    {"id": "c_info", "type": "comment", "z": TAB, "name": "Telemetría de zonas → contexto", "info": "", "x": 170, "y": 40, "wires": []},
    mqtt_in("in_zona", "telemetría zonas", "ems/+/zona/+/telemetria", 150, 80, [["fn_zona"]]),
    fn("fn_zona", "Guardar telemetría de zona", "estado_zona.js", 410, 80, []),
    {"id": "c_ems", "type": "comment", "z": TAB, "name": "Cada lectura del medidor = 1 paso EMS", "info": "", "x": 190, "y": 160, "wires": []},
    mqtt_in("in_med", "medidor general", "ems/+/medidor/general", 150, 200, [["fn_ems"]]),
    fn("fn_ems", "EMS: reglas + respuesta a la demanda", "ems_reglas.js", 440, 200,
       [["out_cmd"], ["out_estado", "dbg_estado"], ["out_alarma", "dbg_alarma"]], outputs=3),
    mqtt_out("out_cmd", "comandos zonas", 760, 160),
    mqtt_out("out_estado", "estado EMS", 750, 200),
    mqtt_out("out_alarma", "alarmas", 740, 260),
    {"id": "dbg_estado", "type": "debug", "z": TAB, "name": "estado", "active": False, "tosidebar": True,
     "console": False, "tostatus": True, "complete": "payload.dr_etapa", "targetType": "msg", "statusVal": "payload.dr_etapa",
     "statusType": "auto", "x": 740, "y": 300, "wires": []},
    {"id": "dbg_alarma", "type": "debug", "z": TAB, "name": "alarmas", "active": True, "tosidebar": True,
     "console": False, "tostatus": False, "complete": "payload", "targetType": "msg", "x": 740, "y": 340, "wires": []},
    {"id": "c_par", "type": "comment", "z": TAB, "name": "Parámetros en vivo (demo / sensibilidad)", "info": "", "x": 200, "y": 400, "wires": []},
    mqtt_in("in_par", "parámetros", "ems/+/ems/parametros", 140, 440, [["fn_par"]]),
    {"id": "inj_lim135", "type": "inject", "z": TAB, "name": f"límite {LIM_BAJO} kW", "props": [{"p": "payload"}],
     "repeat": "", "crontab": "", "once": False, "onceDelay": 0.1, "topic": "", "payload": json.dumps({"limite_kw": LIM_BAJO}),
     "payloadType": "json", "x": 140, "y": 480, "wires": [["fn_par"]]},
    {"id": "inj_lim145", "type": "inject", "z": TAB, "name": f"límite {LIM} kW (defecto)", "props": [{"p": "payload"}],
     "repeat": "", "crontab": "", "once": True, "onceDelay": 0.5, "topic": "", "payload": json.dumps({"limite_kw": LIM}),
     "payloadType": "json", "x": 170, "y": 520, "wires": [["fn_par"]]},
    {"id": "inj_sp25", "type": "inject", "z": TAB, "name": "setpoint ocupado 25 °C", "props": [{"p": "payload"}],
     "repeat": "", "crontab": "", "once": False, "onceDelay": 0.1, "topic": "", "payload": "{\"sp_ocupado\":25}",
     "payloadType": "json", "x": 170, "y": 560, "wires": [["fn_par"]]},
    fn("fn_par", "Cambiar parámetros EMS", "parametros.js", 450, 480, [["dbg_par"]]),
    {"id": "c_ctl", "type": "comment", "z": TAB, "name": "Control desde el panel de Grafana (POST /ems/control)",
     "info": "Cuerpo JSON: {tipo: override|liberar|parametros|evento|ocupacion|unidad|sensor, ...}. Ver docs/CONTRATO.md", "x": 230, "y": 620, "wires": []},
    {"id": "http_ctl", "type": "http in", "z": TAB, "name": "POST /ems/control", "url": "/ems/control", "method": "post",
     "upload": False, "swaggerDoc": "", "x": 150, "y": 660, "wires": [["fn_http"]]},
    fn("fn_http", "Comando HTTP del panel", "http_control.js", 400, 660, [["out_override"], ["out_param"], ["http_res"]], outputs=3),
    mqtt_out("out_override", "override", 680, 640),
    mqtt_out("out_param", "parámetros", 690, 680),
    {"id": "http_res", "type": "http response", "z": TAB, "name": "respuesta", "statusCode": "", "headers": {},
     "x": 680, "y": 720, "wires": []},
    {"id": "http_opt", "type": "http in", "z": TAB, "name": "OPTIONS /ems/control", "url": "/ems/control",
     "method": "options", "upload": False, "swaggerDoc": "", "x": 160, "y": 760, "wires": [["fn_cors"]]},
    fn("fn_cors", "CORS preflight", "cors_preflight.js", 400, 760, [["http_res2"]]),
    {"id": "http_res2", "type": "http response", "z": TAB, "name": "204", "statusCode": "", "headers": {},
     "x": 660, "y": 760, "wires": []},
    mqtt_in("in_override", "overrides", "ems/+/ems/override", 140, 820, [["fn_override"]]),
    fn("fn_override", "Guardar override del operador", "override.js", 420, 820, [["dbg_override"]]),
    {"id": "dbg_override", "type": "debug", "z": TAB, "name": "overrides", "active": True, "tosidebar": True,
     "console": False, "tostatus": False, "complete": "payload", "targetType": "msg", "x": 690, "y": 820, "wires": []},
    {"id": "dbg_par", "type": "debug", "z": TAB, "name": "parámetros", "active": True, "tosidebar": True,
     "console": False, "tostatus": False, "complete": "payload", "targetType": "msg", "x": 690, "y": 480, "wires": []},
]

(AQUI / "flows.json").write_text(json.dumps(flows, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"flows.json generado con {len(flows)} nodos")
