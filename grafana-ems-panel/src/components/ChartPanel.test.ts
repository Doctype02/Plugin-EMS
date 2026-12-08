import { FieldType, toDataFrame } from '@grafana/data';
import { readSeries } from './ChartPanel';

describe('gráficas del EMS', () => {
  it('lee series por nombre con un eje x común y separa las etiquetas de las barras', () => {
    const t0 = Date.UTC(2026, 0, 1, 5);
    const f = toDataFrame({
      fields: [
        { name: '_time', type: FieldType.time, values: [t0 + 3600_000, t0] },
        { name: 'Línea base', type: FieldType.number, values: [12, 10] },
        { name: 'Línea base [etiqueta]', type: FieldType.number, values: [80, 70] },
        { name: 'Con EMS · HVAC', type: FieldType.number, values: [3, null] },
      ],
    });
    const { xs, series, labels, time } = readSeries([f]);
    expect(time).toBe(true);
    expect(xs).toEqual([t0, t0 + 3600_000]);
    expect(series.map((s) => s.name)).toEqual(['Línea base', 'Con EMS · HVAC']);
    expect(labels.get('Línea base')?.points.get(t0)).toBe(70);
    expect(series[1].points.has(t0)).toBe(false);
  });
});

describe('marcas del eje de tiempo', () => {
  it('el paso más fino que cabe en el día y cada mes en un año (hora de Panamá)', () => {
    const d0 = Date.UTC(2026, 10, 26, 5); // 26/11 00:00 en Panamá
    const { timeTicks } = jest.requireActual('./ChartPanel');
    expect(timeTicks(d0, d0 + 86_400_000 - 1)).toHaveLength(8); // 8 marcas: cada 3 h
    expect(timeTicks(d0, d0 + 86_400_000 - 1, 30)).toHaveLength(24); // gráfica ancha: cada hora
    expect(timeTicks(d0 + 8 * 3_600_000, d0 + 12 * 3_600_000, 30)).toHaveLength(25); // 4 h: cada 10 min
    const y = timeTicks(Date.UTC(2026, 0, 1, 5), Date.UTC(2026, 11, 31, 5));
    expect(y).toHaveLength(12); // de enero a diciembre
  });
});

describe('eje y con marcas redondas', () => {
  it('usa pasos de 1, 2, 2,5 o 5 × 10ⁿ', () => {
    const { niceTicks } = jest.requireActual('./ChartPanel');
    expect(niceTicks(138)).toEqual([0, 50, 100, 150]);
    expect(niceTicks(17.4)).toEqual([0, 5, 10, 15, 20]);
    expect(niceTicks(524)).toEqual([0, 200, 400, 600]);
  });
});

describe('máximo de cada mes', () => {
  it('elige el día de mayor valor de cada mes', () => {
    const { monthlyMaxima } = jest.requireActual('./ChartPanel');
    const d = (m: number, day: number) => Date.UTC(2026, m, day, 5);
    const xs = [d(0, 5), d(0, 6), d(1, 2), d(1, 3)];
    const pts = new Map<number, number>([
      [xs[0], 90],
      [xs[1], 110],
      [xs[2], 120],
      [xs[3], 100],
    ]);
    expect(monthlyMaxima(xs, pts)).toEqual([1, 2]);
  });
});

describe('promedio de una serie', () => {
  it('promedia los puntos visibles', () => {
    const { meanOf } = jest.requireActual('./ChartPanel');
    expect(
      meanOf(
        new Map([
          [1, 10],
          [2, 20],
          [3, 30],
        ])
      )
    ).toBe(20);
    expect(meanOf(new Map())).toBeUndefined();
  });
});
