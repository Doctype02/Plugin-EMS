import React from 'react';
import { render, screen } from '@testing-library/react';
import { FieldType, toDataFrame } from '@grafana/data';
import { ChartPanel } from './ChartPanel';

describe('barras con la demanda máxima', () => {
  it('la demanda máxima es una línea de referencia, no un grupo de barras más', () => {
    const t0 = Date.UTC(2026, 0, 1, 5);
    const t1 = Date.UTC(2026, 1, 1, 5);
    const f = toDataFrame({
      fields: [
        { name: '_time', type: FieldType.time, values: [t0, t1] },
        { name: 'Línea base', type: FieldType.number, values: [64, 66] },
        { name: 'Con EMS · Red', type: FieldType.number, values: [25, 26] },
        { name: 'Con EMS · Paneles solares', type: FieldType.number, values: [12, 13] },
        { name: 'Demanda máx (EMS)', type: FieldType.number, values: [99, 104] },
      ],
    });
    const { container } = render(
      <ChartPanel frames={[f]} width={600} height={300} options={{ chartKind: 'barras', yUnit: 'kW' }} />
    );
    // 2 meses × (1 barra de línea base + 2 partes apiladas con EMS) y su rayado: ningún rectángulo para la demanda
    const rects = [...container.querySelectorAll('rect')].filter((r) => r.getAttribute('fill') !== 'url(#ems-rayado)');
    expect(rects).toHaveLength(6);
    expect(container.querySelector('path[stroke-dasharray="8 5"]')).not.toBeNull();
    expect(screen.getByText('máx 104 kW')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Demanda máx \(EMS\)/ })).toBeTruthy();
  });
});

describe('barras con la hora simulada', () => {
  const h = (k: number) => Date.UTC(2026, 11, 10, 5 + k);
  const frame = () =>
    toDataFrame({
      fields: [
        { name: '_time', type: FieldType.time, values: [0, 1, 2, 3].map(h) },
        { name: 'Línea base', type: FieldType.number, values: [10, 10, 10, 10] },
        { name: 'Con EMS', type: FieldType.number, values: [8, 8, 8, 8] },
      ],
    });

  it('las horas posteriores a la hora simulada del EMS van como pronóstico; la línea base no', () => {
    // 01:30: la hora 1 está en curso y las horas 2 y 3 aún son pronóstico
    const { container } = render(
      <ChartPanel
        frames={[frame()]}
        width={600}
        height={300}
        options={{ chartKind: 'barras', yUnit: 'USD' }}
        now={h(1) + 30 * 60_000}
      />
    );
    expect(container.querySelectorAll('[data-testid="ems-barra-pronostico"]')).toHaveLength(2);
    expect(screen.getByText('ahora')).toBeTruthy();
    expect(screen.getByTestId('ems-leyenda-pronostico')).toBeTruthy();
  });

  it('sin hora simulada (o con el día ya terminado) no hay pronóstico', () => {
    const { container, rerender } = render(
      <ChartPanel frames={[frame()]} width={600} height={300} options={{ chartKind: 'barras', yUnit: 'USD' }} />
    );
    expect(container.querySelector('[data-testid="ems-barra-pronostico"]')).toBeNull();
    rerender(
      <ChartPanel
        frames={[frame()]}
        width={600}
        height={300}
        options={{ chartKind: 'barras', yUnit: 'USD' }}
        now={h(5)}
      />
    );
    expect(container.querySelector('[data-testid="ems-barra-pronostico"]')).toBeNull();
    expect(screen.queryByText('ahora')).toBeNull();
  });
});
