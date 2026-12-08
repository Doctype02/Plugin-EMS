/**
 * Sincronización de la simulación de demostración con el servidor (servicio `ems-demo`, server/demo-engine.ts).
 * El panel calcula la demostración en el navegador (respuesta inmediata) y guarda su estado en el servidor, que
 * corre el mismo simulador y escribe los datos en InfluxDB: lo que se ve en el 3D es lo que muestran «Tiempo
 * real» y los demás dashboards, y lo elegido sigue al recargar o desde otro navegador.
 */
import { ClockState } from './clock';
import { SimOptions } from './simulator';
import { resolveControlUrl } from './control';

export interface DemoState {
  clock: ClockState;
  opts: SimOptions;
  updatedAt: number;
  user?: string;
}

const INF = '__inf__';
export const demoToJson = (s: Omit<DemoState, 'updatedAt'> & { updatedAt?: number }) =>
  JSON.stringify(s, (_k, v) => (v === Infinity ? INF : v));
export const demoFromJson = (text: string): DemoState => JSON.parse(text, (_k, v) => (v === INF ? Infinity : v));

/**
 * URL del servicio a partir de la de control: con HTTPS va al mismo origen (`/ems/demo`, detrás del proxy con
 * sesión de Grafana); en la red local, al puerto 1881 del mismo equipo.
 */
export function demoUrl(
  controlUrl: string,
  loc: { protocol: string; origin: string; hostname: string } = window.location
): string {
  if (loc.protocol === 'https:') {
    return `${loc.origin}/ems/demo`;
  }
  const u = resolveControlUrl(controlUrl || 'http://{host}:1880/ems/control', loc.hostname);
  return u.replace(/:1880(?=\/)/, ':1881').replace(/\/ems\/control.*$/, '/ems/demo');
}

export async function fetchDemo(url: string, timeoutMs = 5000): Promise<DemoState | undefined> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: ctrl.signal, credentials: 'include' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return demoFromJson(await res.text());
  } finally {
    clearTimeout(timer);
  }
}

export async function pushDemo(url: string, state: Omit<DemoState, 'updatedAt'>, timeoutMs = 5000): Promise<number> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: demoToJson(state),
      signal: ctrl.signal,
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()).updatedAt as number;
  } finally {
    clearTimeout(timer);
  }
}
