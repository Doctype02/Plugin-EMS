/**
 * Motor de la simulación de demostración en el servidor (servicio `ems-demo`).
 *
 * Es el mismo simulador que dibuja el panel 3D en modo demostración (src/building/simulator.ts), con el mismo
 * estado que elige el operador en el panel (reloj, velocidad, eventos, controles manuales, personas, ajustes de
 * unidades y sensores). Así lo que se ve en el 3D es exactamente lo que se guarda en InfluxDB y lo que muestran
 * «Tiempo real» y los demás dashboards. El estado se guarda en disco: sobrevive a recargas y reinicios.
 *
 *   GET  /ems/demo  → estado actual (para que el panel arranque donde se quedó, en cualquier navegador)
 *   POST /ems/demo  → nuevo estado desde el panel
 *
 * Variables: INFLUX_URL, INFLUX_TOKEN, INFLUX_ORG, INFLUX_BUCKET, EMS_EDIFICIO, EMS_DEMO_PUERTO (1881),
 * EMS_DEMO_HOST (127.0.0.1), EMS_DEMO_ESTADO (/var/lib/ems/demo.json).
 */
import * as fs from 'fs';
import * as http from 'http';
import * as path from 'path';
import { ClockState, initialClock, simNow } from '../src/building/clock';
import { HVAC_SYSTEMS, ZONES, ZONE_BY_ID } from '../src/building/model';
import { EVENTS } from '../src/building/events';
import { SimOptions, simulate } from '../src/building/simulator';
import type { EmsAlarm, Snapshot } from '../src/building/telemetry';

const ENV = process.env;
const BUCKET = ENV.INFLUX_BUCKET || 'ems';
const ORG = ENV.INFLUX_ORG || 'utp';
const EDIF = ENV.EMS_EDIFICIO || 'edificio1';
const PORT = Number(ENV.EMS_DEMO_PUERTO || 1881);
const HOST = ENV.EMS_DEMO_HOST || '127.0.0.1';
const STATE_FILE = ENV.EMS_DEMO_ESTADO || '/var/lib/ems/demo.json';
const MIN = 60_000;

export interface DemoState {
  clock: ClockState;
  opts: SimOptions;
  updatedAt: number;
  user?: string;
}

export function defaultState(now = Date.now()): DemoState {
  return { clock: initialClock(now, 1), opts: { limitKw: 170, pv: true, demoIncidents: false }, updatedAt: 0 };
}

// --------------------------------------------------------------------------- estado (JSON sin Infinity)
const INF = '__inf__';
export function toJson(s: DemoState): string {
  return JSON.stringify(s, (_k, v) => (v === Infinity ? INF : v));
}
export function fromJson(text: string): DemoState {
  const d = JSON.parse(text, (_k, v) => (v === INF ? Infinity : v));
  if (!d?.clock || !d?.opts) {
    throw new Error('estado inválido');
  }
  return d as DemoState;
}

function load(): DemoState {
  try {
    return fromJson(fs.readFileSync(STATE_FILE, 'utf8'));
  } catch {
    return defaultState();
  }
}
function save(s: DemoState) {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
    fs.writeFileSync(`${STATE_FILE}.tmp`, toJson(s));
    fs.renameSync(`${STATE_FILE}.tmp`, STATE_FILE);
  } catch (e) {
    console.error('[demo] no se pudo guardar el estado:', e);
  }
}

// --------------------------------------------------------------------------- protocolo de línea de InfluxDB
const esc = (v: string) => v.replace(/([,= ])/g, '\\$1');
function line(meas: string, tags: Record<string, string>, fields: Record<string, unknown>, tsSec: number): string {
  const tg = Object.entries({ edificio: EDIF, escenario: 'live', ...tags })
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${esc(String(v))}`)
    .join(',');
  const fl = Object.entries(fields)
    .filter(([, v]) => v !== undefined && v !== null && !(typeof v === 'number' && !Number.isFinite(v)))
    .map(([k, v]) =>
      typeof v === 'string'
        ? `${k}="${v.replace(/(["\\])/g, '\\$1')}"`
        : typeof v === 'boolean'
          ? `${k}=${v ? 1 : 0}i` // como el gemelo: los sí/no se guardan como enteros
          : `${k}=${Number(v)}`
    )
    .join(',');
  return fl ? `${meas},${tg} ${fl} ${tsSec}` : '';
}

const POWER_CODE: Record<string, number> = { red: 1, generador: 2, ups: 3, sin_energia: 0 };
const local = (t: number) => new Date(t - 5 * 3_600_000).toISOString();

/** Escenario de los datos de la simulación: fechados con la hora SIMULADA (los dashboards muestran ese día). */
export const SIM = { escenario: 'sim' };

/**
 * Instantánea del simulador → líneas de InfluxDB con los campos del contrato (docs/CONTRATO.md §3), fechadas con
 * la hora simulada `tsSec` y en el escenario `sim`.
 */
export function dataLines(snap: Snapshot, tsSec: number): string[] {
  const out: string[] = [];
  const m = snap.meter;
  if (m) {
    out.push(
      line(
        'medidor',
        SIM,
        {
          p_total_kw: m.pTotal,
          p_critica_kw: m.pCritical,
          p_no_critica_kw: m.pNonCritical,
          p_hvac_kw: m.pHvac,
          p_luces_kw: m.pLights,
          p_equipos_kw: m.pPlugs,
          p_fija_kw: m.pFixed,
          q_kvar: m.q,
          s_kva: m.s,
          fp: m.pf,
          v_ll: m.vll,
          i_a: m.i,
          e_kwh: m.eKwh,
          demanda_15min_kw: m.demand15,
          t_ext_c: m.tExt,
          hr_pct: m.rh,
          irr_wm2: m.irr,
          precio_usd_kwh: m.price,
          p_fv_kw: m.pPv,
          p_red_kw: m.pGrid,
          e_fv_kwh: m.ePv,
          red_ok: m.gridOk !== false,
          ups_kw: m.upsKw,
          ups_min: m.upsMinutes,
          ups_kva: m.upsKva,
          ups_carga_pct: m.upsLoadPct,
          p_pico_kw: m.pTotal,
          i_l1_a: m.iL1,
          i_l2_a: m.iL2,
          i_l3_a: m.iL3,
          v_l1_v: m.vL1,
          v_l2_v: m.vL2,
          v_l3_v: m.vL3,
          p_l1_kw: m.pL1,
          p_l2_kw: m.pL2,
          p_l3_kw: m.pL3,
          desbalance_pct: m.unbalancePct,
          modo_energia_cod: POWER_CODE[m.powerMode ?? 'red'],
          p_gen_kw: m.pGen,
          gen_carga_pct: m.genLoadPct,
          s_gen_kva: m.sGenKva,
          gen_carga_kva_pct: m.genLoadKvaPct,
          gen_fp: m.genPf,
          transferencia_cod: m.transferCode,
          gen_estado_cod: m.genStateCode,
          gen_arranque_restante_s: m.genStartLeftS,
          gen_combustible_l: m.genFuelL,
          gen_combustible_pct: m.genFuelPct,
          gen_autonomia_h: m.genAutonomyH,
          p_fv_recortada_kw: m.pPvCurtailed,
        },
        tsSec
      )
    );
  }
  for (const z of ZONES) {
    const s = snap.zones[z.id];
    if (!s) {
      continue;
    }
    out.push(
      line(
        'zona',
        { ...SIM, zona: z.id, nombre: z.name, tipo: z.type, critica: z.critical ? 'si' : 'no' },
        {
          temp_c: s.temp,
          setpoint_c: s.setpoint,
          ocupantes: s.occupants,
          ocupado: s.occupied,
          lux: s.lux,
          luces_nivel: s.lights,
          equipos_nivel: s.plugs,
          hvac_on: s.hvacOn,
          hvac_enable: s.hvacEnable,
          p_luces_kw: s.pLights,
          p_equipos_kw: s.pPlugs,
          p_hvac_kw: s.pHvac,
          p_total_kw: s.pTotal,
          temp_real_c: s.tempReal ?? s.temp,
          hr_pct: s.rh,
          hr_real_pct: s.rhReal ?? s.rh,
          ocupado_real: s.occupiedReal ?? s.occupied,
          sensor_forzado: !!s.sensorForce,
        },
        tsSec
      )
    );
  }
  for (const u of HVAC_SYSTEMS) {
    const st = snap.units?.[u.id];
    if (!st) {
      continue;
    }
    out.push(
      line(
        'unidad',
        { ...SIM, unidad: u.id, tipo: u.id.startsWith('PTAC') ? 'ptac' : 'vrf' },
        {
          p_kw: st.pKw,
          q_frio_kw: st.qKw,
          carga_pct: st.loadPct,
          cop: st.cop,
          modo: st.mode,
          encendido: st.on,
          capacidad_pct: st.capPct,
          setpoint_c: st.setpoint,
          cop_factor: st.copFactor,
          forzado: st.forced,
          restante_min: st.remainingMin ?? -1,
          falla: st.fault,
          sin_energia: !!st.noPower,
        },
        tsSec
      )
    );
  }
  const e = snap.ems;
  if (e) {
    out.push(
      line(
        'ems',
        { ...SIM, modo: e.mode },
        {
          dr_activo: e.drActive,
          dr_etapa: e.drStage,
          limite_kw: e.limitKw,
          n_alarmas: e.nAlarms,
          latencia_ms: e.latencyMs,
        },
        tsSec
      )
    );
  }
  return out.filter(Boolean);
}

/**
 * Reloj de la simulación (escenario live, hora real): qué día, hora y velocidad se simulan. Los dashboards lo leen
 * para saber qué día mostrar.
 */
export function clockLine(tSim: number, clock: ClockState, wallSec: number): string {
  return line(
    'reloj',
    {},
    { t_sim_ms: Math.round(tSim), velocidad: clock.playing ? clock.speed : 0, dia_simulado: local(tSim).slice(0, 10) },
    wallSec
  );
}

/** Lo que eligió el operador y sigue vigente (medida `simulacion`, la tabla de «Tiempo real»). */
export function selectionLines(t: number, opts: SimOptions, clock: ClockState, tsSec: number): string[] {
  const rows: Array<{ tipo: string; id: string; f: Record<string, unknown> }> = [];
  const left = (until: number) => (Number.isFinite(until) ? Math.max(0, (until - t) / MIN) : -1);
  const desfase = Math.abs(simNow(clock, Date.now()) - Date.now()) > 15 * MIN;
  if (desfase || clock.speed !== 1 || !clock.playing) {
    const d = local(t);
    rows.push({
      tipo: 'dia',
      id: 'dia-simulado',
      f: {
        clase: 'dia_simulado',
        objetivo: 'edificio',
        detalle: `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)} ${d.slice(11, 16)}${clock.speed !== 1 ? ` · ×${clock.speed}` : ''}${clock.playing ? '' : ' · en pausa'}`,
        restante_min: -1,
      },
    });
  }
  for (const ev of opts.events ?? []) {
    if (ev.start <= t && ev.end > t) {
      rows.push({
        tipo: 'evento',
        id: ev.id,
        f: {
          clase: ev.kind,
          objetivo: ev.zone ?? ev.unit ?? 'edificio',
          detalle: EVENTS[ev.kind]?.label ?? ev.kind,
          restante_min: left(ev.end),
          transcurrido_min: (t - ev.start) / MIN,
          intensidad: ev.intensity,
        },
      });
    }
  }
  for (const [zone, o] of Object.entries(opts.overrides ?? {})) {
    if (o.since <= t && o.until > t) {
      const parts = [
        o.setpoint !== undefined ? `consigna ${o.setpoint} °C` : '',
        o.hvac ? `aire ${o.hvac === 'on' ? 'encendido' : 'apagado'}` : '',
        o.lights !== undefined ? `luces ${Math.round(o.lights * 100)} %` : '',
        o.plugs !== undefined ? `enchufes ${Math.round(o.plugs * 100)} %` : '',
      ].filter(Boolean);
      rows.push({
        tipo: 'manual',
        id: `manual-${zone}`,
        f: { clase: 'manual', objetivo: zone, detalle: parts.join(', '), restante_min: left(o.until), usuario: o.user },
      });
    }
  }
  for (const [zone, o] of Object.entries(opts.occupancy ?? {})) {
    if (o.since <= t && o.until > t) {
      rows.push({
        tipo: 'ocupacion',
        id: `ocupacion-${zone}`,
        f: {
          clase: 'ocupacion',
          objetivo: zone === '*' ? 'edificio' : zone,
          detalle: zone === '*' ? `${o.pct} % del horario` : `${o.people} personas`,
          restante_min: left(o.until),
          personas: o.people,
          porcentaje: o.pct,
          usuario: o.user,
        },
      });
    }
  }
  for (const [unit, a] of Object.entries(opts.units ?? {})) {
    if (a.since <= t && a.until > t) {
      rows.push({
        tipo: 'unidad',
        id: `unidad-${unit}`,
        f: {
          clase: 'ajuste_unidad',
          objetivo: unit,
          detalle: 'ajuste manual',
          restante_min: left(a.until),
          usuario: a.user,
        },
      });
    }
  }
  for (const [zone, s] of Object.entries(opts.sensors ?? {})) {
    if (s.since <= t && s.until > t) {
      rows.push({
        tipo: 'sensor',
        id: `sensor-${zone}`,
        f: {
          clase: 'sensor_forzado',
          objetivo: zone,
          detalle: 'sensor forzado',
          restante_min: left(s.until),
          usuario: s.user,
        },
      });
    }
  }
  return [
    line('simulacion', { tipo: 'resumen' }, { n_activas: rows.length }, tsSec),
    ...rows.map((r) => line('simulacion', { tipo: r.tipo, id: r.id }, { usuario: '', ...r.f }, tsSec)),
  ];
}

/** Alarmas nuevas (flanco): se escriben una vez al aparecer. */
export function alarmLines(alarms: EmsAlarm[], seen: Set<string>, tsSec: number): string[] {
  const out: string[] = [];
  const now = new Set<string>();
  for (const a of alarms) {
    const k = `${a.zone}:${a.code}`;
    now.add(k);
    if (!seen.has(k)) {
      out.push(
        line(
          'alarma',
          { ...SIM, nivel: a.level, codigo: a.code, zona: a.zone },
          { mensaje: a.message, valor: a.value ?? 0 },
          tsSec
        )
      );
    }
  }
  seen.clear();
  now.forEach((k) => seen.add(k));
  return out.filter(Boolean);
}

async function write(lines: string[]) {
  if (!ENV.INFLUX_URL || !lines.length) {
    return;
  }
  const url = `${ENV.INFLUX_URL}/api/v2/write?org=${encodeURIComponent(ORG)}&bucket=${encodeURIComponent(BUCKET)}&precision=s`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Token ${ENV.INFLUX_TOKEN ?? ''}`, 'Content-Type': 'text/plain; charset=utf-8' },
    body: lines.join('\n'),
  });
  if (!res.ok) {
    console.error('[demo] InfluxDB', res.status, (await res.text()).slice(0, 200));
  }
}

/** Inicio del día (00:00 de Panamá) de un instante. */
export function dayStart(t: number): number {
  const off = 5 * 3_600_000; // Panamá = UTC−5, sin horario de verano
  return Math.floor((t - off) / 86_400_000) * 86_400_000 + off;
}

/**
 * Opciones del día planificado: lo que el operador eligió (límite, setpoints, ocupación, unidades, FV) sin las
 * fallas ni los eventos simulados (corte, incendio, falla de VRF, sensores forzados, incidentes de demostración).
 * Un pronóstico no conoce una falla que todavía no ocurrió, y la línea base tampoco debe cambiar por ella: así se
 * ve contra qué se compara el consumo real durante la falla.
 */
export function plannedOptions(opts: SimOptions): SimOptions {
  const { events: _e, sensors: _s, ...rest } = opts;
  return { ...rest, demoIncidents: false };
}

/**
 * Curvas del día completo (00:00–24:00, cada 15 min) para «Tiempo real»: la línea base (el mismo día sin EMS) y
 * la pronosticada con EMS (con lo que el operador eligió, sin fallas ni eventos: ver `plannedOptions`). Sólo el
 * medidor, en los escenarios `sim_base` y `sim_pron`.
 */
export function referenceLines(t: number, opts: SimOptions): string[] {
  const d0 = dayStart(t);
  const out: string[] = [];
  const plan = plannedOptions(opts);
  const base: SimOptions = { ...plan, controller: 'baseline' };
  // estándar de medición: intervalos de 15 min (como el medidor de la distribuidora). Cada punto es el promedio de los
  // 3 pasos de 5 min del intervalo, para el medidor y para los paneles; la red se calcula sobre esos promedios.
  for (let k = d0; k < d0 + 86_400_000; k += 15 * MIN) {
    const ts = Math.floor(k / 1000);
    for (const [esc, o] of [
      ['sim_base', base],
      ['sim_pron', plan],
    ] as const) {
      const ms = [0, 5, 10].map((dm) => simulate(k + dm * MIN, o, true).meter).filter((m) => m !== undefined);
      if (!ms.length) {
        continue;
      }
      const prom = (f: (m: (typeof ms)[number]) => number | undefined) =>
        ms.reduce((a, m) => a + (f(m) ?? 0), 0) / ms.length;
      const conFv = ms.some((m) => m!.pPv !== undefined);
      const total = prom((m) => m!.pTotal);
      const fv = conFv ? prom((m) => m!.pPv) : undefined;
      out.push(
        line(
          'medidor',
          { escenario: esc },
          {
            p_total_kw: total,
            p_red_kw: fv !== undefined ? Math.max(0, total - fv) : total,
            p_fv_kw: fv,
            p_hvac_kw: prom((m) => m!.pHvac),
            p_luces_kw: prom((m) => m!.pLights),
            p_equipos_kw: prom((m) => m!.pPlugs + m!.pFixed),
            precio_usd_kwh: prom((m) => m!.price),
            irr_wm2: prom((m) => m!.irr),
          },
          ts
        )
      );
    }
  }
  return out;
}

/** El día simulado desde las 00:00 hasta `t`, cada 5 min (el simulador es determinista: mismo instante, mismo dato). */
export function dayLines(t: number, opts: SimOptions): string[] {
  const d0 = dayStart(t);
  const out: string[] = [];
  const seen = new Set<string>();
  for (let k = d0; k <= t; k += 5 * MIN) {
    const snap = simulate(k, opts, true);
    out.push(...dataLines(snap, Math.floor(k / 1000)), ...alarmLines(snap.alarms, seen, Math.floor(k / 1000)));
  }
  return out;
}

async function deleteSim(fromMs: number, toMs: number) {
  if (!ENV.INFLUX_URL || toMs <= fromMs) {
    return;
  }
  const url = `${ENV.INFLUX_URL}/api/v2/delete?org=${encodeURIComponent(ORG)}&bucket=${encodeURIComponent(BUCKET)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Token ${ENV.INFLUX_TOKEN ?? ''}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      start: new Date(fromMs).toISOString(),
      stop: new Date(toMs).toISOString(),
      predicate: 'escenario="sim"',
    }),
  });
  if (!res.ok) {
    console.error('[demo] borrado', res.status, (await res.text()).slice(0, 200));
  }
}

/** Cada cuánto se escribe (ms reales): ≈ 5 min simulados, entre 1 s y 60 s. */
export function writeEveryMs(clock: ClockState): number {
  if (!clock.playing) {
    return 30_000;
  }
  return Math.min(60_000, Math.max(1_000, 300_000 / clock.speed));
}

// --------------------------------------------------------------------------- servicio
export function main() {
  let state = load();
  const seen = new Set<string>();
  let lastWall = 0;
  let lastSim = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let rebuild = true;

  // los pasos se ejecutan en cadena, de uno en uno: si llega un cambio mientras se escribe el anterior, se aplica
  // después (si no, una escritura vieja podría terminar tras el borrado del cambio nuevo y dejar datos de más)
  let chain: Promise<void> = Promise.resolve();
  const step = async () => {
    clearTimeout(timer);
    try {
      const t = simNow(state.clock, Date.now());
      let wall = Math.floor(Date.now() / 1000);
      wall = wall <= lastWall ? lastWall + 1 : wall;
      lastWall = wall;
      const lines: string[] = [];
      if (rebuild) {
        // el operador cambió algo: se rehace el día simulado completo (hasta la hora simulada) y se borra lo que
        // quedara de un estado anterior más adelante en ese día
        rebuild = false;
        const t1 = Date.now();
        await deleteSim(t + 1000, dayStart(t) + 86_400_000);
        lines.push(...dayLines(t, state.opts), ...referenceLines(t, state.opts));
        console.log(
          `[demo] día rehecho hasta ${new Date(t - 5 * 3_600_000).toISOString().slice(0, 16)} (${lines.length} líneas, ${Date.now() - t1} ms)`
        );
        seen.clear();
      } else {
        const snap = simulate(t, state.opts);
        let ts = Math.floor(t / 1000);
        ts = ts <= lastSim ? lastSim + 1 : ts;
        lines.push(...dataLines(snap, ts), ...alarmLines(snap.alarms, seen, ts));
      }
      lastSim = Math.floor(t / 1000);
      lines.push(clockLine(t, state.clock, wall), ...selectionLines(t, state.opts, state.clock, wall));
      await write(lines.filter(Boolean));
    } catch (e) {
      console.error('[demo] paso fallido:', e);
    }
    clearTimeout(timer);
    timer = setTimeout(() => void tick(), writeEveryMs(state.clock));
  };
  const tick = (): Promise<void> => (chain = chain.then(step, step));

  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') {
      res.writeHead(204).end();
      return;
    }
    if (!req.url?.startsWith('/ems/demo')) {
      res.writeHead(404).end();
      return;
    }
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(toJson(state));
      return;
    }
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (c) => (body += c));
      req.on('end', () => {
        try {
          const next = fromJson(body);
          state = { ...next, updatedAt: Date.now() };
          save(state);
          rebuild = true;
          // se responde cuando el día simulado ya está escrito: el aviso del panel a «Tiempo real» llega con los
          // datos listos
          const at = state.updatedAt;
          void tick().then(() =>
            res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, updatedAt: at }))
          );
        } catch (e) {
          res
            .writeHead(400, { 'Content-Type': 'application/json' })
            .end(JSON.stringify({ ok: false, mensaje: String(e) }));
        }
      });
      return;
    }
    res.writeHead(405).end();
  });
  server.listen(PORT, HOST, () =>
    console.log(`[demo] en ${HOST}:${PORT}; estado ${STATE_FILE}; ${ZONE_BY_ID ? ZONES.length : 0} zonas`)
  );
  void tick();
}

if (require.main === module) {
  main();
}
