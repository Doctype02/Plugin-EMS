import { addDays, addMonths, clampIso, monthGrid, parseTyped, weekday, withYearMonth } from './calendar';

describe('calendar', () => {
  it('suma días, meses y años respetando fin de mes y bisiestos', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
    expect(addMonths('2012-02-29', 12)).toBe('2013-02-28');
    expect(withYearMonth('2026-12-31', 2011, 1)).toBe('2011-02-28');
  });

  it('cuadrícula de 6 semanas desde el lunes', () => {
    const g = monthGrid(2026, 11);
    expect(g).toHaveLength(42);
    expect(g[0]).toBe('2026-11-30');
    expect(weekday(g[0])).toBe(0);
    expect(g).toContain('2026-12-31');
  });

  it('interpreta fechas escritas y rechaza las que no existen', () => {
    expect(parseTyped('5/12/2026')).toBe('2026-12-05');
    expect(parseTyped(' 05-12-2026 ')).toBe('2026-12-05');
    expect(parseTyped('2015-7-4')).toBe('2015-07-04');
    expect(parseTyped('31/02/2020')).toBeNull();
    expect(parseTyped('12/2026')).toBeNull();
  });

  it('recorta al rango', () => {
    expect(clampIso('2010-05-01', '2011-01-01', '2027-12-31')).toBe('2011-01-01');
    expect(clampIso('2030-05-01', '2011-01-01', '2027-12-31')).toBe('2027-12-31');
  });
});
