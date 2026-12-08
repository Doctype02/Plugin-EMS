/**
 * Eventos que el operador puede simular: fallas, accidentes y condiciones extremas.
 *
 * Cada evento tiene un efecto físico en el gemelo (simulator.ts) y genera las alarmas que el EMS
 * real emitiría. Efectos basados en práctica habitual:
 * - Incendio: la alarma apaga la climatización de todo el edificio para no propagar humo (NFPA 90A /
 *   control de humo) y se evacua; la zona afectada sube de temperatura rápidamente.
 * - Corte de energía: se pierde la red; la carga crítica (cuarto de servidores) sigue con el UPS durante
 *   su autonomía, pero sin climatización (el UPS no alimenta el VRF). La FV se desconecta (anti-isla).
 * - Falla de una unidad exterior VRF o de un PTAC: todas las zonas que atiende quedan sin enfriamiento.
 */
import { HVAC_BY_ID, ZONE_BY_ID } from './model';
import { AlarmLevel } from './telemetry';
import type { GlyphName } from '../components/Glyph';

export type EventKind =
  | 'incendio'
  | 'corte_energia'
  | 'falla_generador'
  | 'falla_vrf'
  | 'falla_terminal'
  | 'sensor'
  | 'ola_calor'
  | 'sobreocupacion'
  | 'pico_carga';

export type EventTarget = 'zona' | 'unidad' | 'edificio';

export interface SimEvent {
  id: string;
  kind: EventKind;
  zone?: string;
  unit?: string;
  start: number;
  end: number;
  /** Intensidad según el tipo (°C, kW, %, minutos de autonomía…). */
  intensity?: number;
  /**
   * Guardada en el día por el operador («Guardar fallas del día»). Sin guardar, la falla es temporal: se olvida al
   * cambiar de día y no vuelve a aparecer al regresar a esa fecha.
   */
  saved?: boolean;
}

export interface EventDef {
  label: string;
  /** Ícono de línea (components/Glyph.tsx). */
  glyph: GlyphName;
  level: AlarmLevel;
  target: EventTarget;
  description: string;
  defaultMinutes: number;
  intensity?: { label: string; min: number; max: number; step: number; value: number; unit: string };
  /** Zonas no permitidas (p. ej. no se simula sobreocupación en cuartos sin personas). */
  zones?: (zoneId: string) => boolean;
}

const conPersonas = (id: string) => (ZONE_BY_ID[id]?.occupants ?? 0) > 0;
const noCritica = (id: string) => !ZONE_BY_ID[id]?.critical;

export const EVENTS: Record<EventKind, EventDef> = {
  incendio: {
    label: 'Incendio',
    glyph: 'fire',
    level: 'crit',
    target: 'zona',
    description:
      'Conato de incendio: alarma, evacuación del edificio y paro de la climatización para no propagar humo.',
    defaultMinutes: 45,
  },
  corte_energia: {
    label: 'Corte de energía',
    glyph: 'bolt',
    level: 'crit',
    target: 'edificio',
    description:
      'Se pierde la red. La planta de respaldo alimenta los VRF, el ascensor, la iluminación y los servidores; los paneles solares siguen aportando.',
    defaultMinutes: 60,
  },
  falla_generador: {
    label: 'Falla de la planta de respaldo',
    glyph: 'wrench',
    level: 'crit',
    target: 'edificio',
    description: 'La planta no arranca: si además hay un corte de red, sólo queda el UPS de los servidores.',
    defaultMinutes: 60,
  },
  falla_vrf: {
    label: 'Falla de unidad VRF / PTAC',
    glyph: 'fan',
    level: 'crit',
    target: 'unidad',
    description: 'La unidad exterior VRF (o el PTAC de un baño) deja de enfriar: las zonas que atiende se calientan.',
    defaultMinutes: 120,
  },
  falla_terminal: {
    label: 'Falla de terminal (zona)',
    glyph: 'wrench',
    level: 'warn',
    target: 'zona',
    description: 'El terminal VRF de una zona deja de enfriar.',
    defaultMinutes: 120,
  },
  sensor: {
    label: 'Falla de sensor',
    glyph: 'thermometer',
    level: 'crit',
    target: 'zona',
    description: 'El sensor de temperatura se congela: el EMS lo detecta y pasa la zona a modo seguro.',
    defaultMinutes: 60,
  },
  ola_calor: {
    label: 'Ola de calor',
    glyph: 'sun',
    level: 'info',
    target: 'edificio',
    description: 'La temperatura exterior sube: más carga de enfriamiento y riesgo de superar el límite de demanda.',
    defaultMinutes: 360,
    intensity: { label: 'Aumento', min: 1, max: 8, step: 0.5, value: 4, unit: '°C' },
  },
  sobreocupacion: {
    label: 'Sobreocupación',
    glyph: 'users',
    level: 'warn',
    target: 'zona',
    description: 'Más personas que el aforo de diseño (reunión, evento).',
    defaultMinutes: 90,
    intensity: { label: 'Sobre el aforo', min: 10, max: 150, step: 10, value: 50, unit: '%' },
    zones: conPersonas,
  },
  pico_carga: {
    label: 'Pico de carga',
    glyph: 'trend',
    level: 'warn',
    target: 'zona',
    description: 'Equipos adicionales conectados: el limitador de demanda debe responder.',
    defaultMinutes: 60,
    intensity: { label: 'Carga extra', min: 2, max: 25, step: 1, value: 10, unit: 'kW' },
    zones: noCritica,
  },
};

export function isActive(e: SimEvent, t: number): boolean {
  return t >= e.start && t < e.end;
}

const DAY_MS = 86_400_000;

/** ¿Ocurre el evento (aunque sea en parte) en el día que empieza en `dayStart` (00:00 de Panamá)? */
export function inDay(e: SimEvent, dayStart: number): boolean {
  return e.start < dayStart + DAY_MS && e.end > dayStart;
}

/** Fallas y eventos simulados del día. */
export function eventsOfDay(events: SimEvent[], dayStart: number): SimEvent[] {
  return events.filter((e) => inDay(e, dayStart));
}

/** «Guardar fallas del día»: las del día quedan guardadas y vuelven a aparecer al regresar a esa fecha. */
export function saveDayEvents(events: SimEvent[], dayStart: number): SimEvent[] {
  return events.map((e) => (inDay(e, dayStart) && !e.saved ? { ...e, saved: true } : e));
}

/** «Eliminar fallas del día»: se quitan todas las del día (guardadas o no), como si no hubieran ocurrido. */
export function deleteDayEvents(events: SimEvent[], dayStart: number): SimEvent[] {
  return events.filter((e) => !inDay(e, dayStart));
}

/**
 * Al pasar a otro día se olvidan las fallas sin guardar que no tocan ese día (por defecto no se guardan). Una falla
 * en curso que cruza la medianoche sigue hasta terminar.
 */
export function forgetUnsaved(events: SimEvent[], dayStart: number): SimEvent[] {
  return events.filter((e) => e.saved || inDay(e, dayStart));
}

export function activeEvents(events: SimEvent[] | undefined, t: number): SimEvent[] {
  return (events ?? []).filter((e) => isActive(e, t));
}

/** ¿Afecta el evento a la zona? (los de edificio afectan a todas; los de unidad, a sus zonas). */
export function affectsZone(e: SimEvent, zoneId: string): boolean {
  if (EVENTS[e.kind].target === 'edificio') {
    return true;
  }
  if (e.unit) {
    return HVAC_BY_ID[e.unit]?.zones.includes(zoneId) ?? false;
  }
  return e.zone === zoneId;
}

export function describeEvent(e: SimEvent): string {
  const def = EVENTS[e.kind];
  const where = e.unit ? ` en ${e.unit}` : e.zone ? ` en ${e.zone} · ${ZONE_BY_ID[e.zone]?.name ?? ''}` : '';
  const amount =
    def.intensity && e.intensity !== undefined
      ? ` (${def.intensity.label.toLowerCase()} ${e.intensity} ${def.intensity.unit})`
      : '';
  return `${def.label}${where}${amount}`;
}

let counter = 0;
export function newEvent(kind: EventKind, start: number, minutes: number, opts: Partial<SimEvent> = {}): SimEvent {
  counter += 1;
  return {
    id: `ev-${start}-${counter}`,
    kind,
    start,
    end: start + minutes * 60_000,
    intensity: EVENTS[kind].intensity?.value,
    ...opts,
  };
}
