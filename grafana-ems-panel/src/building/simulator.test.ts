import { ZONES } from './model';
import { newEvent } from './events';
import { clock, incident, instant, simulate, simulateHistory } from './simulator';

// martes 3 nov 2026 (hora de Panamá = UTC-5)
const at = (h: number, m = 0, day = 3) => Date.UTC(2026, 10, day, h + 5, m);
const opts = { limitKw: 75 };

describe('simulador del edificio', () => {
  it('usa la hora de Panamá', () => {
    const c = clock(at(10, 30));
    expect(c.h).toBeCloseTo(10.5);
    expect(c.weekday).toBe(true);
  });

  it('es determinista', () => {
    expect(simulate(at(11), opts)).toEqual(simulate(at(11), opts));
  });

  it('el edificio está ocupado de día y vacío de madrugada', () => {
    const dia = simulate(at(10), opts);
    const noche = simulate(at(3), opts);
    const personas = (s: ReturnType<typeof simulate>) =>
      ZONES.filter((z) => !z.critical).reduce((a, z) => a + s.zones[z.id].occupants, 0);
    expect(personas(dia)).toBeGreaterThan(110); // aforo de diseño del modelo: 172 personas
    expect(personas(noche)).toBe(0);
    expect(dia.meter!.pTotal).toBeGreaterThan(noche.meter!.pTotal * 1.8);
  });

  it('la luz natural se recalcula cada 10 min, con fundido y sin parpadeos', () => {
    // oficina Z07 de 9:00 a 17:00, minuto a minuto
    const niveles: number[] = [];
    for (let m = 9 * 60; m < 17 * 60; m++) {
      niveles.push(simulate(at(0, m), opts).zones.Z07.lights);
    }
    let inversiones = 0;
    let dir = 0;
    for (let i = 1; i < niveles.length; i++) {
      const d = niveles[i] - niveles[i - 1];
      // el fundido reparte cada cambio en 3 min: ningún salto brusco de un minuto al siguiente
      expect(Math.abs(d)).toBeLessThanOrEqual(0.051);
      if (Math.abs(d) > 1e-6) {
        // los cambios empiezan sólo en el recálculo (cada 10 min) y duran como mucho el fundido
        expect((9 * 60 + i) % 10).toBeLessThanOrEqual(3);
        if (dir && Math.sign(d) !== dir) {
          inversiones++;
        }
        dir = Math.sign(d);
      }
    }
    expect(inversiones).toBeLessThanOrEqual(2); // baja por la mañana y sube por la tarde, sin ir y venir
    expect(Math.min(...niveles)).toBeGreaterThanOrEqual(0.1);
  });

  it('las luces de un baño no se apagan hasta el retardo de vacancia (15 min)', () => {
    let apagados = 0;
    let prev = simulate(at(8), opts).zones.Z21.lights;
    let encendidoDesde = 0;
    for (let m = 8 * 60 + 1; m < 17 * 60; m++) {
      const l = simulate(at(0, m), opts).zones.Z21.lights;
      if (prev === 0 && l > 0) {
        encendidoDesde = m;
      }
      if (prev > 0 && l === 0) {
        apagados++;
        expect(m - encendidoDesde).toBeGreaterThanOrEqual(15);
      }
      prev = l;
    }
    expect(apagados).toBeGreaterThan(0);
  });

  it('respeta el límite de demanda salvo zonas que ya están al borde del confort', () => {
    for (let m = 0; m < 24 * 60; m += 20) {
      const s = simulate(at(0, m), opts);
      expect(s.meter!.pTotal).toBeLessThan(opts.limitKw + 25);
    }
  });

  it('las zonas críticas nunca se deslastran', () => {
    for (let h = 0; h < 24; h += 1) {
      const s = simulate(at(h), opts);
      expect(s.zones.Z06.drForced).toBeFalsy();
      expect(s.zones.Z06.hvacEnable).toBe(true);
      expect(s.zones.Z06.setpoint).toBe(22);
      expect(s.zones.Z06.temp).toBeLessThan(27);
    }
  });

  it('balance del medidor: P total = suma de usos + cargas fijas, S² = P² + Q²', () => {
    const m = simulate(at(14), opts).meter!;
    expect(m.pHvac + m.pLights + m.pPlugs + m.pFixed).toBeCloseTo(m.pTotal, 6);
    // el medidor está en la acometida: S con la importación de red (aquí sin paneles, igual a la carga)
    expect(Math.hypot(m.pTotal - (m.pPv ?? 0), m.q)).toBeCloseTo(m.s, 6);
    expect(m.pf).toBeGreaterThan(0.8);
    expect(m.pf).toBeLessThanOrEqual(1);
  });

  it('las tres líneas: la suma de L1, L2 y L3 es la potencia total y la corriente media coincide con la del medidor', () => {
    const m = simulate(at(11), opts).meter!;
    // líneas de la acometida: suman la importación de red (carga − paneles)
    expect(m.pL1! + m.pL2! + m.pL3!).toBeCloseTo(m.pTotal - (m.pPv ?? 0), 3);
    for (const i of [m.iL1!, m.iL2!, m.iL3!]) {
      expect(i).toBeGreaterThan(20);
      expect(i).toBeLessThan(300);
    }
    // cargas monofásicas repartidas: las líneas no van idénticas, pero el desbalance es moderado de día
    expect(new Set([m.iL1!.toFixed(1), m.iL2!.toFixed(1), m.iL3!.toFixed(1)]).size).toBeGreaterThan(1);
    expect(m.unbalancePct!).toBeGreaterThan(0);
    expect(m.unbalancePct!).toBeLessThan(25);
    expect((m.iL1! + m.iL2! + m.iL3!) / 3).toBeCloseTo(m.i, -1);
    expect(m.vL1!).toBeGreaterThan(265);
    expect(m.vL1!).toBeLessThan(277.2);
    // la curva del día y la tendencia traen las tres líneas
    expect(instant(at(11), opts).iLines).toEqual([m.iL1, m.iL2, m.iL3]);
    expect(simulateHistory(at(11), 2 * 3600_000, 5, opts).EDIF.iL2).toHaveLength(5);
  });

  it('cada día laborable tiene un incidente que genera alarma', () => {
    for (const day of [2, 3, 4]) {
      const inc = [...Array(48).keys()].map((i) => incident(at(0, i * 30, day))).find(Boolean);
      expect(inc).toBeDefined();
      const s = simulate(at(Math.floor(inc!.from + 0.9), Math.round(((inc!.from + 0.9) % 1) * 60), day), opts);
      expect(s.alarms.some((a) => a.zone === inc!.zone)).toBe(true);
    }
  });

  it('con sobreocupación el aire sube su consumo y sostiene la consigna, sin saltos', () => {
    let day = 2;
    while (incident(at(14, 30, day))?.kind !== 'sobreocupacion') {
      day++;
    }
    const withCrowd = { ...opts, limitKw: 1000 };
    const without = { ...withCrowd, demoIncidents: false };
    let prevOcc: number | undefined;
    for (let m = 13 * 60 + 50; m <= 15 * 60 + 40; m += 5) {
      const s = simulate(at(0, m, day), withCrowd).zones.Z03;
      const b = simulate(at(0, m, day), without).zones.Z03;
      // la gente entra y sale poco a poco
      if (prevOcc !== undefined) {
        expect(Math.abs(s.occupants - prevOcc)).toBeLessThanOrEqual(3);
      }
      prevOcc = s.occupants;
      // la temperatura nunca se aleja más de unas décimas de la consigna
      expect(Math.abs(s.temp - s.setpoint)).toBeLessThan(0.8);
      if (m >= 14 * 60 + 15 && m < 15 * 60 + 15) {
        expect(s.occupants).toBe(Math.round(ZONES.find((z) => z.id === 'Z03')!.occupants * 1.2));
        // el compresor trabaja más que sin la gente extra para sostener la consigna
        expect(s.pHvac).toBeGreaterThan(b.pHvac + 0.2);
      }
    }
    const s = simulate(at(14, 30, day), withCrowd);
    expect(s.alarms.some((a) => a.zone === 'Z03' && a.code === 'OCUPACION_ALTA')).toBe(true);
    expect(s.alarms.some((a) => a.zone === 'Z03' && a.code === 'TEMP_ALTA')).toBe(false);
  });

  it('el limitador de demanda no recorta el aire de una sala sobreocupada', () => {
    let day = 2;
    while (incident(at(14, 30, day))?.kind !== 'sobreocupacion') {
      day++;
    }
    // límite muy bajo: el EMS recorta todo lo que puede
    const s = simulate(at(14, 45, day), { ...opts, limitKw: 42 });
    expect(Object.values(s.zones).some((z) => z.drForced)).toBe(true);
    expect(s.zones.Z03.drForced).toBeFalsy();
    expect(s.zones.Z03.hvacOn).toBe(true);
  });

  it('línea base del modelo E+: setpoints de horario 24 h, pico ≈ 110–140 kW y sin limitador', () => {
    const o = { ...opts, demoIncidents: false, controller: 'baseline' as const };
    let peak = 0;
    for (let m = 0; m < 24 * 60; m += 15) {
      peak = Math.max(peak, instant(at(0, m), o).pTotal);
    }
    expect(peak).toBeGreaterThan(110);
    expect(peak).toBeLessThan(140);
    const noche = simulate(at(3), o);
    expect(noche.zones.Z07.setpoint).toBe(22); // oficinas: TEMP_Refrigeracion
    expect(noche.zones.Z11.setpoint).toBe(24); // baños: TEMP_HVAC BANO
    expect(noche.zones.Z06.setpoint).toBe(22); // servidores: fijo
    expect(simulate(at(14), o).ems!.drActive).toBe(false);
  });

  it('el EMS con limitador queda por debajo del pico de la línea base', () => {
    let peak = 0;
    for (let m = 6 * 60; m < 20 * 60; m += 15) {
      peak = Math.max(peak, instant(at(0, m), { ...opts, demoIncidents: false }).pTotal);
    }
    expect(peak).toBeLessThan(opts.limitKw + 5);
  });

  it('ocupación de 8 a 18 h y ascensor según su horario', () => {
    const o = { ...opts, demoIncidents: false };
    // la llegada y la salida son graduales (rampa de 60 min ± 25 min por zona y día)
    expect(simulate(at(7), o).zones.Z07.occupants).toBe(0);
    expect(simulate(at(10), o).zones.Z07.occupants).toBeGreaterThan(0);
    expect(simulate(at(19), o).zones.Z07.occupants).toBe(0);
    // Ascensor 14.86 kW × 0.2 (8–18 h) + extractores 0.075 kW
    expect(simulate(at(10), o).meter!.pFixed).toBeCloseTo(14.86 * 0.2 + 0.075, 6);
    expect(simulate(at(3), o).meter!.pFixed).toBe(0);
  });

  it('con paneles el medidor de la acometida mide la importación de red: carga − FV', () => {
    const m = simulate(at(12), { ...opts, pv: true }).meter!;
    expect(m.pPv!).toBeGreaterThan(5);
    expect(m.pL1! + m.pL2! + m.pL3!).toBeCloseTo(m.pTotal - m.pPv!, 3);
    expect(Math.hypot(m.pTotal - m.pPv!, m.q)).toBeCloseTo(m.s, 6);
    expect(m.i).toBeCloseTo((m.s * 1000) / (Math.sqrt(3) * m.vll), 6);
  });

  it('variante con FV: generación, red neta y demanda sobre la importación', () => {
    const o = { ...opts, demoIncidents: false, pv: true };
    const m = simulate(at(12), o).meter!;
    const irr = m.irr;
    expect(m.pPv).toBeCloseTo((irr * 400 * 0.6 * 0.24 * 0.96) / 1000, 6);
    expect(m.pGrid).toBeCloseTo(m.pTotal - m.pPv!, 6);
    expect(m.ePv).toBeGreaterThan(0);
    expect(m.demand15).toBeLessThan(m.pTotal);
    expect(simulate(at(12), opts).meter!.pPv).toBeUndefined();
    expect(simulate(at(2), o).meter!.pPv).toBe(0);
  });

  it('genera tendencias con el número de puntos pedido', () => {
    const h = simulateHistory(at(12), 3600000, 13, opts);
    expect(h.Z02.temp).toHaveLength(13);
    expect(h.EDIF.pTotal).toHaveLength(13);
  });

  describe('comportamiento escalonado y normativa', () => {
    const t0 = at(10);
    const corte = newEvent('corte_energia', t0, 30, { id: 'c' });
    const ev = { ...opts, events: [corte], demoIncidents: false, pv: true };

    it('la planta tarda 1 min en tomar la carga (el UPS cubre ese minuto)', () => {
      expect(simulate(t0 + 30_000, ev).meter!.powerMode).toBe('ups');
      expect(simulate(t0 + 90_000, ev).meter!.powerMode).toBe('generador');
    });

    it('al volver la red la planta sigue 5 min (verificación) y luego retransfiere', () => {
      const fin = t0 + 30 * 60_000;
      const verif = simulate(fin + 2 * 60_000, ev).meter!;
      expect(verif.gridOk).toBe(true);
      expect(verif.powerMode).toBe('generador');
      const red = simulate(fin + 6 * 60_000, ev).meter!;
      expect(red.powerMode).toBe('red');
      expect(red.pPv ?? 0).toBe(0); // el inversor espera 5 min tras la retransferencia
      expect(simulate(fin + 12 * 60_000, ev).meter!.pPv ?? 0).toBeGreaterThan(0);
    });

    it('el cuarto de servidores nunca baja del 25 % de iluminación', () => {
      for (let h = 0; h < 24; h += 3) {
        expect(simulate(at(h), opts).zones.Z06.lights).toBeGreaterThanOrEqual(0.25);
      }
    });

    it('la ola de calor sube de forma gradual', () => {
      const ola = { ...opts, demoIncidents: false, events: [newEvent('ola_calor', t0, 120, { intensity: 4 })] };
      const base = simulate(t0 + 10 * 60_000, opts).meter!.tExt;
      const d10 = simulate(t0 + 10 * 60_000, ola).meter!.tExt - base;
      expect(d10).toBeGreaterThan(0.3);
      expect(d10).toBeLessThan(1);
    });

    it('la transferencia pasa por arranque, planta, verificación, reconexión por plantas y red', () => {
      const fin = t0 + 30 * 60_000;
      const fase = (t: number) => simulate(t, ev).meter!;
      expect(fase(t0 + 20_000).transfer).toBe('arranque_planta');
      expect(fase(t0 + 20_000).genState).toBe('arrancando');
      expect(fase(t0 + 20_000).genStartLeftS).toBe(40);
      expect(fase(t0 + 5 * 60_000).transfer).toBe('planta');
      expect(fase(fin + 2 * 60_000).transfer).toBe('verificando_red');
      expect(fase(fin + 6 * 60_000).transfer).toBe('reconexion_por_plantas');
      expect(fase(fin + 6 * 60_000).genState).toBe('enfriamiento');
      expect(fase(fin + 30 * 60_000).transfer).toBe('red');
      expect(fase(fin + 30 * 60_000).genState).toBe('apagada');
      expect(fase(fin + 30 * 60_000).transferCode).toBe(0);
    });

    it('el diésel gastado no vuelve hasta la medianoche', () => {
      const fin = t0 + 30 * 60_000;
      const durante = simulate(fin, ev).meter!.genFuelL!;
      const despues = simulate(fin + 2 * 60 * 60_000, ev).meter!.genFuelL!;
      expect(durante).toBeLessThan(600);
      expect(despues).toBeLessThan(durante); // la verificación y el enfriamiento también gastan
      expect(simulate(at(1, 0, 4), ev).meter!.genFuelL).toBe(600);
    });

    it('el UPS se muestra en kVA sobre su potencia nominal', () => {
      const sinPlanta = { ...ev, events: [corte, newEvent('falla_generador', t0, 30)] };
      const m = simulate(t0 + 5 * 60_000, sinPlanta).meter!;
      expect(m.upsKva!).toBeCloseTo(m.upsKw! / 0.9);
      expect(m.upsLoadPct!).toBeCloseTo((100 * m.upsKva!) / 3);
    });

    it('la gente forzada por el operador entra y sale poco a poco', () => {
      const z = ZONES.find((x) => x.id === 'Z02')!;
      const occ = { Z02: { people: z.occupants * 2, since: t0, until: t0 + 60 * 60_000, user: 'op' } };
      const o = { ...opts, demoIncidents: false, occupancy: occ };
      const base = simulate(t0, { ...opts, demoIncidents: false }).zones.Z02.occupants;
      const a5 = simulate(t0 + 5 * 60_000, o).zones.Z02.occupants;
      expect(a5).toBeGreaterThan(base);
      expect(a5).toBeLessThan(z.occupants * 2);
      expect(simulate(t0 + 40 * 60_000, o).zones.Z02.occupants).toBe(z.occupants * 2);
      const salida = simulate(t0 + 65 * 60_000, o).zones.Z02.occupants;
      expect(salida).toBeLessThan(z.occupants * 2);
      expect(salida).toBeGreaterThan(base);
    });

    it('el fuego crece con t² hasta 150 kW', () => {
      const f = { ...opts, demoIncidents: false, events: [newEvent('incendio', t0, 30, { zone: 'Z02' })] };
      const t30s = simulate(t0 + 30_000, f).zones.Z02.temp;
      const t5m = simulate(t0 + 5 * 60_000, f).zones.Z02.temp;
      expect(t5m - t30s).toBeGreaterThan(1);
    });
  });
});
