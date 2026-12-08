import { deleteDayEvents, eventsOfDay, forgetUnsaved, newEvent, saveDayEvents } from './events';
import { BACKUP } from './model';
import { simulate } from './simulator';

const at = (h: number, m = 0, day = 3) => Date.UTC(2026, 10, day, h + 5, m);
const base = { limitKw: 75, demoIncidents: false };

describe('eventos simulados', () => {
  it('incendio: alarma, evacuación y paro de la climatización', () => {
    const ev = newEvent('incendio', at(10), 45, { zone: 'Z03' });
    const s = simulate(at(10, 20), { ...base, events: [ev] });
    expect(s.alarms!.some((a) => a.code === 'INCENDIO')).toBe(true);
    expect(s.ems!.fireAlarm).toBe(true);
    expect(Object.values(s.zones).every((z) => !z.hvacOn)).toBe(true);
    expect(Object.values(s.zones).reduce((a, z) => a + z.occupants, 0)).toBe(0);
    // la zona del incendio se calienta mucho más que una de otra planta (la misma planta recibe humo y calor)
    expect(s.zones.Z03.temp).toBeGreaterThan(s.zones.Z07.temp + 3);
    expect(s.zones.Z02.temp).toBeGreaterThan(s.zones.Z07.temp);
  });

  it('corte de energía con la planta de respaldo: tablero de emergencia, paneles y reglas de emergencia', () => {
    const ev = newEvent('corte_energia', at(10), 180);
    const o = { ...base, limitKw: 170, pv: true, events: [ev] };
    const a = simulate(at(11), o);
    const m = a.meter!;
    expect(m.gridOk).toBe(false);
    expect(m.powerMode).toBe('generador');
    // el medidor general está en la acometida: sin red, las tres líneas y la corriente quedan en cero aunque la
    // planta alimente el edificio
    expect([m.iL1, m.iL2, m.iL3, m.vL2, m.i, m.s]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(m.pGrid).toBe(0);
    expect(m.pTotal).toBeGreaterThan(10);
    // carga = planta + paneles, y la planta no baja de su carga mínima por los paneles
    expect(m.pGen! + m.pPv!).toBeCloseTo(m.pTotal, 6);
    expect(m.pPv!).toBeGreaterThan(0);
    expect(m.pGen!).toBeGreaterThanOrEqual(BACKUP.loadMin * BACKUP.genKw - 1e-9);
    expect(m.genFuelPct!).toBeLessThan(100);
    // reglas de emergencia: luces ≤ 70 %, consigna ≥ 25 °C, pasillos sin aire, tomacorrientes sin servicio
    expect(a.zones.Z09.lights).toBeLessThanOrEqual(BACKUP.lights);
    expect(a.zones.Z09.setpoint).toBeGreaterThanOrEqual(BACKUP.setpoint);
    expect(a.zones.Z10.hvacEnable).toBe(false);
    expect(a.zones.Z09.pPlugs).toBe(0);
    expect(a.zones.Z06.pPlugs).toBeGreaterThan(1); // servidores con servicio
    expect(a.alarms!.some((x) => x.code === 'EN_PLANTA')).toBe(true);
    // los paneles se reconectan unos minutos después de la transferencia
    expect(simulate(at(10, 2), o).meter!.pPv).toBe(0);
  });

  it('corte de energía sin planta: medidor en cero, UPS y luego UPS agotado', () => {
    const evs = [newEvent('corte_energia', at(10), 90), newEvent('falla_generador', at(10), 90)];
    const a = simulate(at(10, 10), { ...base, events: evs });
    expect(a.meter!.pTotal).toBe(0);
    expect(a.meter!.gridOk).toBe(false);
    expect(a.meter!.powerMode).toBe('ups');
    expect(a.meter!.upsKw).toBeGreaterThan(1);
    // sin red ni planta las tres líneas quedan sin tensión ni corriente
    expect([a.meter!.iL1, a.meter!.iL2, a.meter!.iL3, a.meter!.vL1]).toEqual([0, 0, 0, 0]);
    expect(a.alarms!.find((x) => x.code === 'EN_UPS')?.zone).toBe('EDIF');
    const b = simulate(at(10, 50), { ...base, events: evs });
    expect(b.alarms!.some((x) => x.code === 'UPS_AGOTADO')).toBe(true);
    expect(b.meter!.upsKw).toBeCloseTo(0, 3);
    expect(b.meter!.powerMode).toBe('sin_energia');
  });

  it('falla de VRF-P1: las oficinas de la planta 1 se calientan; el baño (PTAC) no', () => {
    const ev = newEvent('falla_vrf', at(10), 180, { unit: 'VRF-P1' });
    const ok = simulate(at(12), base);
    const s = simulate(at(12), { ...base, events: [ev] });
    expect(s.zones.Z07.temp).toBeGreaterThan(ok.zones.Z07.temp + 1);
    expect(s.zones.Z11.temp).toBeCloseTo(ok.zones.Z11.temp, 0);
    expect(s.zones.Z02.temp).toBeCloseTo(ok.zones.Z02.temp, 0);
    const alarm = s.alarms!.find((x) => x.code === 'FALLA_VRF');
    expect(alarm?.zone).toBe('VRF-P1');
    expect(alarm?.message).toContain('Z07, Z08, Z09, Z10');
  });

  it('falla de un PTAC: sólo su baño queda sin enfriamiento', () => {
    const ev = newEvent('falla_vrf', at(10), 180, { unit: 'PTAC-P2' });
    const s = simulate(at(12), { ...base, events: [ev] });
    expect(s.zones.Z16.events).toContain('falla_vrf');
    expect(s.zones.Z14.events).toBeUndefined();
  });

  it('la ola de calor sube la temperatura exterior', () => {
    const ok = simulate(at(14), base);
    const calor = simulate(at(14), { ...base, events: [newEvent('ola_calor', at(8), 600, { intensity: 6 })] });
    expect(calor.meter!.tExt).toBeGreaterThan(ok.meter!.tExt + 5);
  });
});

describe('fallas del día: guardar y eliminar', () => {
  const H = 3_600_000;
  // 8 dic 2026, 00:00 de Panamá (UTC−5)
  const d8 = Date.UTC(2026, 11, 8, 5);
  const d9 = d8 + 24 * H;
  const a = newEvent('incendio', d8 + 10 * H, 45, { zone: 'Z09' });
  const b = newEvent('corte_energia', d8 + 23.5 * H, 60); // cruza la medianoche
  const c = { ...newEvent('ola_calor', d9 + 9 * H, 60), saved: true };

  it('por defecto las fallas no quedan guardadas', () => {
    expect(a.saved).toBeUndefined();
  });

  it('al cambiar de día se olvidan las no guardadas (salvo la que cruza la medianoche)', () => {
    expect(forgetUnsaved([a, b, c], d9).map((e) => e.id)).toEqual([b.id, c.id]);
    expect(forgetUnsaved([a, b, c], d9 + 24 * H).map((e) => e.id)).toEqual([c.id]);
  });

  it('guardar marca sólo las del día y así sobreviven al cambio de día', () => {
    const saved = saveDayEvents([a, b, c], d8);
    expect(saved.filter((e) => e.saved).map((e) => e.id)).toEqual([a.id, b.id, c.id]);
    expect(forgetUnsaved(saved, d9 + 24 * H).map((e) => e.id)).toEqual([a.id, b.id, c.id]);
    expect(eventsOfDay(saved, d8).map((e) => e.id)).toEqual([a.id, b.id]);
  });

  it('eliminar quita todas las del día, guardadas o no', () => {
    expect(deleteDayEvents(saveDayEvents([a, b, c], d8), d8).map((e) => e.id)).toEqual([c.id]);
  });
});
