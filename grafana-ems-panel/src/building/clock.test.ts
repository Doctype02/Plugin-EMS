import {
  SIM_DATE_MAX,
  SIM_DATE_MIN,
  SIM_MAX_MS,
  SIM_MIN_MS,
  atHour,
  atWeekday,
  clampSim,
  formatClock,
  inSimRange,
  initialClock,
  localParts,
  setSpeed,
  setTime,
  simNow,
  tickMs,
  togglePlay,
} from './clock';

const at = (h: number, m = 0, day = 3) => Date.UTC(2026, 10, day, h + 5, m);

describe('reloj de simulación', () => {
  it('refresca la instantánea cada ~5 min simulados, entre 250 ms y 1 s', () => {
    const c = initialClock(0, 1);
    expect(tickMs(c)).toBe(1000);
    expect(tickMs(setSpeed(c, 60, 0))).toBe(1000);
    expect(tickMs(setSpeed(c, 600, 0))).toBe(500);
    expect(tickMs(setSpeed(c, 3600, 0))).toBe(250);
    expect(tickMs(togglePlay(setSpeed(c, 3600, 0), 0))).toBe(1000);
  });

  it('avanza a la velocidad elegida y se pausa', () => {
    // instantes dentro del rango simulable (2011–2027)
    const t0 = at(10);
    let s = initialClock(t0 + 1000, 60);
    expect(simNow(s, t0 + 2000)).toBe(t0 + 1000 + 60_000);
    s = togglePlay(s, t0 + 2000);
    expect(simNow(s, t0 + 9000)).toBe(t0 + 61_000);
    s = setSpeed(s, 3600, t0 + 9000);
    expect(simNow(s, t0 + 10_000)).toBe(t0 + 61_000 + 3_600_000);
  });

  it('elige hora y día de la semana en hora de Panamá', () => {
    const t = at(10, 30); // martes
    expect(localParts(t).dow).toBe(1);
    expect(localParts(atHour(t, 15.5)).hour).toBeCloseTo(15.5);
    const sab = atWeekday(t, 5);
    expect(localParts(sab).dow).toBe(5);
    expect(localParts(sab).hour).toBeCloseTo(10.5);
    expect(formatClock(t)).toEqual({ time: '10:30', day: 'martes', date: '3/11' });
  });
});

describe('rango de fechas simulables', () => {
  it('va del 01/01/2011 al 31/12/2027', () => {
    expect(SIM_DATE_MIN).toBe('2011-01-01');
    expect(SIM_DATE_MAX).toBe('2027-12-31');
    expect(inSimRange('2011-01-01')).toBe(true);
    expect(inSimRange('2027-12-31')).toBe(true);
    expect(inSimRange('2010-12-31')).toBe(false);
    expect(inSimRange('2028-01-01')).toBe(false);
  });

  it('el reloj no pasa del final de 2027 ni baja de 2011', () => {
    const fin = Date.UTC(2027, 11, 31, 23 + 5, 0);
    const s = setTime(initialClock(0, 3600), fin, 0);
    expect(simNow(s, 3_600_000)).toBe(SIM_MAX_MS);
    expect(clampSim(Date.UTC(2005, 0, 1))).toBe(SIM_MIN_MS);
  });
});
