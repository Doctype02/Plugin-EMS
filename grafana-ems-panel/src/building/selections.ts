/**
 * Selecciones del operador guardadas por el gemelo (medida `simulacion`) → estado del panel en vivo. Así el panel
 * vuelve a mostrar los eventos simulados y las personas fijadas al recargar la página o en otro navegador, y lo
 * que se envió hace un momento sigue visible hasta que el gemelo lo confirme en su siguiente paso.
 */
import { EVENTS, EventKind, SimEvent } from './events';
import { OccupancyOverrides, SimSelection } from './telemetry';

const MIN = 60_000;
/** Duración que se muestra para lo que no vence (hasta liberar). */
const FOREVER = 7 * 24 * 60 * MIN;

export function eventsFromSelections(sel: SimSelection[], at: number): SimEvent[] {
  return sel
    .filter((s) => s.tipo === 'evento' && s.clase in EVENTS)
    .map((s) => {
      const target = EVENTS[s.clase as EventKind].target;
      return {
        id: s.id,
        kind: s.clase as EventKind,
        ...(target === 'zona' ? { zone: s.objetivo } : {}),
        ...(target === 'unidad' ? { unit: s.objetivo } : {}),
        start: at - (s.elapsedMin ?? 0) * MIN,
        end: at + (s.remainingMin !== undefined ? s.remainingMin * MIN : FOREVER),
        ...(s.intensity !== undefined ? { intensity: s.intensity } : {}),
      };
    });
}

export function occupancyFromSelections(sel: SimSelection[], at: number): OccupancyOverrides {
  const out: OccupancyOverrides = {};
  for (const s of sel) {
    if (s.tipo !== 'ocupacion') {
      continue;
    }
    const key = s.objetivo === 'edificio' ? '*' : s.objetivo;
    out[key] = {
      ...(s.people !== undefined ? { people: s.people } : {}),
      ...(s.pct !== undefined ? { pct: s.pct } : {}),
      since: at,
      until: s.remainingMin !== undefined ? at + s.remainingMin * MIN : Infinity,
      ...(s.usuario ? { user: s.usuario } : {}),
    };
  }
  return out;
}

/** Une lo confirmado por el gemelo con lo enviado después de su último paso (aún sin confirmar). */
export function mergeEvents(local: SimEvent[], fromTwin: SimEvent[], twinAt: number): SimEvent[] {
  const ids = new Set(fromTwin.map((e) => e.id));
  return [...fromTwin, ...local.filter((e) => !ids.has(e.id) && e.start > twinAt)];
}

export function mergeOccupancy(
  local: OccupancyOverrides,
  fromTwin: OccupancyOverrides,
  twinAt: number
): OccupancyOverrides {
  const pending = Object.entries(local).filter(([k, v]) => !(k in fromTwin) && v.since > twinAt);
  return { ...fromTwin, ...Object.fromEntries(pending) };
}
