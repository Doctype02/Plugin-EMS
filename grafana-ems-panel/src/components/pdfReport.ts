/**
 * «Descargar PDF» del dashboard Tiempo real: datos y formatos del reporte (sin dependencias del navegador).
 *
 * El PDF es la foto del día que se está simulando en el Edificio 3D al pulsar el botón. Las cifras salen de las
 * consultas de la franja «Qué se está simulando» (copias de las de los indicadores, así que coinciden con lo que
 * se ve). Las gráficas se dibujan en pdfGraficas.tsx y el documento se arma en pdfDocumento.ts.
 */
import type { DataFrame } from '@grafana/data';

const OFF = 5 * 3_600_000; // Panamá = UTC−5 (sin horario de verano)
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** Gráficas del Resumen de Tiempo real que van al PDF, en orden (id del panel en el dashboard). */
export const GRAFICAS = [9, 211, 210, 212, 213];

/** Título (si el panel no lo trae) y subtítulo de cada gráfica en el PDF. */
export const INFO_GRAFICA: Record<number, { titulo: string; sub: string }> = {
  9: {
    titulo: 'Consumo del día',
    sub: 'Potencia en kW: línea base, pronóstico con EMS, consumo real y paneles solares',
  },
  211: { titulo: 'Consumo por tipo y hora', sub: 'Energía por hora en kWh: climatización, iluminación y equipos' },
  210: { titulo: 'Costo de operación por hora', sub: 'USD por hora: línea base frente a la operación con EMS' },
  212: { titulo: 'CO₂ del día', sub: 'Emisiones acumuladas en kg CO₂ y emisiones evitadas por el EMS' },
  213: { titulo: 'Irradiación solar del día', sub: 'Irradiación sobre los paneles en W/m²' },
};

export interface Resumen {
  /** «Energía hoy» del dashboard: carga menos paneles (incluye lo que cubre la planta durante un corte). */
  energiaKwh?: number;
  /** Energía comprada a la red, medida en el contador de la red. */
  redKwh?: number;
  /** Tarifa aplicada (USD/kWh), ponderada por la energía comprada. */
  tarifa?: number;
  solarKwh?: number;
  compraUsd?: number;
  creditoUsd?: number;
  consumoKw?: number;
  solarKw?: number;
  red?: number;
}

/** Último valor numérico de las tablas de una consulta (refId) de la franja. */
export function valorDe(series: DataFrame[], refId: string): number | undefined {
  let v: number | undefined;
  for (const f of series) {
    if (f.refId !== refId) {
      continue;
    }
    for (const field of f.fields) {
      if (field.type !== 'number') {
        continue;
      }
      const vals = field.values as ArrayLike<number | null | undefined>;
      for (let i = vals.length - 1; i >= 0; i--) {
        const x = vals[i];
        if (typeof x === 'number' && Number.isFinite(x)) {
          v = x;
          break;
        }
      }
    }
  }
  return v;
}

export function resumenDe(series: DataFrame[]): Resumen {
  return {
    energiaKwh: valorDe(series, 'ENERGIA'),
    redKwh: valorDe(series, 'RED_KWH'),
    tarifa: valorDe(series, 'TARIFA'),
    solarKwh: valorDe(series, 'SOLAR_KWH'),
    compraUsd: valorDe(series, 'COMPRA'),
    creditoUsd: valorDe(series, 'CREDITO'),
    consumoKw: valorDe(series, 'CONSUMO'),
    solarKw: valorDe(series, 'SOLAR'),
    red: valorDe(series, 'RED'),
  };
}

export const ESTADO_RED: Record<number, string> = {
  1: 'Red normal',
  2: 'Planta de respaldo',
  3: 'Sólo UPS',
  0: 'Sin energía',
};

/** Número con separador de miles «,» y decimales «.» (como los muestra Grafana en el dashboard). */
export function num(v: number | undefined, dec: number): string {
  if (v === undefined || !Number.isFinite(v)) {
    return 'Sin datos';
  }
  return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export const usd = (v: number | undefined) => (v === undefined ? 'Sin datos' : `$${num(v, 2)}`);

/** Cifra con su unidad, o «Sin datos». */
export const con = (v: number | undefined, dec: number, unidad: string) =>
  v === undefined || !Number.isFinite(v) ? 'Sin datos' : `${num(v, dec)} ${unidad}`;

/**
 * Costo neto (compra − crédito) y energía que no se compró a la red aunque el edificio la consumió: la que cubren la
 * planta de respaldo o la UPS durante un corte (carga − paneles − red). Por eso el costo de la compra se divide entre
 * la energía de la red, no entre «Energía hoy».
 */
export function derivados(r: Resumen): { netoUsd?: number; respaldoKwh?: number } {
  const netoUsd = r.compraUsd !== undefined ? r.compraUsd - (r.creditoUsd ?? 0) : undefined;
  const dif = r.energiaKwh !== undefined && r.redKwh !== undefined ? r.energiaKwh - r.redKwh : undefined;
  return { netoUsd, respaldoKwh: dif !== undefined && dif >= 1 ? dif : undefined };
}

export function estadoRed(v: number | undefined): string {
  return v === undefined ? 'Sin datos' : (ESTADO_RED[Math.round(v)] ?? `Código ${v}`);
}

/** «lunes 08/12/2026» y «14:35» del instante simulado (hora de Panamá). */
export function fechaSim(t: number): { dia: string; hora: string; iso: string } {
  const l = new Date(t - OFF);
  const y = l.getUTCFullYear();
  const m = p2(l.getUTCMonth() + 1);
  const d = p2(l.getUTCDate());
  return {
    dia: `${DIAS[l.getUTCDay()]} ${d}/${m}/${y}`,
    hora: `${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}`,
    iso: `${y}-${m}-${d}`,
  };
}

/** Nombre del archivo: reporte-tiempo-real-2026-12-08-1435.pdf (día y hora simulados). */
export function nombreArchivo(t: number): string {
  const f = fechaSim(t);
  return `reporte-tiempo-real-${f.iso}-${f.hora.replace(':', '')}.pdf`;
}

/** Hora local del navegador para «Generado el …». */
export function generado(d: Date): string {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}
