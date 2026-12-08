import { FieldType, toDataFrame } from '@grafana/data';
import { fechaSim, filasResumen, nombreArchivo, pdfTexto, resumenDe, valorDe } from './pdfReport';

const frame = (refId: string, v: Array<number | null>) =>
  toDataFrame({ refId, fields: [{ name: '_value', type: FieldType.number, values: v }] });

describe('reporte PDF de Tiempo real', () => {
  it('lee el último valor numérico de cada consulta', () => {
    const s = [frame('COMPRA', [10, 139.95]), frame('CREDITO', [0]), frame('RED', [1, null])];
    expect(valorDe(s, 'COMPRA')).toBe(139.95);
    expect(valorDe(s, 'RED')).toBe(1);
    expect(valorDe(s, 'SOLAR')).toBeUndefined();
  });

  it('arma el resumen con costo neto y estado de la red', () => {
    const r = resumenDe([
      frame('ENERGIA', [892.4]),
      frame('SOLAR_KWH', [312.25]),
      frame('COMPRA', [139.95]),
      frame('CREDITO', [2.5]),
      frame('CONSUMO', [4.7]),
      frame('SOLAR', [0]),
      frame('RED', [2]),
    ]);
    const f = Object.fromEntries(filasResumen(r));
    expect(f['Energía hoy (consumo pagado: carga menos paneles)']).toBe('892 kWh');
    expect(f['Producción de los paneles solares hoy']).toBe('312.3 kWh');
    expect(f['Compra a la red (lo que se paga hoy)']).toBe('$139.95');
    expect(f['Costo neto del día (compra menos crédito)']).toBe('$137.45');
    expect(f['Red']).toBe('Planta de respaldo');
  });

  it('marca «Sin datos» si falta una consulta', () => {
    const f = Object.fromEntries(filasResumen({}));
    expect(f['Compra a la red (lo que se paga hoy)']).toBe('Sin datos');
    expect(f['Red']).toBe('Sin datos');
  });

  it('usa el día y la hora simulados en Panamá', () => {
    const t = Date.UTC(2026, 11, 8, 19, 35); // 14:35 en Panamá
    expect(fechaSim(t)).toEqual({ dia: 'martes 08/12/2026', hora: '14:35', iso: '2026-12-08' });
    expect(nombreArchivo(t)).toBe('reporte-tiempo-real-2026-12-08-1435.pdf');
    expect(pdfTexto('CO₂ del día')).toBe('CO2 del día');
  });
});
