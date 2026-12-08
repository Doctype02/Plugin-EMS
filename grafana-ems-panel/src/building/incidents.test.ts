import { EmsAlarm } from './telemetry';
import { ackFor, buildIncidents, formatDuration, loadAcks, logIncidents, saveAcks } from './incidents';
import { occupancyAlarms, simulate, simulateIncidents } from './simulator';
import { ZONE_BY_ID } from './model';

const M = 60_000;
const al = (code: string, ts: number, level: EmsAlarm['level'] = 'warn', zone = 'Z03'): EmsAlarm => ({
  ts,
  level,
  code,
  zone,
  message: code,
});
const at = (h: number, m = 0, day = 3) => Date.UTC(2026, 10, day, h + 5, m);

describe('histórico de incidencias', () => {
  it('abre al aparecer, cierra en la primera muestra sin la alarma y queda resuelta', () => {
    const inc = buildIncidents([
      { t: 0, alarms: [] },
      { t: 5 * M, alarms: [al('TEMP_ALTA', 5 * M)] },
      { t: 10 * M, alarms: [al('TEMP_ALTA', 10 * M, 'crit')] },
      { t: 15 * M, alarms: [] },
      { t: 20 * M, alarms: [] },
      { t: 21 * M, alarms: [] },
    ]);
    expect(inc).toHaveLength(1);
    expect(inc[0]).toMatchObject({ code: 'TEMP_ALTA', start: 5 * M, end: 15 * M, active: false, level: 'crit' });
  });

  it('una sola muestra sin la alarma no parte la incidencia', () => {
    const inc = buildIncidents([
      { t: 0, alarms: [al('X', 0)] },
      { t: 5 * M, alarms: [] },
      { t: 10 * M, alarms: [al('X', 10 * M)] },
    ]);
    expect(inc).toHaveLength(1);
    expect(inc[0].active).toBe(true);
  });

  it('activa sólo si sigue en la última muestra; usa el inicio real de la alarma', () => {
    const inc = buildIncidents([
      { t: 0, alarms: [] },
      { t: 5 * M, alarms: [al('EV', 3 * M), al('Y', 5 * M)] },
      { t: 7 * M, alarms: [al('EV', 3 * M)] },
    ]);
    const ev = inc.find((i) => i.code === 'EV')!;
    expect(ev).toMatchObject({ start: 3 * M, active: true });
    expect(inc.find((i) => i.code === 'Y')).toMatchObject({ active: false, end: 7 * M });
    expect(inc[0].code).toBe('EV'); // activas primero
  });

  it('el reconocimiento se asocia por alarma y hora y se guarda', () => {
    const [inc] = buildIncidents([{ t: 10 * M, alarms: [al('X', 10 * M)] }]);
    const acks = [{ key: 'Z03:X', start: 10 * M, at: 120 * M, note: 'revisado' }];
    expect(ackFor(inc, acks)?.note).toBe('revisado');
    expect(ackFor({ ...inc, start: 60 * M }, acks)).toBeUndefined();
    const mem: Record<string, string> = {};
    const st = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => (mem[k] = v) };
    saveAcks(acks, st);
    expect(loadAcks(st)).toEqual(acks);
  });

  it('con datos del gemelo arma las incidencias desde el registro', () => {
    const log = [al('X', 0), al('X', 120 * M), al('Y', 30 * M)];
    const inc = logIncidents(log, [al('X', 120 * M)]);
    expect(inc.filter((i) => i.active).map((i) => i.code)).toEqual(['X']);
    expect(inc.find((i) => i.code === 'X' && !i.active)?.end).toBe(120 * M);
  });

  it('formatea la duración', () => {
    expect(formatDuration(45 * M)).toBe('45 min');
    expect(formatDuration(125 * M)).toBe('2 h 05 min');
  });

  it('el día simulado tiene incidencias resueltas y la activa de ahora', () => {
    const o = { limitKw: 75 };
    const t = at(10, 30);
    const inc = simulateIncidents(t, o, simulate(t, o).alarms);
    expect(inc.some((i) => i.code === 'SENSOR_CONGELADO' && i.active)).toBe(true);
    const tarde = simulateIncidents(at(23, 50), o, simulate(at(23, 50), o).alarms);
    expect(tarde.find((i) => i.code === 'SENSOR_CONGELADO')).toMatchObject({ active: false });
  });
});

describe('alertas de ocupación', () => {
  it('un día normal no genera alertas de aforo', () => {
    for (let m = 0; m < 24 * 60; m += 15) {
      const s = simulate(at(0, m), { limitKw: 75 }, true);
      expect(s.alarms.filter((a) => a.code.startsWith('OCUPACION'))).toEqual([]);
    }
  });

  it('una zona fijada sobre el aforo avisa (alerta y luego crítica)', () => {
    const cap = ZONE_BY_ID.Z03.occupants;
    const mk = (people: number) => ({
      limitKw: 75,
      occupancy: { Z03: { people, since: at(9), until: at(12) } },
    });
    const alta = simulate(at(10), mk(Math.ceil(cap * 1.1))).alarms.filter((a) => a.zone === 'Z03');
    expect(alta.map((a) => a.code)).toContain('OCUPACION_ALTA');
    const crit = simulate(at(10), mk(cap * 2)).alarms.filter((a) => a.zone === 'Z03');
    expect(crit.map((a) => a.code)).toContain('OCUPACION_CRITICA');
    expect(crit.map((a) => a.code)).not.toContain('OCUPACION_ALTA');
  });

  it('no repite la alerta si ya está la del evento de sobreocupación', () => {
    const s = simulate(at(10), { limitKw: 75 });
    const zones = { ...s.zones, Z03: { ...s.zones.Z03, occupants: 30 } };
    const prev = [al('SOBREOCUPACION', at(10))];
    const out = occupancyAlarms(
      at(10),
      zones,
      { limitKw: 75, occupancy: { Z03: { people: 30, since: 0, until: at(12) } } },
      prev
    );
    expect(out.filter((a) => a.zone === 'Z03').map((a) => a.code)).toEqual(['OCUPACION_CRITICA']);
  });
});
