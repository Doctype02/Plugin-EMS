"""Integración del modo en vivo: Mosquitto + sustituto de Node-RED + simulador (requiere mosquitto y node)."""
import json
import shutil
import socket
import subprocess
import sys
import threading
import time
import urllib.request

import pandas as pd
import pytest

from ems import config
from ems.config import RAIZ
from ems.live import resolver_inicio

pytestmark = pytest.mark.skipif(not (shutil.which("mosquitto") and shutil.which("node")), reason="requiere mosquitto y node")


def _puerto_libre() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _esperar_puerto(port: int, segundos: float = 20.0):
    """Espera a que un servicio local acepte conexiones (en vez de una pausa fija: con el equipo cargado tarda más)."""
    fin = time.time() + segundos
    while time.time() < fin:
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=0.5):
                return
        except OSError:
            time.sleep(0.2)
    raise AssertionError(f"el puerto {port} no respondió en {segundos:.0f} s")


def test_resolver_inicio():
    tz = "America/Panama"
    assert resolver_inicio(None, tz).endswith("00:00")
    ahora = pd.Timestamp(resolver_inicio("ahora", tz)).tz_localize(tz)
    assert abs((pd.Timestamp.now(tz=tz) - ahora).total_seconds()) < 5 * 60 + 5
    assert ahora.minute % 5 == 0
    assert resolver_inicio("2026-11-03 09:00", tz) == "2026-11-03 09:00"


def test_lazo_en_vivo_guarda_estado_y_alarmas_y_respeta_overrides(monkeypatch):
    mqtt_port, http_port = _puerto_libre(), _puerto_libre()
    broker = subprocess.Popen(["mosquitto", "-p", str(mqtt_port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    stub = subprocess.Popen([sys.executable, str(RAIZ / "tools" / "nodered_stub.py"), "--port", str(mqtt_port),
                             "--http-port", str(http_port), "--duracion", "60"], stderr=subprocess.DEVNULL)
    try:
        _esperar_puerto(mqtt_port)
        _esperar_puerto(http_port)
        from ems import influx, live

        registro = {"zona": [], "medidor": [], "ems": [], "alarma": [], "unidad": []}

        class Grabador(influx.Escritor):
            def __init__(self, *a, **k):
                self.habilitado = True
                self.edificio = "edificio1"

            def zona(self, ts, z, escenario="live"):
                registro["zona"].append((ts, z["zona"], z["hvac_enable"], z.get("sensor_temp_offset_c")))

            def unidad(self, ts, u, escenario="live"):
                registro["unidad"].append((ts, u["unidad"], u["forzado"], u["modo"]))

            def medidor(self, ts, m, escenario="live"):
                registro["medidor"].append(ts)

            def ems(self, ts, est, escenario="live"):
                registro["ems"].append((ts, est))

            def alarma(self, a, escenario="live"):
                registro["alarma"].append(a)

            def pronostico(self, *a, **k):
                pass

            def auditoria(self, a):
                registro.setdefault("auditoria", []).append(a)

            def selecciones(self, ts, sels, escenario="live"):
                registro.setdefault("selecciones", []).append(sels)

            def reloj(self, *a, **k):
                pass

            def flush(self, forzar=False):
                pass

            def cerrar(self):
                pass

        monkeypatch.setattr(live, "Escritor", Grabador)
        cfg = config.cargar()
        p = live.Puente(cfg, control="externo", velocidad=3000, inicio="2026-11-04 12:30", dias=0.25,
                        host="127.0.0.1", port=mqtt_port)
        p.publicar_pronostico = lambda: None
        hilo = threading.Thread(target=p.correr)
        hilo.start()
        time.sleep(3)
        req = urllib.request.Request(f"http://127.0.0.1:{http_port}/ems/control", method="POST",
                                     data=json.dumps({"tipo": "override", "zona": "Z02", "hvac_enable": False,
                                                      "duracion_min": 60}).encode(),
                                     headers={"Content-Type": "application/json"})
        assert json.loads(urllib.request.urlopen(req, timeout=5).read())["ok"] is True
        # controladores: apagar una unidad y forzar un sensor por el mismo endpoint (Node-RED → sim/control)
        for cuerpo in ({"tipo": "unidad", "unidad": "PTAC-P3", "encendido": False, "duracion_min": 60},
                       {"tipo": "sensor", "zona": "Z13", "temp_offset_c": 2.0, "duracion_min": 60}):
            req = urllib.request.Request(f"http://127.0.0.1:{http_port}/ems/control", method="POST",
                                         data=json.dumps(cuerpo).encode(), headers={"Content-Type": "application/json"})
            assert json.loads(urllib.request.urlopen(req, timeout=5).read())["ok"] is True
        hilo.join(timeout=40)
        assert not hilo.is_alive()

        assert len(registro["medidor"]) >= 70  # 6 h a 5 min
        assert registro["ems"], "el estado de Node-RED debe guardarse en InfluxDB"
        assert any(e[1].get("origen") == "nodered" for e in registro["ems"])
        assert any("Z02" in e[1].get("manual", []) for e in registro["ems"]), "el override debe verse en el estado"
        # tras el override, Z02 queda con el HVAC deshabilitado en la telemetría
        z02 = [z for z in registro["zona"] if z[1] == "Z02"]
        assert z02[-1][2] is False
        # el estado de las unidades se guarda en cada paso y refleja el ajuste del operador
        assert len({u[1] for u in registro["unidad"]}) == 11
        assert any(u[1] == "PTAC-P3" and u[2] and u[3] == "apagado" for u in registro["unidad"])
        assert any(z[1] == "Z13" and z[3] == 2.0 for z in registro["zona"])
        # las alarmas de Node-RED (p. ej. DR_ACTIVO al mediodía) también se guardan
        assert all({"ts", "nivel", "codigo", "zona", "mensaje"} <= set(a) for a in registro["alarma"])
    finally:
        stub.terminate()
        broker.terminate()
        stub.wait(timeout=5)
        broker.wait(timeout=5)


def test_evento_se_aplica_sin_esperar_el_paso(monkeypatch):
    """Con velocidad 1 un paso dura 5 min: el evento del panel debe aplicarse (y su alarma guardarse) en segundos."""
    mqtt_port = _puerto_libre()
    broker = subprocess.Popen(["mosquitto", "-p", str(mqtt_port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        _esperar_puerto(mqtt_port)
        import paho.mqtt.client as mqtt

        from ems import influx, live

        alarmas, flushes = [], []

        class Grabador(influx.Escritor):
            def __init__(self, *a, **k):
                self.habilitado = False

            def alarma(self, a, escenario="live"):
                alarmas.append(a)

            def flush(self, forzar=False):
                flushes.append(time.time())

        monkeypatch.setattr(live, "Escritor", Grabador)
        p = live.Puente(config.cargar(), control="interno", velocidad=1, inicio="ahora", dias=0,
                        host="127.0.0.1", port=mqtt_port)
        p.publicar_pronostico = lambda: None
        hilo = threading.Thread(target=p.correr, daemon=True)
        hilo.start()
        eventos = []
        cli = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
        cli.on_message = lambda c, u, m: eventos.append(json.loads(m.payload))
        cli.connect("127.0.0.1", mqtt_port)
        cli.subscribe("ems/edificio1/sim/eventos")
        cli.loop_start()
        time.sleep(3)  # primer paso hecho; el simulador ya espera los 5 min del siguiente
        cli.publish("ems/edificio1/sim/control", json.dumps({"accion": "evento", "evento": "corte_energia",
                                                              "id": "prueba", "duracion_min": 30}))
        fin = time.time() + 5
        while time.time() < fin and not any(e.get("activos") for e in eventos):
            time.sleep(0.1)
        assert any(any(a["id"] == "prueba" for a in e.get("activos", [])) for e in eventos), \
            "el evento debe aplicarse sin esperar al siguiente paso de 5 min"
        assert alarmas, "las alarmas del evento deben guardarse al momento"
        p.activo = False
        hilo.join(timeout=5)
        assert not hilo.is_alive()
        cli.loop_stop()
    finally:
        broker.terminate()
        broker.wait(timeout=5)


def test_modo_continuo_reloj_simulado_desde_el_panel(monkeypatch, tmp_path):
    """Servicio continuo: los datos se fechan con la hora real; el operador mueve el reloj simulado (día, hora,
    velocidad) por el endpoint de control y el gemelo responde enseguida; el reloj se guarda con el estado."""
    mqtt_port, http_port = _puerto_libre(), _puerto_libre()
    broker = subprocess.Popen(["mosquitto", "-p", str(mqtt_port)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    stub = subprocess.Popen([sys.executable, str(RAIZ / "tools" / "nodered_stub.py"), "--port", str(mqtt_port),
                             "--http-port", str(http_port), "--duracion", "40"], stderr=subprocess.DEVNULL)
    try:
        _esperar_puerto(mqtt_port)
        _esperar_puerto(http_port)
        from ems import influx, live

        med = []

        class Grabador(influx.Escritor):
            def __init__(self, *a, **k):
                self.habilitado = True
                self.edificio = "edificio1"

            def medidor(self, ts, m, escenario="live"):
                if escenario == "live":   # el escenario «sim» repite el paso con la hora simulada
                    med.append((ts, m["ts_sim"], m["velocidad"], m["t_ext_c"]))

            def reloj(self, *a, **k): pass

            def zona(self, *a, **k): pass
            def unidad(self, *a, **k): pass
            def ems(self, *a, **k): pass
            def alarma(self, *a, **k): pass
            def pronostico(self, *a, **k): pass
            def auditoria(self, *a, **k): pass
            def selecciones(self, *a, **k): pass
            def flush(self, forzar=False): pass
            def cerrar(self): pass

        monkeypatch.setattr(live, "Escritor", Grabador)
        monkeypatch.setenv("EMS_ESTADO", str(tmp_path / "estado.json"))
        cfg = config.cargar()
        p = live.Puente(cfg, control="externo", velocidad=1, inicio="ahora", dias=0, host="127.0.0.1", port=mqtt_port)
        p.publicar_pronostico = lambda: None
        hilo = threading.Thread(target=p.correr)
        hilo.start()

        def enviar(cuerpo):
            req = urllib.request.Request(f"http://127.0.0.1:{http_port}/ems/control", method="POST",
                                         data=json.dumps(cuerpo).encode(), headers={"Content-Type": "application/json"})
            return json.loads(urllib.request.urlopen(req, timeout=5).read())

        time.sleep(2)
        assert len(med) == 1                      # a velocidad 1 hay un paso cada 5 min: sólo el primero
        t0 = time.time()
        assert enviar({"tipo": "reloj", "fecha": "2026-04-13", "hora": "14:00", "velocidad": 600})["ok"] is True
        while time.time() - t0 < 10 and not any(m[1].startswith("2026-04-13T14:00") for m in med):
            time.sleep(0.2)
        assert any(m[1].startswith("2026-04-13T14:00") for m in med), "el salto se aplica enseguida"
        time.sleep(4)
        p.activo = False
        p._despertar.set()
        hilo.join(timeout=10)
        assert not hilo.is_alive()

        ahora = pd.Timestamp.now(tz=cfg["edificio"]["zona_horaria"])
        # datos fechados con la hora real (≤ 1 escritura por segundo), hora simulada en ts_sim
        assert all(abs((ahora - ts).total_seconds()) < 60 for ts, *_ in med)
        assert len({ts for ts, *_ in med}) == len(med)
        sims = [pd.Timestamp(s) for _, s, *_ in med if s.startswith("2026-04-13")]
        assert len(sims) >= 3 and sims[-1] > sims[0]  # a ×600 el reloj simulado avanza varios pasos
        assert med[-1][2] == 600
        assert max(m[3] for m in med if m[1].startswith("2026-04-13")) > 30   # clima del día de diseño
        guardado = json.loads((tmp_path / "estado.json").read_text())
        assert guardado["t_sim"].startswith("2026-04-13")
    finally:
        stub.terminate()
        broker.terminate()
        stub.wait(timeout=5)
        broker.wait(timeout=5)
