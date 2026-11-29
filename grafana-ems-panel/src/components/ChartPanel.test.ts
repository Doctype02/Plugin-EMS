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
