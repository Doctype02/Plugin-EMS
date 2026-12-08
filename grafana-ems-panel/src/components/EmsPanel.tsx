import React, { startTransition, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { GrafanaTheme2, PanelProps } from '@grafana/data';
import { css, cx } from '@emotion/css';
import { Button, IconButton, useStyles2, useTheme2 } from '@grafana/ui';
import { config } from '@grafana/runtime';
import { EmsOptions } from 'types';
import { BUILDING, FLOORS, LIMIT_KW, VRF_UNITS, VrfUnit, ZONES, ZONE_BY_ID, Zone } from 'building/model';
import { Azimuth, IsoConfig } from 'building/iso';
import { SimOptions, instant, simulate, simulateHistory, simulateIncidents } from 'building/simulator';
import { Acknowledgement, Incident, ackFor, loadAcks, logIncidents, saveAcks } from 'building/incidents';
import {
  EmsParams,
  History,
  OccupancyOverrides,
  Overrides,
  SensorOverrides,
  Snapshot,
  UnitAdjustments,
  Status,
  snapshotFromFrames,
  zoneStatuses,
  withDayEnergy,
} from 'building/telemetry';
import {
  Command,
  CommandResult,
  LogEntry,
  SendFeedback,
  applyLocal,
  applyOccupancy,
  applySensors,
  applyUnits,
  describe,
  feedbackFor,
  prune,
  pruneOccupancy,
  pruneTimed,
  sendToNodeRed,
  validateCommand,
} from 'building/control';
import { MAX_POWER_DENSITY, ViewMode, legendFor } from 'building/views';
import { AlarmList } from './AlarmList';
import { Building3D, useReducedMotion } from './Building3D';
import { BuildingControl } from './BuildingControl';
import { ZoneControl } from './ZoneControl';
import { ControllersPanel } from './ControllersPanel';
import { SensorControl } from './SensorControl';
import { sensorForceOf } from 'building/controllers';
import { Header, Kpi } from './Header';
import { Legend } from './Legend';
import { MeterCard } from './MeterCard';
import { LineCurves } from './PhaseLines';
import { ZoneDetail } from './ZoneDetail';
import { ZoneTooltip } from './ZoneTooltip';
import { TimeBar } from './TimeBar';
import { SimulatePanel } from './SimulatePanel';
import { EmergencyBanner, emergencyMessage } from './EmergencyBanner';
import { HelpOverlay } from './HelpOverlay';
import { SideTabs, panelId, tabId } from './SideTabs';
import { VrfTooltip } from './VrfTooltip';
import { OverviewPanel } from './OverviewPanel';
import { SceneCompass } from './SceneCompass';
import { FloorKey, FloorSelector } from './FloorSelector';
import { autoFloor, floorSummary, occupancyOf, roofSummary } from 'building/layout';
import { demandLevel } from 'building/demand';
import {
  ClockState,
  goLive,
  initialClock,
  localParts,
  setSpeed,
  setTime,
  simNow,
  tickMs,
  togglePlay,
} from 'building/clock';
import { SimEvent, deleteDayEvents, forgetUnsaved, saveDayEvents } from 'building/events';
import { DemoState, demoToJson, demoUrl, fetchDemo, pushDemo } from 'building/demoSync';
import { DEMO_CHANNEL } from './SimSyncBar';
import { eventsFromSelections, mergeEvents, mergeOccupancy, occupancyFromSelections } from 'building/selections';
import { useStatusColors } from './useStatusColors';
import { useElementSize } from './useElementSize';

interface Props extends PanelProps<EmsOptions> {}

const SIDEBAR_MIN_PANEL_WIDTH = 900;
const DAY = 86_400_000;
const PANAMA_OFFSET = -5 * 3_600_000;

/** En demo el día simulado avanza `speed` veces más rápido que el real (1 = hora real de Panamá). */
export function demoTime(now: number, speed: number): number {
  if (speed <= 1) {
    return now;
  }
  const dayStart = Math.floor((now + PANAMA_OFFSET) / DAY) * DAY - PANAMA_OFFSET;
  return dayStart + (((now - dayStart) * speed) % DAY);
}

const HIST_SPAN = 2 * 3_600_000;
const HIST_POINTS = 37;
// la ventana de la tendencia avanza de punto en punto (200 s): así reaprovecha 36 de los 37 cálculos
const HIST_STEP = HIST_SPAN / (HIST_POINTS - 1);

/** Reloj de la simulación controlado por el operador (barra de tiempo). */
function useSimClock(demo: boolean, initialSpeed: number) {
  const [clock, setClock] = useState<ClockState>(() => initialClock(Date.now(), initialSpeed));
  const [real, setReal] = useState(() => Date.now());
  // instantáneas de la simulación a su cadencia (1 s, o 200 ms acelerada); el movimiento entre ellas lo pone el
  // reloj visual (motion.ts). Con la pestaña oculta no se recalcula: al volver se salta a la hora actual.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const run = () => {
      clearInterval(timer);
      timer = undefined;
      if (!document.hidden) {
        // en transición: React reparte el render del árbol en trozos y no bloquea los frames de la animación
        const tick = () => startTransition(() => setReal(Date.now()));
        tick();
        timer = setInterval(tick, demo ? tickMs(clock) : 1000);
      }
    };
    run();
    document.addEventListener('visibilitychange', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [demo, clock]);
  const now = simNow(clock, Math.max(real, clock.anchorReal));
  return {
    clock,
    now,
    real,
    stamp: () => simNow(clock, Date.now()),
    setTime: (t: number) => setClock((c) => setTime(c, t, Date.now())),
    setSpeed: (v: number) => setClock((c) => setSpeed(c, v, Date.now())),
    togglePlay: () => setClock((c) => togglePlay(c, Date.now())),
    goLive: () => setClock(goLive(Date.now())),
    replace: (c: ClockState) => setClock(c),
  };
}

/**
 * Serie del gemelo (hora real → valor) pasada a la hora simulada de cada dato (`t_sim_ms`), sólo la del día
 * simulado [day0, day0 + 24 h): con el reloj movido o acelerado, la curva del día se dibuja en horas simuladas.
 */
function toSimDay(
  series: Array<[number, number]> | undefined,
  simAt: Map<number, number>,
  day0: number
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [t, v] of series ?? []) {
    const ts = simAt.get(t);
    if (ts !== undefined && ts >= day0 && ts < day0 + 86_400_000) {
      out.push([ts, v]);
    }
  }
  return out.sort((a, b) => a[0] - b[0]);
}

/** Hora del reloj del navegador (para las órdenes del reloj de la simulación, fuera del render). */
function wallNow(): number {
  return Date.now();
}

/** Fecha (AAAA-MM-DD) y hora (HH:MM) de Panamá de un instante. */
function panamaDateTime(t: number): { date: string; time: string } {
  const iso = new Date(t - 5 * 3_600_000).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

/** Consumo pagado a lo largo del tiempo: carga menos paneles en cada instante (nunca negativo). */
function netCurve(load: Array<[number, number]>, pv?: Array<[number, number]>): Array<[number, number]> {
  if (!pv?.length) {
    return load;
  }
  const byT = new Map(pv);
  return load.map(([t, v]) => [t, Math.max(0, v - (byT.get(t) ?? 0))]);
}

function useSnapshot(
  props: Props,
  sim: SimOptions,
  simT: number,
  real: number
): { snapshot: Snapshot; history: History; now: number } {
  const { options, data } = props;
  const snapshot = useMemo(() => (options.demoMode ? simulate(simT, sim) : undefined), [options.demoMode, simT, sim]);
  // la tendencia de 2 h sólo cambia cada 200 s simulados
  const histT = Math.floor(simT / HIST_STEP) * HIST_STEP;
  const history = useMemo(
    () => (options.demoMode ? simulateHistory(histT, HIST_SPAN, HIST_POINTS, sim) : undefined),
    [options.demoMode, histT, sim]
  );
  const realNow = real;
  const fromData = useMemo(
    () => (options.demoMode ? undefined : snapshotFromFrames(data.series)),
    [options.demoMode, data.series]
  );
  if (options.demoMode) {
    return { snapshot: snapshot!, history: history!, now: simT };
  }
  const liveNow = fromData!.snapshot.time || realNow;
  return {
    snapshot: withDayEnergy(fromData!.snapshot, fromData!.history, localParts(liveNow).dayStart),
    history: fromData!.history,
    now: liveNow,
  };
}

/** Sólo Editor/Admin de la organización (o administrador de Grafana) pueden enviar comandos. */
export function controlPermission(allow: boolean): { canControl: boolean; reason?: string } {
  if (!allow) {
    return { canControl: false, reason: 'El control está deshabilitado en las opciones del panel' };
  }
  const user = config?.bootData?.user;
  // sin información de rol (fuera de Grafana: pruebas, vista previa) no se bloquea
  if (!user || !user.orgRole) {
    return { canControl: true };
  }
  if (user.isGrafanaAdmin || user.orgRole === 'Admin' || user.orgRole === 'Editor') {
    return { canControl: true };
  }
  return { canControl: false, reason: 'Se requiere rol Editor o Admin para controlar el edificio' };
}

function useFullscreen(ref: React.RefObject<HTMLDivElement | null>) {
  const [active, setActive] = useState(false);
  useEffect(() => {
    const onChange = () => setActive(document.fullscreenElement === ref.current && ref.current !== null);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [ref]);
  const toggle = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => undefined);
    } else {
      ref.current?.requestFullscreen().catch(() => undefined);
    }
  }, [ref]);
  return { active, toggle };
}

const fmt = (v: number | undefined, d: number, unit: string) =>
  v === undefined || !Number.isFinite(v) ? '—' : `${v.toFixed(d)} ${unit}`;

export function buildKpis(
  snapshot: Snapshot,
  statuses: Record<string, Status>,
  viewMode: ViewMode,
  limitKw: number
): Kpi[] {
  const m = snapshot.meter;
  const zs = ZONES.map((z) => snapshot.zones[z.id]).filter((s) => s && Number.isFinite(s.temp));
  const limit = snapshot.ems?.limitKw || limitKw;
  // con FV el limitador actúa sobre la importación neta de la red
  const controlled = m ? (m.pPv !== undefined ? Math.max(m.pGrid ?? m.pTotal - m.pPv, 0) : m.pTotal) : 0;
  const demandStatus: Status = !m ? 'offline' : demandLevel(Math.max(controlled, m.demand15), limit);
  const dr = snapshot.ems?.drActive;
  const powerKpi: Kpi = {
    label: m?.pPv !== undefined ? 'Red' : 'Potencia',
    icon: 'bolt',
    value: fmt(controlled, 1, 'kW'),
    hint: m ? `de ${limit} kW` : undefined,
    ratio: m ? controlled / limit : undefined,
    status: demandStatus,
  };
  const occupants = zs.reduce((a, s) => a + s.occupants, 0);
  const capacity = ZONES.reduce((a, z) => a + z.occupants, 0);
  const alarmCount = snapshot.alarms.filter((a) => a.level !== 'info').length;
  const alarmStatus: Status = snapshot.alarms.some((a) => a.level === 'crit')
    ? 'critical'
    : alarmCount
      ? 'warning'
      : 'ok';
  const occupied = ZONES.filter((z) => snapshot.zones[z.id]?.occupied);
  const outOfComfort = occupied.filter((z) => statuses[z.id] === 'warning' || statuses[z.id] === 'critical').length;
  const hvacZones = ZONES.filter((z) => !z.critical);
  const compressors = hvacZones.filter((z) => snapshot.zones[z.id]?.hvacOn).length;
  const forced = hvacZones.filter((z) => snapshot.zones[z.id]?.drForced).length;

  switch (viewMode) {
    case 'temperature':
      return [
        { label: 'T exterior', icon: 'cloud', value: fmt(m?.tExt, 1, '°C'), status: m ? 'ok' : 'offline' },
        {
          label: 'T media ocupadas',
          icon: 'fire',
          value: fmt(
            occupied.length ? occupied.reduce((a, z) => a + snapshot.zones[z.id].temp, 0) / occupied.length : undefined,
            1,
            '°C'
          ),
          status: outOfComfort ? 'warning' : 'ok',
        },
        {
          label: 'Fuera de confort',
          icon: 'exclamation-triangle',
          value: `${outOfComfort} / ${occupied.length}`,
          status: outOfComfort ? 'warning' : 'ok',
        },
        { label: 'HR exterior', icon: 'cloud', value: fmt(m?.rh, 0, '%'), status: m ? 'ok' : 'offline' },
      ];
    case 'occupancy':
      return [
        {
          label: 'Personas',
          icon: 'users-alt',
          value: `${occupants} / ${capacity}`,
          status: zs.length ? 'ok' : 'offline',
        },
        { label: 'Zonas ocupadas', icon: 'building', value: `${occupied.length} / ${ZONES.length}`, status: 'ok' },
        { label: 'Iluminación', icon: 'lightbulb-alt', value: fmt(m?.pLights, 1, 'kW'), status: m ? 'ok' : 'offline' },
        { label: 'Alarmas', icon: 'bell', value: String(alarmCount), status: alarmStatus },
      ];
    case 'power':
      return [
        powerKpi,
        {
          label: 'Factor potencia',
          icon: 'percentage',
          value: fmt(m?.pf, 3, ''),
          status: !m ? 'offline' : m.pf < 0.9 ? 'warning' : 'ok',
        },
        { label: 'Corriente 480 V', icon: 'plug', value: fmt(m?.i, 0, 'A'), status: m ? 'ok' : 'offline' },
        {
          label: 'Energía pagada hoy',
          icon: 'chart-line',
          value: fmt(m?.eGrid ?? m?.eKwh, 0, 'kWh'),
          status: m ? 'ok' : 'offline',
        },
      ];
    case 'lighting':
      return [
        { label: 'P iluminación', icon: 'bolt', value: fmt(m?.pLights, 1, 'kW'), status: m ? 'ok' : 'offline' },
        { label: 'Irradiancia', icon: 'cloud', value: fmt(m?.irr, 0, 'W/m²'), status: m ? 'ok' : 'offline' },
        {
          label: 'Zonas con luz',
          icon: 'lightbulb-alt',
          value: `${zs.filter((s) => s.lights > 0.05).length} / ${ZONES.length}`,
          status: 'ok',
        },
        {
          label: 'Luz sin ocupación',
          icon: 'eye-slash',
          value: String(
            ZONES.filter(
              (z) =>
                !z.critical &&
                snapshot.zones[z.id] &&
                !snapshot.zones[z.id].occupied &&
                snapshot.zones[z.id].lights > 0.05
            ).length
          ),
          status: 'ok',
        },
      ];
    case 'hvac':
      return [
        { label: 'P HVAC', icon: 'bolt', value: fmt(m?.pHvac, 1, 'kW'), status: m ? 'ok' : 'offline' },
        {
          label: 'Compresores ON',
          icon: 'repeat',
          value: `${compressors} / ${hvacZones.length}`,
          status: 'ok',
        },
        { label: 'Bloqueados DR', icon: 'pause', value: String(forced), status: forced ? 'warning' : 'ok' },
        {
          label: 'Demanda 15 min',
          icon: 'tachometer-fast',
          value: fmt(m?.demand15, 0, 'kW'),
          hint: m ? `de ${limit} kW` : undefined,
          ratio: m ? m.demand15 / limit : undefined,
          status: demandStatus,
        },
      ];
    default:
      return [
        powerKpi,
        ...(m?.pPv !== undefined
          ? [
              {
                label: 'Fotovoltaica',
                icon: 'circle' as const,
                glyph: 'sun' as const,
                value: fmt(m.pPv, 1, 'kW'),
                status: 'ok' as Status,
              },
            ]
          : []),
        {
          label: 'Respuesta DR',
          icon: 'tachometer-fast',
          value: !snapshot.ems ? '—' : dr ? 'Activa' : 'En espera',
          hint: dr && snapshot.ems?.drStage ? `etapa ${snapshot.ems.drStage}` : undefined,
          status: !snapshot.ems ? 'offline' : dr ? 'warning' : 'ok',
        },
        {
          label: 'Personas',
          icon: 'users-alt',
          value: `${occupants} / ${capacity}`,
          status: zs.length ? 'ok' : 'offline',
        },
        { label: 'Alarmas', icon: 'bell', value: String(alarmCount), status: alarmStatus },
      ];
  }
}

export const EmsPanel: React.FC<Props> = (props) => {
  const { id, options, width, height } = props;
  const styles = useStyles2(getStyles);
  const theme = useTheme2();
  const statusColors = useStatusColors();
  const [overrides, setOverrides] = useState<Overrides>({});
  const [occupancy, setOccupancy] = useState<OccupancyOverrides>({});
  const [units, setUnits] = useState<UnitAdjustments>({});
  const [sensors, setSensors] = useState<SensorOverrides>({});
  const [params, setParams] = useState<EmsParams>({ limitKw: options.limitKw ?? LIMIT_KW, spOccupied: 24 });
  const [log, setLog] = useState<LogEntry[]>([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<SendFeedback>();
  // el aviso de éxito se oculta solo; los errores quedan hasta el siguiente envío o hasta cerrarlos
  useEffect(() => {
    if (feedback?.phase !== 'ok') {
      return;
    }
    const t = setTimeout(() => setFeedback((f) => (f === feedback ? undefined : f)), 6000);
    return () => clearTimeout(t);
  }, [feedback]);
  const [animate, setAnimate] = useState(options.animations);
  const reducedMotion = useReducedMotion();
  const [events, setEvents] = useState<SimEvent[]>([]);
  const [demoIncidents, setDemoIncidents] = useState(true);
  const simClock = useSimClock(options.demoMode, options.demoSpeed);
  const pvMode = options.pvMode ?? 'auto';
  const controller = options.demoController ?? 'reglas_dr';
  const sim = useMemo<SimOptions>(
    () => ({
      limitKw: params.limitKw,
      spOccupied: params.spOccupied,
      overrides,
      events,
      demoIncidents,
      occupancy,
      pv: pvMode !== 'off',
      controller,
      units,
      sensors,
    }),
    [params, overrides, events, demoIncidents, occupancy, pvMode, controller, units, sensors]
  );
  const { snapshot, history, now } = useSnapshot(props, sim, simClock.now, simClock.real);
  // la demostración se guarda en el servidor (ems-demo), que escribe los mismos datos en InfluxDB
  const syncUrl = options.demoMode && options.syncDemo !== false ? demoUrl(options.controlUrl) : undefined;
  const [syncState, setSyncState] = useState<'cargando' | 'ok' | 'error' | 'off'>(syncUrl ? 'cargando' : 'off');
  const syncLoaded = useRef(false);
  const syncSkip = useRef(false);
  const syncLast = useRef(0);
  // mientras se guarda un cambio del operador no se aplica lo que se lee del servidor (traería el estado anterior)
  const syncBusyUntil = useRef(0);
  const applyRemote = useRef<(s: DemoState) => void>(() => undefined);
  const applyRemoteNow = (s: DemoState) => {
    syncSkip.current = true;
    syncLast.current = s.updatedAt;
    simClock.replace(s.clock);
    setParams((p) => ({ ...p, limitKw: s.opts.limitKw ?? p.limitKw, spOccupied: s.opts.spOccupied ?? p.spOccupied }));
    setOverrides(s.opts.overrides ?? {});
    setEvents(s.opts.events ?? []);
    setOccupancy(s.opts.occupancy ?? {});
    setUnits(s.opts.units ?? {});
    setSensors(s.opts.sensors ?? {});
    setDemoIncidents(s.opts.demoIncidents ?? false);
  };
  useEffect(() => {
    applyRemote.current = applyRemoteNow;
  });
  useEffect(() => {
    if (!syncUrl) {
      return;
    }
    let alive = true;
    const pull = (first: boolean) =>
      fetchDemo(syncUrl)
        .then((s) => {
          if (!alive) {
            return;
          }
          if (s && s.updatedAt > syncLast.current && wallNow() > syncBusyUntil.current) {
            applyRemote.current(s);
          }
          syncLoaded.current = true;
          setSyncState('ok');
        })
        .catch(() => {
          if (alive) {
            syncLoaded.current = syncLoaded.current || !first;
            setSyncState('error');
          }
        });
    void pull(true);
    // otros navegadores pueden cambiar la simulación: se recoge cada 15 s
    const timer = setInterval(() => void pull(false), 15_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [syncUrl]);
  const clockState = simClock.clock;
  useEffect(() => {
    if (!syncUrl || !syncLoaded.current) {
      return;
    }
    if (syncSkip.current) {
      syncSkip.current = false;
      return;
    }
    const timer = setTimeout(() => {
      const st = { clock: clockState, opts: sim, user: config?.bootData?.user?.login };
      syncBusyUntil.current = wallNow() + 15_000;
      pushDemo(syncUrl, st, 15_000)
        .then((at) => {
          syncLast.current = Math.max(syncLast.current, at);
          syncBusyUntil.current = wallNow() + 1000;
          setSyncState('ok');
          // aviso inmediato a Tiempo real, Zonas y Alarmas abiertos en otras pestañas
          try {
            const ch = new BroadcastChannel(DEMO_CHANNEL);
            ch.postMessage(demoToJson({ ...st, updatedAt: at }));
            ch.close();
          } catch {
            /* sin BroadcastChannel: lo recogen por sondeo */
          }
        })
        .catch(() => {
          syncBusyUntil.current = 0;
          setSyncState('error');
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [syncUrl, clockState, sim]);
  // fallas del día: por defecto no se guardan. Al pasar a otro día (calendario, barra de tiempo o medianoche) se
  // olvidan las que no se guardaron, así no reaparecen al volver a esa fecha
  const simDay = localParts(simClock.now).dayStart;
  const [lastSimDay, setLastSimDay] = useState(simDay);
  if (lastSimDay !== simDay) {
    // ajuste durante el render al cambiar el día (patrón de React para estado derivado de un cambio)
    setLastSimDay(simDay);
    const kept = options.demoMode ? forgetUnsaved(events, simDay) : events;
    if (kept.length !== events.length) {
      setEvents(kept);
    }
  }
  const saveDay = () => {
    setEvents((ev) => saveDayEvents(ev, simDay));
    setLog((l) => [{ at: simClock.stamp(), ok: true, text: 'Fallas del día guardadas' }, ...l].slice(0, 30));
  };
  const deleteDay = () => {
    setEvents((ev) => deleteDayEvents(ev, simDay));
    setLog((l) => [{ at: simClock.stamp(), ok: true, text: 'Fallas del día eliminadas' }, ...l].slice(0, 30));
  };
  // en vivo, lo que está simulado lo guarda el gemelo: el panel lo recupera de los datos (al recargar o desde otro
  // navegador) y conserva lo recién enviado hasta que el gemelo lo confirme en su siguiente paso
  const twinAt = options.demoMode ? undefined : snapshot.simulationAt;
  const twinSel = options.demoMode ? undefined : snapshot.simulation;
  const shownEvents = useMemo(
    () =>
      twinAt === undefined || !twinSel ? events : mergeEvents(events, eventsFromSelections(twinSel, twinAt), twinAt),
    [events, twinAt, twinSel]
  );
  const shownOccupancy = useMemo(
    () =>
      twinAt === undefined || !twinSel
        ? occupancy
        : mergeOccupancy(occupancy, occupancyFromSelections(twinSel, twinAt), twinAt),
    [occupancy, twinAt, twinSel]
  );
  // variante con FV: en vivo se detecta por la presencia de p_fv_kw en el medidor
  const pvVisible = options.demoMode
    ? pvMode !== 'off'
    : pvMode === 'on' || (pvMode === 'auto' && snapshot.meter?.pPv !== undefined);
  // reloj de la simulación en vivo: lo lleva el gemelo (hora simulada y velocidad de su último dato); lo que se
  // elige en la barra se ve enseguida («Aplicando…») y se envía al gemelo
  const liveClock = useMemo<ClockState | undefined>(() => {
    const m = snapshot.meter;
    if (options.demoMode || m?.simTimeMs === undefined) {
      return undefined;
    }
    return { anchorSim: m.simTimeMs, anchorReal: snapshot.time, speed: m.simSpeed ?? 1, playing: true };
  }, [options.demoMode, snapshot.meter, snapshot.time]);
  const [pendingClock, setPendingClock] = useState<{ clock: ClockState; sentAt: number } | undefined>();
  const clockPending =
    !options.demoMode &&
    !!pendingClock &&
    (!pendingClock.clock.playing ||
      (snapshot.time <= pendingClock.sentAt && simClock.real - pendingClock.sentAt < 60_000));
  const barClock = options.demoMode
    ? simClock.clock
    : clockPending
      ? pendingClock!.clock
      : (liveClock ?? simClock.clock);
  // hora que se muestra (reloj, sol, curva del día): la simulada; la lógica de datos sigue con la del dato
  const shownNow = options.demoMode ? now : liveClock || clockPending ? simNow(barClock, simClock.real) : now;
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sendClock = (cmd: Omit<Extract<Command, { kind: 'clock' }>, 'kind'>, next: ClockState, delayMs = 0) => {
    setPendingClock({ clock: next, sentAt: wallNow() });
    clearTimeout(sendTimer.current);
    sendTimer.current = setTimeout(() => runCommands({ kind: 'clock', ...cmd }), delayMs);
  };
  const clockHandlers = options.demoMode
    ? {
        onTime: simClock.setTime,
        onSpeed: simClock.setSpeed,
        onTogglePlay: simClock.togglePlay,
        onLive: simClock.goLive,
      }
    : {
        // el deslizador de la hora manda la orden al soltarlo (tras 400 ms sin moverse)
        onTime: (t: number) => sendClock(panamaDateTime(t), setTime(barClock, t, wallNow()), 400),
        onSpeed: (v: number) => sendClock({ speed: v }, setSpeed(barClock, v, wallNow())),
        onTogglePlay: () => {
          const next = togglePlay(barClock, wallNow());
          sendClock({ pause: !next.playing }, next);
        },
        onLive: () => sendClock({ now: true }, goLive(wallNow())),
      };
  const activeOverrides = useMemo(() => prune(overrides, now), [overrides, now]);
  const activeOccupancy = useMemo(() => pruneOccupancy(shownOccupancy, now), [shownOccupancy, now]);
  const activeUnits = useMemo(() => pruneTimed(units, now), [units, now]);
  const activeSensors = useMemo(() => pruneTimed(sensors, now), [sensors, now]);
  // en vivo cuenta lo que informa el gemelo; el registro local marca lo enviado hasta que llegue
  const nControllers = useMemo(() => {
    const u = new Set(Object.keys(activeUnits));
    Object.entries(snapshot.units ?? {}).forEach(([id, st]) => (st.forced ? u.add(id) : u.delete(id)));
    const z = ZONES.filter((x) => sensorForceOf(snapshot.zones[x.id], activeSensors[x.id])).length;
    return u.size + z;
  }, [activeUnits, activeSensors, snapshot]);
  const manual = useMemo(
    () => new Set([...Object.keys(activeOverrides), ...Object.keys(activeOccupancy).filter((k) => k !== '*')]),
    [activeOverrides, activeOccupancy]
  );
  const permission = controlPermission(options.allowControl);
  const user = config?.bootData?.user?.login;

  const [viewMode, setViewMode] = useState<ViewMode>(options.defaultView);
  const [azimuth, setAzimuth] = useState<Azimuth>(options.azimuth);
  const [exploded, setExploded] = useState(options.exploded);
  // planta elegida por el operador; sin elegir, la de la opción «Planta inicial» (auto = la de la alarma más grave)
  const [floorChoice, setFloor] = useState<FloorKey>();
  const [selectedId, setSelectedId] = useState<string>();
  const [hover, setHover] = useState<{ id: string; x: number; y: number; w: number; h: number }>();
  const [unitHover, setUnitHover] = useState<{ id: string; x: number; y: number; w: number; h: number }>();
  const [statusFilter, setStatusFilter] = useState<Status>();
  const [sideTab, setSideTab] = useState<'overview' | 'alarms' | 'control' | 'controllers' | 'simulate'>('overview');
  const sideId = `ems-side${useId().replace(/:/g, '')}`;
  const [help, setHelp] = useState(false);
  const [overlayOpen, setOverlayOpen] = useState(false);
  // reconocimientos de incidencias (se guardan en el navegador)
  const [acks, setAcks] = useState<Acknowledgement[]>(() => loadAcks());
  const acknowledge = useCallback(
    (list: Incident[], note?: string) =>
      setAcks((prev) => {
        const fresh = list
          .filter((i) => !ackFor(i, prev))
          .map((i) => ({ key: i.key, start: i.start, at: now, user, note }));
        const next = [...prev, ...fresh];
        saveAcks(next);
        return next;
      }),
    [now, user]
  );

  const [last, setLast] = useState({ v: options.defaultView, a: options.azimuth, e: options.exploded });
  if (last.v !== options.defaultView || last.a !== options.azimuth || last.e !== options.exploded) {
    setLast({ v: options.defaultView, a: options.azimuth, e: options.exploded });
    setViewMode(options.defaultView);
    setAzimuth(options.azimuth);
    setExploded(options.exploded);
  }

  const containerRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const fullscreen = useFullscreen(containerRef);
  const panelWidth = fullscreen.active ? window.innerWidth : width;
  const panelHeight = fullscreen.active ? window.innerHeight : height;
  const docked = options.showSidebar && panelWidth >= SIDEBAR_MIN_PANEL_WIDTH;
  const sidebarWidth = panelWidth >= 1400 ? 380 : 330;
  // ancho del área de la escena (sin el panel lateral) para decidir qué controles caben
  const sceneWidth = panelWidth - (docked ? sidebarWidth + 8 : 0);
  const selectorCompact = sceneWidth < 900 || panelHeight < 420;
  const canvas = useElementSize(sceneRef);
  const canvasWidth = canvas.w || sceneWidth - (selectorCompact ? 64 : 156);
  // escena baja: la leyenda sube a la barra superior y la planta usa toda la altura
  const shortScene = canvas.h > 0 && canvas.h < 400;
  // escena diminuta: barra de herramientas reducida y título corto
  const tinyScene = canvasWidth < 640 || (canvas.h > 0 && canvas.h < 260);

  const statuses = useMemo(() => zoneStatuses(snapshot), [snapshot]);
  const defaultFloor = options.defaultFloor ?? 'auto';
  const floor: FloorKey =
    floorChoice ??
    (defaultFloor === 'auto'
      ? autoFloor(statuses, snapshot)
      : defaultFloor === 'all' || defaultFloor === 'roof'
        ? defaultFloor
        : Number(defaultFloor));
  const levelSummaries = useMemo(
    () => [
      roofSummary(snapshot, statuses),
      ...[...FLOORS].reverse().map((f) => floorSummary(f.level, snapshot, statuses)),
    ],
    [snapshot, statuses]
  );
  const buildingOcc = useMemo(() => {
    const o = occupancyOf(snapshot);
    return { people: o.known ? o.people : undefined, capacity: o.capacity };
  }, [snapshot]);
  const counts = useMemo(() => {
    const c: Record<Status, number> = { ok: 0, warning: 0, critical: 0, offline: 0 };
    ZONES.forEach((z) => c[statuses[z.id]]++);
    return c;
  }, [statuses]);
  const shownStatuses = useMemo(
    () =>
      statusFilter
        ? Object.fromEntries(ZONES.map((z) => [z.id, statuses[z.id] === statusFilter ? statuses[z.id] : 'offline']))
        : statuses,
    [statuses, statusFilter]
  ) as Record<string, Status>;
  const kpis = useMemo(
    () => buildKpis(snapshot, statuses, viewMode, params.limitKw),
    [snapshot, statuses, viewMode, params.limitKw]
  );
  // histórico de incidencias del día: se calcula después de pintar (la primera vez rehace el día entero, ≈ 0,5 s;
  // luego sólo añade la muestra nueva)
  const [incidents, setIncidents] = useState<Incident[]>();
  const alarmLog = snapshot.alarmLog;
  const alarmsNow = snapshot.alarms;
  useEffect(() => {
    const id = setTimeout(() => {
      setIncidents(
        options.demoMode ? simulateIncidents(now, sim, alarmsNow) : logIncidents(alarmLog ?? alarmsNow, alarmsNow)
      );
    }, 0);
    return () => clearTimeout(id);
  }, [options.demoMode, now, sim, alarmsNow, alarmLog]);
  const unacknowledged = useMemo(() => {
    const crit = snapshot.alarms.filter((a) => a.level === 'crit');
    if (!incidents) {
      return new Set(crit.map((a) => a.zone));
    }
    const open = new Map(incidents.filter((i) => i.active).map((i) => [i.key, i]));
    return new Set(
      crit
        .filter((a) => {
          const inc = open.get(`${a.zone}:${a.code}`);
          return !inc || !ackFor(inc, acks);
        })
        .map((a) => a.zone)
    );
  }, [snapshot.alarms, incidents, acks]);

  const iso: IsoConfig = useMemo(
    () => ({ azimuth, layout: exploded ? 'exploded' : 'stacked', scale: 10 }),
    [azimuth, exploded]
  );
  const floors = floor === 'all' || floor === 'roof' ? FLOORS.map((f) => f.level) : [floor];
  const legend = legendFor(viewMode, {
    dark: theme.isDark,
    statusColors,
    status: statuses,
    maxPowerDensity: MAX_POWER_DENSITY,
  });

  const onHover = useCallback(
    (zone: Zone, e: React.MouseEvent) => {
      const rect = sceneRef.current?.getBoundingClientRect();
      if (rect) {
        setHover({ id: zone.id, x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height });
      }
    },
    [setHover]
  );
  const onHoverUnit = useCallback(
    (unit: VrfUnit, e: React.MouseEvent) => {
      const rect = sceneRef.current?.getBoundingClientRect();
      if (rect) {
        setUnitHover({ id: unit.id, x: e.clientX - rect.left, y: e.clientY - rect.top, w: rect.width, h: rect.height });
      }
    },
    [setUnitHover]
  );
  const selectZone = (zoneId: string) => {
    setSelectedId(zoneId);
    const z = ZONE_BY_ID[zoneId];
    if (z && floor !== 'all' && floor !== z.floor) {
      setFloor(z.floor);
    }
  };

  /** Ejecuta uno o varios comandos del operador (simulador local o Node-RED). */
  const runCommands = async (input: Command | Command[]): Promise<CommandResult> => {
    const commands = Array.isArray(input) ? input : [input];
    const stamp = () => (options.demoMode ? simClock.stamp() : Date.now());
    const entries: LogEntry[] = [];
    let next = activeOverrides;
    let nextParams = params;
    let nextEvents = events;
    let nextOcc = activeOccupancy;
    let nextUnits = activeUnits;
    let nextSensors = activeSensors;
    const frozenAt = (zone: string) => {
      const z = snapshot.zones[zone];
      return z && Number.isFinite(z.temp) ? { temp: z.temp, rh: z.rh ?? 60, occupied: z.occupied } : undefined;
    };
    setBusy(true);
    setFeedback(undefined);
    for (const c of commands) {
      const problem = validateCommand(c);
      if (problem) {
        entries.push({ at: stamp(), ok: false, text: problem });
        continue;
      }
      try {
        if (!options.demoMode) {
          await sendToNodeRed(options.controlUrl, c, user);
        }
        next = applyLocal(next, c, stamp(), user);
        nextOcc = applyOccupancy(nextOcc, c, stamp(), user);
        nextUnits = applyUnits(nextUnits, c, stamp(), user);
        nextSensors = applySensors(nextSensors, c, stamp(), user, frozenAt);
        if (c.kind === 'params') {
          nextParams = { ...nextParams, ...c.params };
        }
        if (c.kind === 'event') {
          // se conservan las del día (su historia) y las guardadas; las de otros días sin guardar, no
          nextEvents = [...forgetUnsaved(nextEvents, localParts(stamp()).dayStart), c.event];
        }
        if (c.kind === 'event_stop') {
          const t = stamp();
          // se termina en el instante actual (queda en la historia para las tendencias)
          nextEvents = nextEvents
            .map((e) => ((c.id === '*' || e.id === c.id) && e.end > t ? { ...e, end: Math.max(e.start, t) } : e))
            .filter((e) => e.end > e.start);
        }
        entries.push({ at: stamp(), ok: true, text: describe(c) });
      } catch (err) {
        entries.push({
          at: stamp(),
          ok: false,
          text: `${describe(c)} — ${err instanceof Error ? err.message : String(err)}`,
        });
      }
    }
    setOverrides(next);
    setParams(nextParams);
    setEvents(nextEvents);
    setOccupancy(nextOcc);
    setUnits(nextUnits);
    setSensors(nextSensors);
    setLog((l) => [...entries.reverse(), ...l].slice(0, 30));
    const failed = entries.filter((e) => !e.ok);
    const result: CommandResult = {
      ok: entries.length - failed.length,
      failed: failed.length,
      errors: failed.map((e) => e.text),
    };
    setFeedback({ ...feedbackFor(result, !options.demoMode), at: Date.now() });
    setBusy(false);
    return result;
  };

  // curva de potencia del día (15 min): simulada en demostración, tendencia del medidor en vivo
  const dayStart = localParts(shownNow).dayStart;
  // en vivo la curva sale de la tendencia; en demostración sólo depende del día y de las opciones (antes se
  // recalculaba con cada tendencia, ~100 llamadas al modelo cada 200 s simulados)
  const liveHistory = options.demoMode ? undefined : history;
  const { dayCurve, paidCurve, pvCurve, lineCurves } = useMemo(() => {
    if (!options.demoMode) {
      const e = liveHistory?.EDIF;
      if (e?.simTimeMs?.length) {
        // curvas del día simulado, en horas simuladas (el reloj se puede mover o acelerar)
        const at = new Map(e.simTimeMs);
        const d = (s?: Array<[number, number]>) => toSimDay(s, at, dayStart);
        return {
          dayCurve: d(e.pTotal),
          paidCurve: e.pPv ? d(netCurve(e.pTotal ?? [], e.pPv)) : undefined,
          pvCurve: e.pPv ? d(e.pPv) : undefined,
          lineCurves: e.iL1 ? ([d(e.iL1), d(e.iL2), d(e.iL3)] as LineCurves) : undefined,
        };
      }
      return {
        // consumo total del edificio y, aparte, lo que se paga (consumo − paneles)
        dayCurve: (e?.pTotal ?? []) as Array<[number, number]>,
        paidCurve: e?.pPv ? netCurve(e?.pTotal ?? [], e.pPv) : undefined,
        pvCurve: e?.pPv as Array<[number, number]> | undefined,
        lineCurves: e?.iL1 ? ([e.iL1, e.iL2 ?? [], e.iL3 ?? []] as LineCurves) : undefined,
      };
    }
    const out: Array<[number, number]> = [];
    const paidOut: Array<[number, number]> = [];
    const pvOut: Array<[number, number]> = [];
    const lines: LineCurves = [[], [], []];
    for (let t = dayStart; t <= dayStart + 86_400_000; t += 900_000) {
      const k = instant(t, sim);
      out.push([t, k.pTotal]);
      paidOut.push([t, Math.max(0, k.pTotal - k.pPv)]);
      pvOut.push([t, k.pPv]);
      k.iLines.forEach((a, n) => lines[n].push([t, a]));
    }
    return {
      dayCurve: out,
      paidCurve: sim.pv ? paidOut : undefined,
      pvCurve: sim.pv ? pvOut : undefined,
      lineCurves: lines,
    };
  }, [options.demoMode, dayStart, sim, liveHistory]);
  const activeEventCount = shownEvents.filter((e) => e.start <= now && e.end > now).length;
  const selected = selectedId ? ZONE_BY_ID[selectedId] : undefined;
  const hovered = hover ? ZONE_BY_ID[hover.id] : undefined;
  const rotate = (dir: 1 | -1) => setAzimuth((a) => ((a + dir * 90 + 360) % 360) as Azimuth);

  const sidebar = selected ? (
    <ZoneDetail
      key={selected.id}
      zone={selected}
      state={snapshot.zones[selected.id]}
      status={statuses[selected.id]}
      history={history}
      alarms={snapshot.alarms}
      onClose={() => setSelectedId(undefined)}
      control={
        <>
          <ZoneControl
            key={`${selected.id}-${activeOverrides[selected.id]?.since ?? 0}-${activeOccupancy[selected.id]?.since ?? 0}`}
            zone={selected}
            state={snapshot.zones[selected.id]}
            override={activeOverrides[selected.id]}
            occupancy={activeOccupancy[selected.id]}
            canControl={permission.canControl}
            reason={permission.reason}
            busy={busy}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(undefined)}
            onCommand={runCommands}
          />
          <SensorControl
            key={`sensor-${selected.id}-${activeSensors[selected.id]?.since ?? 0}`}
            zone={selected}
            state={snapshot.zones[selected.id]}
            force={sensorForceOf(snapshot.zones[selected.id], activeSensors[selected.id])}
            local={activeSensors[selected.id]}
            canControl={permission.canControl}
            busy={busy}
            onCommand={runCommands}
          />
        </>
      }
    />
  ) : (
    <div className={styles.sideContent}>
      <SideTabs
        idPrefix={sideId}
        width={docked ? sidebarWidth - 26 : Math.min(380, canvasWidth - 16) - 66}
        active={sideTab}
        onChange={setSideTab}
        onClose={docked ? undefined : () => setOverlayOpen(false)}
        items={[
          { key: 'overview', label: 'Resumen', icon: 'apps' },
          {
            key: 'alarms',
            label: 'Alarmas',
            icon: 'bell',
            count: snapshot.alarms.length,
            countLabel: `${snapshot.alarms.length} alarmas activas`,
            tone: snapshot.alarms.some((a) => a.level === 'crit')
              ? 'error'
              : snapshot.alarms.some((a) => a.level === 'warn')
                ? 'warning'
                : 'neutral',
          },
          {
            key: 'control',
            label: 'Control',
            icon: 'sliders-v-alt',
            count: manual.size,
            countLabel: `${manual.size} zonas en manual`,
          },
          {
            key: 'controllers',
            label: 'Controladores',
            icon: 'cog',
            count: nControllers,
            countLabel: `${nControllers} controladores ajustados`,
          },
          {
            key: 'simulate',
            label: 'Simular',
            icon: 'flask',
            count: activeEventCount,
            countLabel: `${activeEventCount} simulaciones en curso`,
            tone: activeEventCount ? 'warning' : 'neutral',
          },
        ]}
      />
      <div
        role="tabpanel"
        id={panelId(sideId, sideTab)}
        aria-labelledby={tabId(sideId, sideTab)}
        className={styles.sidePanel}
      >
        {sideTab === 'overview' ? (
          <OverviewPanel
            snapshot={snapshot}
            statuses={statuses}
            statusColors={statusColors}
            limitKw={params.limitKw}
            dayCurve={dayCurve}
            paidCurve={pvVisible ? paidCurve : undefined}
            pvCurve={pvVisible ? pvCurve : undefined}
            lineCurves={lineCurves}
            now={shownNow}
            onSelectZone={selectZone}
            meter={<MeterCard meter={snapshot.meter} ems={snapshot.ems} limitKw={params.limitKw} history={history} />}
          />
        ) : sideTab === 'simulate' ? (
          <SimulatePanel
            now={now}
            snapshot={snapshot}
            sim={sim}
            events={shownEvents}
            demoIncidents={demoIncidents}
            canControl={permission.canControl}
            reason={permission.reason}
            live={!options.demoMode}
            onCommand={runCommands}
            onDemoIncidents={setDemoIncidents}
            dayStart={simDay}
            onSaveDay={saveDay}
            onDeleteDay={deleteDay}
          />
        ) : sideTab === 'controllers' ? (
          <ControllersPanel
            snapshot={snapshot}
            now={now}
            units={activeUnits}
            sensors={activeSensors}
            canControl={permission.canControl}
            reason={permission.reason}
            busy={busy}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(undefined)}
            live={!options.demoMode}
            onCommand={runCommands}
            onSelectZone={selectZone}
          />
        ) : sideTab === 'control' ? (
          <BuildingControl
            params={params}
            overrides={activeOverrides}
            occupancy={activeOccupancy}
            log={log}
            snapshot={snapshot}
            now={now}
            canControl={permission.canControl}
            reason={permission.reason}
            busy={busy}
            feedback={feedback}
            onDismissFeedback={() => setFeedback(undefined)}
            live={!options.demoMode}
            onCommand={runCommands}
            onSelectZone={selectZone}
          />
        ) : sideTab === 'alarms' ? (
          <AlarmList
            incidents={incidents}
            acks={acks}
            now={now}
            live={!options.demoMode}
            onSelectZone={selectZone}
            onAcknowledge={(inc, note) => acknowledge([inc], note)}
            onAcknowledgeAll={(list) => acknowledge(list)}
          />
        ) : (
          <MeterCard meter={snapshot.meter} ems={snapshot.ems} limitKw={params.limitKw} history={history} />
        )}
      </div>
    </div>
  );

  const timeLabel = new Date(now).toLocaleTimeString('es-PA', {
    timeZone: 'America/Panama',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  const dr = snapshot.ems?.drActive;

  return (
    <div
      className={cx(styles.wrapper, fullscreen.active && styles.fullscreen)}
      style={fullscreen.active ? undefined : { width, height }}
      ref={containerRef}
      data-testid="ems-panel"
    >
      {options.showSummary && (
        <Header
          title={BUILDING.name}
          subtitle={`${ZONES.length} zonas · ${FLOORS.length} plantas${pvVisible ? ' · FV' : ''}${options.demoMode && controller === 'baseline' ? ' · línea base E+' : ''}${options.showTimeBar === false ? ` · ${timeLabel}` : ''}${dr ? ' · DR activo' : ''}${manual.size ? ` · ${manual.size} en manual` : ''}`}
          demoMode={options.demoMode}
          syncState={syncState}
          kpis={kpis}
          showKpis={panelWidth >= 480 && panelHeight >= 340}
          compact={panelWidth < 1200}
          dense={panelHeight < 640}
          tiny={panelWidth < 760 || panelHeight < 460}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />
      )}

      {options.showTimeBar !== false && (
        <TimeBar
          now={shownNow}
          clock={barClock}
          live={!options.demoMode}
          compact={panelWidth < 1100}
          dense={panelHeight < 640 || panelWidth < 760}
          onTime={clockHandlers.onTime}
          onSpeed={clockHandlers.onSpeed}
          onTogglePlay={clockHandlers.onTogglePlay}
          onLive={clockHandlers.onLive}
          smooth={animate && !reducedMotion}
          pending={clockPending}
          readOnly={!options.demoMode && !permission.canControl}
        />
      )}

      <div className={styles.body}>
        <div className={styles.scene}>
          {panelHeight >= 300 && (
            <FloorSelector
              levels={levelSummaries}
              value={floor}
              onChange={(v) => setFloor(v)}
              statusColors={statusColors}
              compact={selectorCompact}
              pv={pvVisible}
              building={buildingOcc}
            />
          )}
          <div className={styles.canvas} ref={sceneRef}>
            <Building3D
              idPrefix={`ems-${id}`}
              snapshot={snapshot}
              statuses={shownStatuses}
              statusColors={statusColors}
              viewMode={viewMode}
              iso={iso}
              floors={floors}
              roofOnly={floor === 'roof'}
              selectedId={selectedId}
              hoveredId={hover?.id}
              unacknowledged={unacknowledged}
              manual={manual}
              animate={animate}
              onHover={onHover}
              onLeave={() => setHover(undefined)}
              onSelect={(z) => setSelectedId((cur) => (cur === z.id ? undefined : z.id))}
              hoveredUnit={unitHover?.id}
              onHoverUnit={onHoverUnit}
              onLeaveUnit={() => setUnitHover(undefined)}
              pv={pvVisible}
              insets={{
                top: tinyScene ? 20 : 56,
                right: 8,
                bottom: (emergencyMessage(snapshot, shownEvents, now) ? 66 : 0) + (shortScene ? 8 : 46),
                left: 8,
              }}
              onSelectFloor={(k) => setFloor(k)}
            />

            <div className={styles.topLeft} style={{ right: shortScene ? (docked ? 260 : 330) : 200 }}>
              <div className={cx(styles.toolbar, tinyScene && styles.toolbarTiny)}>
                <IconButton
                  name={fullscreen.active ? 'compress-arrows' : 'expand-arrows-alt'}
                  tooltip={fullscreen.active ? 'Salir de pantalla completa (Esc)' : 'Pantalla completa'}
                  onClick={fullscreen.toggle}
                />
                <IconButton
                  name="history-alt"
                  tooltip="Girar a la izquierda"
                  onClick={() => rotate(-1)}
                  data-testid="ems-rotate-left"
                />
                <IconButton
                  name="sync"
                  tooltip="Girar a la derecha"
                  onClick={() => rotate(1)}
                  data-testid="ems-rotate-right"
                />
                <IconButton
                  name={exploded ? 'gf-layout-simple' : 'layer-group'}
                  tooltip={
                    floor === 'all'
                      ? exploded
                        ? 'Volumen compacto (plantas unidas)'
                        : 'Separar las plantas'
                      : exploded
                        ? 'Vista exterior de la planta'
                        : 'Vista interior de la planta'
                  }
                  onClick={() => setExploded((e) => !e)}
                  data-testid="ems-explode"
                />
                {!tinyScene && (
                  <IconButton
                    name={animate ? 'pause' : 'play'}
                    tooltip={animate ? 'Pausar animaciones' : 'Reanudar animaciones'}
                    onClick={() => setAnimate((a) => !a)}
                    data-testid="ems-animate"
                  />
                )}
                {!tinyScene && (
                  <IconButton
                    name="question-circle"
                    tooltip="Cómo usar el panel"
                    onClick={() => setHelp(true)}
                    data-testid="ems-help-button"
                  />
                )}
              </div>
              <div className={styles.sceneTitle} data-testid="ems-scene-title">
                {(() => {
                  const sm = floor === 'all' ? undefined : levelSummaries.find((l) => l.key === floor);
                  if (!sm) {
                    return (
                      <>
                        <span className={styles.titleMain}>Edificio</span>
                        {!tinyScene && (
                          <span className={styles.titleSub}>
                            {FLOORS.length} plantas + azotea · consumo {fmt(snapshot.meter?.pTotal, 1, 'kW')}
                          </span>
                        )}
                      </>
                    );
                  }
                  return (
                    <>
                      <span className={styles.titleDot} style={{ background: statusColors[sm.status] }} />
                      <span className={styles.titleMain}>
                        {sm.key === 'roof' ? 'Azotea' : tinyScene ? sm.short : `${sm.short} · ${sm.name}`}
                      </span>
                      {canvasWidth >= 860 && (
                        <span className={styles.titleSub}>
                          {sm.key === 'roof'
                            ? `${VRF_UNITS.length} VRF · ${sm.kw.toFixed(1)} kW${pvVisible && sm.pv !== undefined ? ` · FV ${sm.pv.toFixed(1)} kW` : ''}`
                            : `${sm.zones} zonas · ${sm.temp === undefined ? '—' : `${sm.temp.toFixed(1)} °C`} · ${sm.kw.toFixed(1)} kW`}
                        </span>
                      )}
                    </>
                  );
                })()}
              </div>
            </div>

            <EmergencyBanner
              snapshot={snapshot}
              events={shownEvents}
              now={now}
              canStop={permission.canControl}
              onShow={() => {
                setSelectedId(undefined);
                setSideTab(snapshot.alarms.length ? 'alarms' : 'simulate');
                setOverlayOpen(true);
              }}
              onStop={() => runCommands({ kind: 'event_stop', id: '*' })}
            />
            {help && <HelpOverlay onClose={() => setHelp(false)} />}
            {!shortScene && (
              <Legend
                spec={legend}
                counts={counts}
                statusFilter={statusFilter}
                onStatusFilter={setStatusFilter}
                compact={canvasWidth < 760}
              />
            )}

            <div className={styles.topRight}>
              {shortScene && (
                <Legend
                  spec={legend}
                  counts={counts}
                  statusFilter={statusFilter}
                  onStatusFilter={setStatusFilter}
                  compact
                  inline
                />
              )}
              {!docked && !selected && (
                <Button
                  size="sm"
                  variant={snapshot.alarms.some((a) => a.level !== 'info') ? 'destructive' : 'secondary'}
                  icon="bell"
                  onClick={() => setOverlayOpen((o) => !o)}
                >
                  Alarmas {snapshot.alarms.length}
                </Button>
              )}
              {canvasWidth >= 720 && !shortScene && (
                <SceneCompass
                  azimuth={azimuth}
                  time={shownNow}
                  irradiance={snapshot.meter?.irr}
                  tExt={snapshot.meter?.tExt}
                />
              )}
            </div>
            {!docked && (selected || overlayOpen) && <aside className={styles.overlay}>{sidebar}</aside>}
            {unitHover && (
              <VrfTooltip
                unit={VRF_UNITS.find((u) => u.id === unitHover.id)!}
                snapshot={snapshot}
                x={unitHover.x}
                y={unitHover.y}
                containerWidth={unitHover.w}
                containerHeight={unitHover.h}
              />
            )}
            {hovered && hover && (
              <ZoneTooltip
                zone={hovered}
                state={snapshot.zones[hovered.id]}
                status={statuses[hovered.id]}
                x={hover.x}
                y={hover.y}
                containerWidth={hover.w}
                containerHeight={hover.h}
              />
            )}
          </div>
        </div>
        {docked && (
          <aside className={styles.sidebar} style={{ width: sidebarWidth }}>
            {sidebar}
          </aside>
        )}
      </div>
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  wrapper: css`
    display: flex;
    flex-direction: column;
    position: relative;
    overflow: hidden;
  `,
  fullscreen: css`
    width: 100vw;
    height: 100vh;
    padding: ${theme.spacing(2)};
    background: ${theme.colors.background.canvas};
  `,
  body: css`
    display: flex;
    flex: 1;
    min-height: 0;
    gap: ${theme.spacing(1)};
  `,
  scene: css`
    display: flex;
    flex: 1;
    min-width: 0;
    border: 1px solid ${theme.colors.border.weak};
    border-radius: ${theme.shape.radius.default};
    overflow: hidden;
    background: ${theme.colors.background.secondary};
  `,
  canvas: css`
    position: relative;
    flex: 1;
    min-width: 0;
    min-height: 0;
  `,
  topLeft: css`
    position: absolute;
    top: ${theme.spacing(1)};
    left: ${theme.spacing(1)};
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1.5)};
    pointer-events: none;
    z-index: 2;
    & > * {
      pointer-events: auto;
    }
  `,
  toolbar: css`
    display: flex;
    align-items: center;
    gap: ${theme.spacing(0.5)};
    height: 40px;
    padding: ${theme.spacing(0, 0.75)};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.weak};
    box-shadow: ${theme.shadows.z1};
    flex-shrink: 0;
  `,
  toolbarTiny: css`
    height: 32px;
    gap: 2px;
    padding: ${theme.spacing(0, 0.5)};
  `,
  sceneTitle: css`
    display: flex;
    align-items: baseline;
    gap: ${theme.spacing(1)};
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    pointer-events: none !important;
  `,
  titleDot: css`
    align-self: center;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    flex-shrink: 0;
  `,
  titleMain: css`
    font-size: ${theme.typography.h3.fontSize};
    font-weight: ${theme.typography.fontWeightBold};
    color: ${theme.colors.text.primary};
    line-height: 1.1;
  `,
  titleSub: css`
    font-size: ${theme.typography.body.fontSize};
    color: ${theme.colors.text.secondary};
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    text-overflow: ellipsis;
  `,
  topRight: css`
    position: absolute;
    top: ${theme.spacing(1)};
    right: ${theme.spacing(1)};
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
    z-index: 2;
  `,
  sidebar: css`
    width: 380px;
    flex-shrink: 0;
    overflow-y: auto;
    padding: ${theme.spacing(1.5)};
    border: 1px solid ${theme.colors.border.weak};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.primary};
  `,
  overlay: css`
    position: absolute;
    top: ${theme.spacing(1)};
    right: ${theme.spacing(1)};
    bottom: ${theme.spacing(1)};
    width: min(380px, calc(100% - ${theme.spacing(2)}));
    overflow-y: auto;
    padding: ${theme.spacing(1.5)};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.primary};
    border: 1px solid ${theme.colors.border.weak};
    box-shadow: ${theme.shadows.z3};
    z-index: 3;
  `,
  sideContent: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
  `,
  sidePanel: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
    min-width: 0;
  `,
});
