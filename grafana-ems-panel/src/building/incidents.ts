/**
 * Histórico de incidencias (al estilo de los «problemas» de Zabbix): cada alarma se convierte en una incidencia con
 * inicio, recuperación, duración, estado (activa / resuelta) y reconocimiento del operador.
 *
 * El simulador es determinista (mismo instante, mismo dato), así que el histórico del día simulado se rehace
 * muestreando las alarmas cada 5 min desde las 00:00 hasta la hora simulada. Una alarma que desaparece en una sola
 * muestra y vuelve en la siguiente se considera la misma incidencia (evita abrir y cerrar por oscilaciones).
 */
import type { AlarmLevel, EmsAlarm } from './telemetry';

export const INCIDENT_STEP_MS = 5 * 60_000;
const LEVEL_RANK: Record<AlarmLevel, number> = { crit: 0, warn: 1, info: 2 };

export interface Incident {
  /** Identificador estable: zona, código e inicio. */
  id: string;
  /** Zona y código: la misma condición en distintos momentos. */
  key: string;
  zone: string;
  code: string;
  /** Gravedad más alta alcanzada durante la incidencia. */
  level: AlarmLevel;
  /** Último mensaje mientras estuvo activa. */
  message: string;
  start: number;
  /** Recuperación (primera muestra sin la alarma); sin valor mientras siga activa. */
  end?: number;
  active: boolean;
  /** Valor más alto registrado (temperatura, personas, kW…). */
  peak?: number;
}

export interface AlarmSample {
  t: number;
  alarms: EmsAlarm[];
}

interface Open {
  inc: Incident;
  missed: number;
  missedAt?: number;
}

const keyOf = (a: Pick<EmsAlarm, 'zone' | 'code'>) => `${a.zone}:${a.code}`;

/**
 * Convierte muestras de alarmas (en orden de tiempo) en incidencias. La última muestra es «ahora»: sólo las
 * alarmas presentes en ella quedan activas.
 */
export function buildIncidents(samples: AlarmSample[]): Incident[] {
  const open = new Map<string, Open>();
  const done: Incident[] = [];
  let prevT = -Infinity;
  for (const s of samples) {
    const here = new Set<string>();
    for (const a of s.alarms) {
      const key = keyOf(a);
      if (here.has(key)) {
        continue;
      }
      here.add(key);
      const o = open.get(key);
      if (o) {
        o.missed = 0;
        o.missedAt = undefined;
        if (LEVEL_RANK[a.level] < LEVEL_RANK[o.inc.level]) {
          o.inc.level = a.level;
        }
        o.inc.message = a.message;
        if (a.value !== undefined && Number.isFinite(a.value)) {
          o.inc.peak = o.inc.peak === undefined ? a.value : Math.max(o.inc.peak, a.value);
        }
        continue;
      }
      // el inicio real si la alarma lo trae (evento, sensor…) y cae entre esta muestra y la anterior
      const start = a.ts <= s.t && a.ts > prevT ? a.ts : s.t;
      open.set(key, {
        missed: 0,
        inc: {
          id: `${key}:${start}`,
          key,
          zone: a.zone,
          code: a.code,
          level: a.level,
          message: a.message,
          start,
          active: true,
          peak: a.value !== undefined && Number.isFinite(a.value) ? a.value : undefined,
        },
      });
    }
    for (const [key, o] of open) {
      if (here.has(key)) {
        continue;
      }
      o.missed += 1;
      o.missedAt ??= s.t;
      if (o.missed >= 2) {
        done.push({ ...o.inc, end: o.missedAt, active: false });
        open.delete(key);
      }
    }
    prevT = s.t;
  }
  for (const o of open.values()) {
    done.push(o.missed > 0 ? { ...o.inc, end: o.missedAt, active: false } : o.inc);
  }
  return sortIncidents(done);
}

/** Activas primero (las más graves arriba); después las resueltas, la más reciente primero. */
export function sortIncidents(list: Incident[]): Incident[] {
  return [...list].sort(
    (a, b) =>
      Number(b.active) - Number(a.active) ||
      (a.active ? LEVEL_RANK[a.level] - LEVEL_RANK[b.level] : 0) ||
      (b.end ?? b.start) - (a.end ?? a.start) ||
      b.start - a.start
  );
}

/**
 * Histórico del día de `now`: muestras cada 5 min desde `from` (las 00:00) más la instantánea actual. `alarmsAt`
 * debe devolver las alarmas del simulador en ese instante (se memoriza fuera: las muestras pasadas no cambian).
 */
export function dayIncidents(
  from: number,
  now: number,
  alarmsAt: (t: number) => EmsAlarm[],
  current: EmsAlarm[]
): Incident[] {
  const samples: AlarmSample[] = [];
  for (let t = from; t < now; t += INCIDENT_STEP_MS) {
    samples.push({ t, alarms: alarmsAt(t) });
  }
  samples.push({ t: now, alarms: current });
  return buildIncidents(samples);
}

/**
 * Incidencias a partir del registro de alarmas de la base de datos (modo con el gemelo): cada registro es el
 * inicio (las alarmas se escriben por flanco); la incidencia sigue activa si la alarma está entre las activas.
 * La base no guarda la recuperación, así que una resuelta termina en el siguiente registro de la misma alarma o,
 * si no lo hay, cuando dejó de considerarse activa.
 */
export function logIncidents(log: EmsAlarm[], active: EmsAlarm[], windowMs = 3_600_000): Incident[] {
  const activeTs = new Map(active.map((a) => [keyOf(a), a.ts]));
  const byKey = new Map<string, EmsAlarm[]>();
  for (const a of log) {
    const k = keyOf(a);
    byKey.set(k, [...(byKey.get(k) ?? []), a]);
  }
  const out: Incident[] = [];
  for (const [key, rows] of byKey) {
    rows.sort((a, b) => a.ts - b.ts);
    rows.forEach((a, i) => {
      const isActive = i === rows.length - 1 && activeTs.get(key) === a.ts;
      const next = rows[i + 1];
      out.push({
        id: `${key}:${a.ts}`,
        key,
        zone: a.zone,
        code: a.code,
        level: a.level,
        message: a.message,
        start: a.ts,
        end: isActive ? undefined : next ? next.ts : a.ts + windowMs,
        active: isActive,
        peak: a.value,
      });
    });
  }
  return sortIncidents(out);
}

// ---------------------------------------------------------------------------------------------- reconocimientos
export interface Acknowledgement {
  /** Zona y código de la incidencia reconocida. */
  key: string;
  /** Inicio de la incidencia reconocida. */
  start: number;
  /** Instante (simulado) del reconocimiento. */
  at: number;
  user?: string;
  note?: string;
}

/**
 * El reconocimiento de una incidencia: el de su misma alarma y el mismo inicio. Se admite una muestra de diferencia
 * porque el inicio de una alarma recién aparecida se ajusta a la rejilla de 5 min al llegar la muestra siguiente.
 */
export function ackFor(inc: Incident, acks: Acknowledgement[]): Acknowledgement | undefined {
  return acks.find((k) => k.key === inc.key && Math.abs(k.start - inc.start) <= INCIDENT_STEP_MS);
}

const STORE = 'ems-incidencias-reconocidas';
const MAX_ACKS = 500;

export function loadAcks(storage: Pick<Storage, 'getItem'> | undefined = safeStorage()): Acknowledgement[] {
  try {
    const raw = storage?.getItem(STORE);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list)
      ? list
          .filter((k) => k && typeof k.key === 'string' && typeof k.at === 'number' && typeof k.start === 'number')
          .slice(-MAX_ACKS)
      : [];
  } catch {
    return [];
  }
}

export function saveAcks(acks: Acknowledgement[], storage: Pick<Storage, 'setItem'> | undefined = safeStorage()) {
  try {
    storage?.setItem(STORE, JSON.stringify(acks.slice(-MAX_ACKS)));
  } catch {
    // sin almacenamiento (modo privado, cuota): los reconocimientos duran mientras el panel siga abierto
  }
}

function safeStorage(): Storage | undefined {
  try {
    return typeof window !== 'undefined' ? window.localStorage : undefined;
  } catch {
    return undefined;
  }
}

/** Duración legible: «45 min», «2 h 05 min», «1 d 3 h». */
export function formatDuration(ms: number): string {
  const min = Math.max(0, Math.round(ms / 60_000));
  if (min < 60) {
    return `${min} min`;
  }
  const h = Math.floor(min / 60);
  if (h < 24) {
    return `${h} h ${String(min % 60).padStart(2, '0')} min`;
  }
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}
