/**
 * Tramo de tiempo elegido arrastrando sobre una gráfica (modo «Gráfica») → rango del selector de Grafana.
 *
 * Convención de docs/RANGO_DE_TIEMPO.md: en Tiempo real, si el rango cae dentro de hoy, las gráficas muestran ese
 * tramo horario del día que simula el Edificio 3D. Por eso, al elegir 08:00–12:00 sobre el día simulado, el rango
 * que se fija es 08:00–12:00 de hoy; con cualquier otro rango se fija el tramo tal cual.
 */
const OFF = 5 * 3_600_000; // Panamá = UTC−5
const DAY = 86_400_000;
const MARGEN = 60_000;

export const dayStart = (t: number) => Math.floor((t - OFF) / DAY) * DAY + OFF;

/** ¿El rango del selector está dentro de hoy (las gráficas siguen el día del 3D)? */
export function followsSimDay(from: number, to: number, now: number): boolean {
  const hoy0 = dayStart(now);
  return from > hoy0 - MARGEN && to <= hoy0 + DAY + MARGEN;
}

/** Rango del selector (ms) para el tramo [t0, t1] del eje de la gráfica. */
export function rangeFor(t0: number, t1: number, from: number, to: number, now: number): { from: number; to: number } {
  if (!followsSimDay(from, to, now)) {
    return { from: Math.round(t0), to: Math.round(t1) };
  }
  const hoy0 = dayStart(now);
  const d0 = dayStart(t0);
  const a = Math.max(hoy0, hoy0 + (t0 - d0));
  const b = Math.min(hoy0 + DAY, hoy0 + (t1 - d0));
  // a minuto entero, para que el rango se lea bien en el selector
  return { from: Math.floor(a / MARGEN) * MARGEN, to: Math.ceil(b / MARGEN) * MARGEN };
}

interface Zoom {
  prevFrom: string;
  prevTo: string;
  from: string;
  to: string;
}
const key = (path: string) => `ems-zoom:${path}`;

export function saveZoom(path: string, z: Zoom): void {
  try {
    sessionStorage.setItem(key(path), JSON.stringify(z));
  } catch {
    /* sin almacenamiento: no se ofrece volver */
  }
}

/** El tramo elegido sigue en el selector: devuelve el rango anterior para volver a él. */
export function activeZoom(path: string, from: string, to: string): Zoom | undefined {
  try {
    const z = JSON.parse(sessionStorage.getItem(key(path)) ?? 'null') as Zoom | null;
    return z && z.from === from && z.to === to ? z : undefined;
  } catch {
    return undefined;
  }
}

/** Horas (0–24) del día simulado para el tramo [t0, t1] del eje (Tiempo real: variables h0/h1). */
export function hoursFor(t0: number, t1: number): { h0: number; h1: number } {
  const d0 = dayStart(t0);
  const r = (h: number) => Math.round(Math.min(Math.max(h, 0), 24) * 12) / 12; // a 5 min
  const h0 = r((t0 - d0) / 3_600_000);
  const h1 = r((t1 - d0) / 3_600_000);
  return { h0, h1: h1 > h0 ? h1 : Math.min(24, h0 + 1 / 12) };
}
