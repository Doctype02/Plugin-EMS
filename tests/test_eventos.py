"""Eventos simulados en el gemelo digital (incendio, corte, fallas, condiciones extremas)."""
import pytest

from ems import config
from ems.edificio import Edificio


@pytest.fixture(scope="module")
def cfg():
    return config.cargar()


CLIMA = {"t_ext_c": 31.0, "hr_pct": 70.0, "irr_wm2": 700.0}


def correr(cfg, evento=None, pasos=8, ocup=None):
    """Mediodía laborable: 1 h de calentamiento y luego `pasos` pasos con el evento (si lo hay)."""
    ed = Edificio(cfg)
    ocup = ocup or {z.id: z.ocupantes for z in ed.zonas}
    for _ in range(12):
        ed.paso(CLIMA, ocup, 12 * 60, 1)
    if evento:
        ev, alarmas, err = ed.iniciar_evento(evento)
        assert err is None
    else:
        alarmas = []
    for _ in range(pasos):
        tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)
    return ed, {z["zona"]: z for z in tel}, med, alarmas


def test_incendio_evacua_y_para_la_climatizacion(cfg):
    _, base, _, _ = correr(cfg)
    ed, tel, med, alarmas = correr(cfg, {"evento": "incendio", "zona": "Z03", "duracion_min": 45})
    assert [a["codigo"] for a in alarmas] == ["INCENDIO"]
    assert all(not z["hvac_on"] and z["p_ventilador_kw"] == 0 for z in tel.values())
    assert sum(z["ocupantes"] for z in tel.values()) == 0
    assert tel["Z03"]["temp_real_c"] > base["Z03"]["temp_real_c"] + 8
    assert med["eventos"] == ["incendio"]


def test_corte_de_energia_planta_de_respaldo(cfg):
    ed, tel, med, alarmas = correr(cfg, {"evento": "corte_energia", "duracion_min": 120}, pasos=2)
    assert {a["codigo"] for a in alarmas} == {"CORTE_ENERGIA", "EN_PLANTA"}
    # la planta alimenta el tablero de emergencia: el edificio consume, pero no de la acometida
    # la acometida queda sin tensión: el medidor general (importación de red) lee 0 y la planta da la carga
    assert med["red_ok"] is False and med["modo_energia"] == "generador" and med["v_ll"] == 0 and med["p_gen_kw"] > 0
    assert med["p_total_kw"] > 0 and med["p_gen_kw"] > 0 and med["p_red_kw"] == 0
    assert med["ups_kw"] > 1.5                      # servidores a través del UPS en línea
    assert tel["Z02"]["p_equipos_kw"] == 0          # tomacorrientes de oficina fuera del respaldo
    assert tel["Z02"]["p_luces_kw"] > 0             # iluminación con servicio


def test_corte_sin_planta_ups_y_medidor(cfg):
    ed, tel, med, alarmas = correr(cfg, {"evento": "falla_generador", "duracion_min": 120}, pasos=1)
    assert alarmas[0]["codigo"] == "FALLA_GENERADOR"
    ed.iniciar_evento({"evento": "corte_energia", "duracion_min": 120})
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    for _ in range(2):
        tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)
    tel = {z["zona"]: z for z in tel}
    assert med["p_total_kw"] == 0 and med["red_ok"] is False and med["v_ll"] == 0 and med["modo_energia"] == "ups"
    assert med["ups_kw"] > 1.5  # servidores en UPS
    assert tel["Z02"]["p_total_kw"] == 0
    # tras agotar la autonomía del UPS los servidores también se apagan
    for _ in range(int(cfg["respaldo"]["ups"]["autonomia_min"] // 5)):
        tel2, med2 = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert med2["ups_kw"] == 0 and med2["ups_min"] == 0 and med2["modo_energia"] == "sin_energia"


def test_falla_vrf_solo_afecta_sus_zonas(cfg):
    _, base, _, _ = correr(cfg, pasos=12)
    _, tel, _, alarmas = correr(cfg, {"evento": "falla_vrf", "unidad": "VRF-P1", "duracion_min": 120}, pasos=12)
    assert alarmas[0]["codigo"] == "FALLA_VRF"
    for zid in ("Z07", "Z08", "Z09", "Z10"):  # 1 h sin enfriamiento: todas sus zonas se calientan
        assert tel[zid]["temp_real_c"] > base[zid]["temp_real_c"] + (0.2 if zid == "Z10" else 0.5)  # Z10: pasillo
        assert tel[zid]["q_frio_kw"] == 0
    assert abs(tel["Z02"]["temp_real_c"] - base["Z02"]["temp_real_c"]) < 0.3


def test_eventos_terminan_solos_y_se_pueden_detener(cfg):
    ed, _, _, _ = correr(cfg, {"evento": "ola_calor", "duracion_min": 20, "intensidad": 5}, pasos=1)
    assert ed.eventos
    for _ in range(4):
        ed.paso(CLIMA, {}, 12 * 60, 1)
    assert not ed.eventos
    ed.iniciar_evento({"evento": "sensor", "zona": "Z04", "duracion_min": 60, "id": "s1"})
    assert "Z04" in ed.falla_sensor
    ed.terminar_evento("s1")
    assert "Z04" not in ed.falla_sensor and not ed.eventos


def test_eventos_invalidos(cfg):
    ed = Edificio(cfg)
    assert ed.iniciar_evento({"evento": "meteorito"})[2]
    assert ed.iniciar_evento({"evento": "incendio", "zona": "Z99"})[2]
    assert ed.iniciar_evento({"evento": "falla_vrf", "unidad": "VRF-Z"})[2]


def test_puerta_abierta_y_pico_de_carga_suben_el_consumo(cfg):
    _, base, mb, _ = correr(cfg)
    _, tel, med, _ = correr(cfg, {"evento": "pico_carga", "zona": "Z02", "duracion_min": 60, "intensidad": 10})
    assert med["p_total_kw"] > mb["p_total_kw"] + 8
    _, tel2, _, _ = correr(cfg, {"evento": "puerta_abierta", "zona": "Z03", "duracion_min": 60, "intensidad": 100})
    assert tel2["Z03"]["q_frio_kw"] > base["Z03"]["q_frio_kw"] or tel2["Z03"]["temp_real_c"] > base["Z03"]["temp_real_c"]


def test_ocupacion_forzada_por_zona_y_edificio(cfg):
    ed = Edificio(cfg)
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    assert ed.fijar_ocupacion({"zona": "Z03", "personas": 35, "duracion_min": 10}) is None
    assert ed.fijar_ocupacion({"zona": "Z06", "personas": 1, "duracion_min": 10})  # sin personas
    assert ed.fijar_ocupacion({"zona": "Z03", "personas": 99, "duracion_min": 10})  # > 2 × aforo
    tel, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    t = {z["zona"]: z for z in tel}
    assert t["Z03"]["ocupantes"] == 35 and t["Z02"]["ocupantes"] == 20
    tel, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)  # vence a los 10 min
    assert {z["zona"]: z for z in tel}["Z03"]["ocupantes"] == 22 and "ocupacion_forzada" not in med
    assert ed.fijar_ocupacion({"zona": "*", "porcentaje": 0, "duracion_min": 60}) is None
    tel, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert sum(z["ocupantes"] for z in tel) == 0
    ed.fijar_ocupacion({"zona": "*", "liberar": True})
    assert not ed.ocupacion_forzada


def test_selecciones_del_operador_se_guardan_y_se_restauran(cfg):
    """Lo que el operador elige en el panel (evento, ajuste de unidad, personas) sigue tras reiniciar el gemelo."""
    import json

    ed = Edificio(cfg)
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    ed.paso(CLIMA, ocup, 12 * 60, 1)
    _, _, err = ed.iniciar_evento({"evento": "ola_calor", "duracion_min": 120, "usuario": "operador"})
    assert err is None
    assert ed.fijar_ocupacion({"zona": "Z02", "personas": 5, "duracion_min": 60, "usuario": "operador"}) is None
    _, err = ed.ajustar_unidad({"unidad": "VRF-P1", "capacidad_pct": 60, "duracion_min": 90, "usuario": "operador"})
    assert err is None
    for _ in range(3):
        ed.paso(CLIMA, ocup, 12 * 60, 1)
    sels = {s["id"]: s for s in ed.selecciones()}
    assert sels["ola_calor-edif"]["usuario"] == "operador" and sels["ola_calor-edif"]["restante_min"] == 105
    assert sels["ocupacion-Z02"]["personas"] == 5 and "unidad-VRF-P1" in sels

    estado = json.loads(json.dumps(ed.exportar_estado()))   # como se guarda en disco
    ed2 = Edificio(cfg)
    ed2.restaurar_estado(estado)
    sels2 = {s["id"]: s for s in ed2.selecciones()}
    assert sels2.keys() == sels.keys()
    assert sels2["ola_calor-edif"]["restante_min"] == 105
    tel, _ = ed2.paso(CLIMA, ocup, 12 * 60, 1)
    assert {z["zona"]: z for z in tel}["Z02"]["ocupantes"] == 5


def test_dia_simulado_se_guarda_y_aparece_en_las_selecciones(cfg):
    import json

    ed = Edificio(cfg)
    ed.desfase_dias = -229
    estado = json.loads(json.dumps(ed.exportar_estado()))
    ed2 = Edificio(cfg)
    ed2.restaurar_estado(estado)
    assert ed2.desfase_dias == -229
    assert any(s["tipo"] == "dia" for s in ed2.selecciones())
