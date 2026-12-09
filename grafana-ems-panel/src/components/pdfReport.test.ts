import { FieldType, toDataFrame } from '@grafana/data';
import { jsPDF } from 'jspdf';
import { con, derivados, estadoRed, fechaSim, nombreArchivo, resumenDe, valorDe } from './pdfReport';
import { armar } from './pdfDocumento';

const frame = (refId: string, v: Array<number | null>) =>
  toDataFrame({ refId, fields: [{ name: '_value', type: FieldType.number, values: v }] });

describe('reporte PDF de Tiempo real', () => {
  it('lee el último valor numérico de cada consulta', () => {
    const s = [frame('COMPRA', [10, 139.95]), frame('CREDITO', [0]), frame('RED', [1, null])];
    expect(valorDe(s, 'COMPRA')).toBe(139.95);
    expect(valorDe(s, 'RED')).toBe(1);
    expect(valorDe(s, 'SOLAR')).toBeUndefined();
  });

  it('calcula costo neto, tarifa, energía de respaldo y estado de la red', () => {
    const r = resumenDe([
      frame('ENERGIA', [767]),
      frame('RED_KWH', [702.8]),
      frame('TARIFA', [0.15672]),
      frame('SOLAR_KWH', [312.25]),
      frame('COMPRA', [139.95]),
      frame('CREDITO', [2.5]),
      frame('RED', [2]),
    ]);
    const d = derivados(r);
    expect(d.netoUsd).toBeCloseTo(137.45);
    expect(r.tarifa).toBe(0.15672);
    // corte de red: la planta cubrió 64,2 kWh que no se compraron (por eso no se divide la compra entre 767 kWh)
    expect(d.respaldoKwh).toBeCloseTo(64.2);
    expect(derivados({ energiaKwh: 889, redKwh: 888.6 }).respaldoKwh).toBeUndefined();
    expect(con(r.solarKwh, 1, 'kWh')).toBe('312.3 kWh');
    expect(estadoRed(r.red)).toBe('Planta de respaldo');
  });

  it('marca «Sin datos» si falta una consulta', () => {
    expect(derivados({})).toEqual({ netoUsd: undefined, respaldoKwh: undefined });
    expect(con(undefined, 0, 'kWh')).toBe('Sin datos');
    expect(estadoRed(undefined)).toBe('Sin datos');
  });

  it('usa el día y la hora simulados en Panamá', () => {
    const t = Date.UTC(2026, 11, 8, 19, 35); // 14:35 en Panamá
    expect(fechaSim(t)).toEqual({ dia: 'martes 08/12/2026', hora: '14:35', iso: '2026-12-08' });
    expect(nombreArchivo(t)).toBe('reporte-tiempo-real-2026-12-08-1435.pdf');
  });

  it('arma un documento de 2 páginas con las cifras, aunque falten gráficas', () => {
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: false });
    armar(doc, {
      tSim: Date.UTC(2026, 11, 8, 19, 35),
      resumen: {
        energiaKwh: 767,
        redKwh: 702.8,
        tarifa: 0.15672,
        solarKwh: 228,
        compraUsd: 110.14,
        creditoUsd: 0,
        consumoKw: 4.7,
        red: 1,
      },
      graficas: new Map(),
      ahora: new Date(2026, 11, 8, 20, 0),
    });
    expect(doc.getNumberOfPages()).toBe(2);
    const txt = doc.output();
    expect(txt).toContain('REPORTE DIARIO DE ENERG');
    expect(txt).toContain('$110.14');
    expect(txt).toContain('0.157 USD/kWh');
    expect(txt).toContain('planta de respaldo o la UPS');
    expect(txt).toContain('Red normal');
    expect(txt).toContain('Sin datos para esta gr');
    expect(txt).toContain('gina 2 de 2');
  });
});
