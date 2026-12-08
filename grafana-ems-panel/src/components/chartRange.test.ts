import { followsSimDay, rangeFor } from './chartRange';

const H = 3_600_000;
// «hoy» = 5 dic 2026 15:00 en Panamá; el 3D simula el 2 dic
const hoy0 = Date.UTC(2026, 11, 5, 5);
const now = hoy0 + 15 * H;
const sim0 = Date.UTC(2026, 11, 2, 5);

describe('tramo elegido sobre la gráfica', () => {
  it('con «Hoy» lleva las horas del día simulado al día de hoy', () => {
    expect(followsSimDay(hoy0, hoy0 + 24 * H - 1, now)).toBe(true);
    expect(rangeFor(sim0 + 8 * H, sim0 + 12 * H, hoy0, hoy0 + 24 * H - 1, now)).toEqual({
      from: hoy0 + 8 * H,
      to: hoy0 + 12 * H,
    });
  });
  it('con otro rango fija el tramo tal cual', () => {
    const a = Date.UTC(2015, 2, 1, 5);
    expect(followsSimDay(a, a + 7 * 24 * H, now)).toBe(false);
    expect(rangeFor(a + H, a + 5 * H, a, a + 7 * 24 * H, now)).toEqual({ from: a + H, to: a + 5 * H });
  });
});

describe('horas del día simulado', () => {
  it('convierte el tramo del eje en horas 0–24 redondeadas a 5 min', () => {
    const { hoursFor } = jest.requireActual('./chartRange');
    expect(hoursFor(sim0 + 8 * H + 60_000, sim0 + 12 * H - 60_000)).toEqual({ h0: 8, h1: 12 });
    expect(hoursFor(sim0 + 20 * H, sim0 + 30 * H)).toEqual({ h0: 20, h1: 24 });
  });
});
