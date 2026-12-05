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
    tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)  # vence a los 10 min: la gente sale poco a poco, no de golpe
    n_sale = {z["zona"]: z for z in tel}["Z03"]["ocupantes"]
    assert 22 < n_sale < 35 and "ocupacion_forzada" not in med
    tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert {z["zona"]: z for z in tel}["Z03"]["ocupantes"] == 22
    assert ed.fijar_ocupacion({"zona": "*", "porcentaje": 0, "duracion_min": 60}) is None
    tel, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert 0 < sum(z["ocupantes"] for z in tel) < sum(ocup.values())   # el edificio se vacía en ~15 min
    for _ in range(3):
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


# ------------------------------------------------------------- comportamiento escalonado (nada cambia de golpe)
def test_planta_tarda_un_minuto_y_toma_la_carga_por_bloques(cfg):
    """La planta tarda `arranque_s` (≈ 1 min) en aceptar carga: el primer paso del corte tiene menos energía."""
    ed, tel, med, _ = correr(cfg, {"evento": "corte_energia", "duracion_min": 120}, pasos=1)
    assert cfg["respaldo"]["generador"]["arranque_s"] == 60
    assert med["gen_estado"] == "arrancando" and med["transferencia"] == "arranque_planta"
    assert med["gen_arranque_restante_s"] == 60
    # iluminación: 1 de cada 5 min sin servicio (sólo el UPS) → 80 % de la energía del paso
    luz_nc = {z: t["p_luces_kw"] for z, t in tel.items() if not t["critica"]}
    tel2, med2 = ed.paso(CLIMA, {z.id: z.ocupantes for z in ed.zonas}, 12 * 60, 1)
    assert med2["gen_estado"] == "en_carga" and med2["transferencia"] == "planta"
    t2 = {z["zona"]: z for z in tel2}
    z = "Z02"
    assert luz_nc[z] < t2[z]["p_luces_kw"]


def test_vuelta_a_la_red_es_secuencial(cfg):
    """Al volver la red: verificación 5 min (NFPA 110), retransferencia, tomacorrientes planta por planta,
    enfriamiento de la planta 5 min y el diésel no se repone al instante."""
    ed, tel, med, _ = correr(cfg, {"evento": "corte_energia", "duracion_min": 30, "id": "c"}, pasos=6)
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    assert not ed.eventos and ed.retorno is not None
    fases, eq, est = [], [], []
    for _ in range(5):
        tel, med = ed.paso(CLIMA, ocup, 12 * 60, 1)
        fases.append(med["transferencia"])
        est.append(med["gen_estado"])
        eq.append(sum(z["p_equipos_kw"] for z in tel if not z["critica"]))
    assert fases[0] == "verificando_red" and fases[1] == "reconexion_por_plantas" and fases[-1] == "red"
    assert est[0] == "en_carga" and est[1] == "enfriamiento" and est[-1] == "apagada"
    assert eq[0] == 0 and 0 < eq[1] < eq[2] <= eq[3] + 1e-6           # los tomacorrientes vuelven por plantas
    assert ed.combustible_l < cfg["respaldo"]["generador"]["tanque_l"]
    ed.paso(CLIMA, ocup, 0, 2)                                          # medianoche: llega el camión
    assert ed.combustible_l == cfg["respaldo"]["generador"]["tanque_l"]


def test_fv_espera_5_min_tras_la_retransferencia(cfg):
    ed, _, _, _ = correr(cfg, {"evento": "corte_energia", "duracion_min": 30}, pasos=6)
    if not ed.fv:
        pytest.skip("variante sin FV")
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    _, m0 = ed.paso(CLIMA, ocup, 12 * 60, 1)       # verificando (la FV sigue con la planta)
    _, m1 = ed.paso(CLIMA, ocup, 12 * 60, 1)       # retransferencia: el inversor se desconecta
    _, m2 = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert m1["p_fv_kw"] == 0 and m2["p_fv_kw"] > 0


def test_cuarto_de_servidores_nunca_a_oscuras(cfg):
    ed = Edificio(cfg)
    ed.aplicar({"Z06": {"luces_nivel": 0.0}})
    assert ed.estado["Z06"].luces_nivel == pytest.approx(0.25)
    ocup = {z.id: 0 for z in ed.zonas}
    for _ in range(12):
        tel, _ = ed.paso(CLIMA, ocup, 23 * 60, 6)
    srv = {z["zona"]: z for z in tel}["Z06"]
    assert srv["luces_nivel"] >= 0.25 and srv["p_luces_kw"] > 0
    # también en un corte sin planta, mientras haya UPS
    ed.iniciar_evento({"evento": "falla_generador", "duracion_min": 60})
    ed.iniciar_evento({"evento": "corte_energia", "duracion_min": 60})
    tel, med = ed.paso(CLIMA, ocup, 23 * 60, 6)
    srv = {z["zona"]: z for z in tel}["Z06"]
    assert med["modo_energia"] == "ups" and srv["p_luces_kw"] >= 0.25 * 0.06 - 1e-6


def test_luces_y_compresores_cambian_en_rampa(cfg):
    ed, tel, _, _ = correr(cfg, pasos=4)
    ocup = {z.id: z.ocupantes for z in ed.zonas}
    ed.aplicar({"Z02": {"luces_nivel": 0.0, "hvac_enable": False}})
    q0 = tel["Z02"]["q_frio_kw"]
    t1, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    z1 = {z["zona"]: z for z in t1}["Z02"]
    assert 0.4 < z1["luces_nivel"] < 0.6                      # 10 %/min: la mitad en 5 min
    assert q0 > 0 and z1["q_frio_kw"] > 0                    # el inverter desacelera, no se para en seco
    t2, _ = ed.paso(CLIMA, ocup, 12 * 60, 1)
    assert {z["zona"]: z for z in t2}["Z02"]["luces_nivel"] == 0


def test_ola_de_calor_sube_y_baja_gradualmente(cfg):
    ed = Edificio(cfg)
    ed.iniciar_evento({"evento": "ola_calor", "duracion_min": 120, "intensidad": 4})
    _, m1 = ed.paso(CLIMA, {}, 12 * 60, 1)
    assert CLIMA["t_ext_c"] < m1["t_ext_c"] < CLIMA["t_ext_c"] + 0.5
    for _ in range(23):
        _, m = ed.paso(CLIMA, {}, 12 * 60, 1)
    assert m["t_ext_c"] == pytest.approx(CLIMA["t_ext_c"] + 4)
    _, m = ed.paso(CLIMA, {}, 12 * 60, 1)                     # terminó: el aire exterior se enfría poco a poco
    assert CLIMA["t_ext_c"] + 3 < m["t_ext_c"] < CLIMA["t_ext_c"] + 4
    for _ in range(12):
        _, m = ed.paso(CLIMA, {}, 12 * 60, 1)
    assert m["t_ext_c"] == pytest.approx(CLIMA["t_ext_c"])


def test_incendio_crece_y_ascensor_sale_de_servicio(cfg):
    from ems import eventos as m_ev
    assert m_ev.calor_incendio_kw(0, 5) < m_ev.CALOR_INCENDIO_KW
    _, _, base, _ = correr(cfg, pasos=1)
    _, _, med, _ = correr(cfg, {"evento": "incendio", "zona": "Z03", "duracion_min": 45}, pasos=2)
    assert med["p_fija_kw"] < 0.2 * base["p_fija_kw"]        # retorno de emergencia de los ascensores


def test_generador_en_kva(cfg):
    """La planta se especifica en kVA a fp 0.8: 150 kVA de placa (120 kW) y 137.5 kVA continuos (110 kW)."""
    g = cfg["respaldo"]["generador"]
    assert g["potencia_kva"] == 150 and g["potencia_placa_kw"] == 120 and g["potencia_kw"] == 110
    _, _, med, _ = correr(cfg, {"evento": "corte_energia", "duracion_min": 120}, pasos=3)
    assert med["s_gen_kva"] >= med["p_gen_kw"] > 0
    assert 0 < med["gen_fp"] <= 1
    assert med["gen_carga_kva_pct"] == pytest.approx(100 * med["s_gen_kva"] / g["potencia_continua_kva"], abs=0.1)
