/**
 * Aritmética de fechas de calendario (AAAA-MM-DD) para el selector de fecha de la barra de tiempo.
 * Funciones puras, sin zona horaria: una fecha es sólo año, mes y día.
 */

export const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];
export const MONTH_SHORT = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

const DAY = 86_400_000;

export interface Ymd {
  y: number;
  /** 0 = enero. */
  m: number;
  d: number;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

export function toIso(y: number, m: number, d: number): string {
  return `${pad(y, 4)}-${pad(m + 1)}-${pad(d)}`;
}

export function parseIso(iso: string): Ymd {
  const [y, m, d] = iso.split('-').map(Number);
  return { y, m: m - 1, d };
}

export function daysInMonth(y: number, m: number): number {
  return new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
}

/** Día de la semana, 0 = lunes. */
export function weekday(iso: string): number {
  const { y, m, d } = parseIso(iso);
  return (new Date(Date.UTC(y, m, d)).getUTCDay() + 6) % 7;
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  return new Date(Date.UTC(y, m, d) + n * DAY).toISOString().slice(0, 10);
}

/** Suma meses conservando el día cuando existe (31/01 + 1 mes = 28 o 29/02). */
export function addMonths(iso: string, n: number): string {
  const { y, m, d } = parseIso(iso);
  const total = y * 12 + m + n;
  const ny = Math.floor(total / 12);
  const nm = total - ny * 12;
  return toIso(ny, nm, Math.min(d, daysInMonth(ny, nm)));
}

/** La misma fecha en otro año y mes, con el día recortado al último del mes. */
export function withYearMonth(iso: string, y: number, m: number): string {
  return toIso(y, m, Math.min(parseIso(iso).d, daysInMonth(y, m)));
}

export function clampIso(iso: string, min: string, max: string): string {
  return iso < min ? min : iso > max ? max : iso;
}

/** Las 42 fechas (6 semanas, empezando en lunes) de la cuadrícula de un mes. */
export function monthGrid(y: number, m: number): string[] {
  const first = toIso(y, m, 1);
  const start = addDays(first, -weekday(first));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

/**
 * Interpreta una fecha escrita a mano: «5/12/2026», «05-12-2026», «5.12.2026» (día, mes, año) o «2026-12-05».
 * Devuelve null si no es una fecha real (p. ej. 31/02).
 */
export function parseTyped(text: string): string | null {
  const s = text.trim();
  let y: number, m: number, d: number;
  let r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  if (r) {
    [y, m, d] = [Number(r[1]), Number(r[2]), Number(r[3])];
  } else {
    r = /^(\d{1,2})[\/.\-\s](\d{1,2})[\/.\-\s](\d{4})$/.exec(s);
    if (!r) {
      return null;
    }
    [d, m, y] = [Number(r[1]), Number(r[2]), Number(r[3])];
  }
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m - 1)) {
    return null;
  }
  return toIso(y, m - 1, d);
}

/** «05/12/2026». */
export function formatDmy(iso: string): string {
  const { y, m, d } = parseIso(iso);
  return `${pad(d)}/${pad(m + 1)}/${y}`;
}
