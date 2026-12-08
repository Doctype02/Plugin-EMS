import { dayVars, simLabel } from './SimSyncBar';

describe('sincronización con el día simulado', () => {
  it('variables del día (Panamá) y etiqueta legible', () => {
    const t = Date.UTC(2026, 10, 26, 17, 28, 30); // jueves 26/11 12:28:30 en Panamá
    expect(dayVars(t)).toEqual({ dia0: '2026-11-26T05:00:00.000Z', ahora: '2026-11-26T17:28:31.000Z' });
    expect(simLabel(t, 1, true)).toBe('jueves 26/11/2026 · 12:28 · velocidad real');
    expect(simLabel(t, 60, true)).toMatch(/1 min\/s$/);
    expect(simLabel(t, 60, false)).toMatch(/en pausa$/);
  });
});
