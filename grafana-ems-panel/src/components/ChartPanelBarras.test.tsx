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
