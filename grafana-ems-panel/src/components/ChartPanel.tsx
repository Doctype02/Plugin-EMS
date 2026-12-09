/**
 * Modo «Gráfica» del panel: líneas o barras con etiquetas dentro de las barras (p. ej. los kWh de cada mes) y
 * barras agrupadas y apiladas (línea base frente a EMS, por tipo de consumo). Grafana no ofrece estas dos cosas
 * en sus gráficas nativas.
 *
 * Datos (cualquier consulta): un campo de tiempo o de texto (eje x) y campos numéricos (series).
 *  - «Grupo · Parte»   → barras apiladas por grupo (p. ej. «Línea base · HVAC», «Con EMS · HVAC»).
 *  - «Serie [etiqueta]» → texto que se escribe dentro de la barra (o del grupo) «Serie».
 *  - «Demanda máx…» es una línea de referencia discontinua (en barras, un escalón que pasa por cada grupo); en
 *    líneas, las series con «pronóstico» o «base» van discontinuas y «Consumo real», «Paneles» e «Irradiación»
 *    llevan relleno suave.
 * Con `now` (hora simulada) se marca el instante y se sombrea lo que aún es pronóstico. En barras, las franjas
 * posteriores a la hora simulada de los grupos que no son la línea base se dibujan tenues (pronóstico) y la de la
 * hora en curso crece con la simulación.
 */
import React, { useMemo, useState } from 'react';
import { DataFrame, FieldType, GrafanaTheme2 } from '@grafana/data';
import { css } from '@emotion/css';
import { useStyles2, useTheme2 } from '@grafana/ui';

export interface ChartOptions {
  chartKind?: 'lineas' | 'barras';
  yUnit?: string;
  /** Decimales de los valores. */
  decimals?: number;
  /** Unidad del texto dentro de las barras (por defecto kWh). */
  labelUnit?: string;
  /** Líneas: marca y rotula el máximo de cada mes de cada serie. */
  monthlyMax?: boolean;
  /** Líneas: energía (o promedio, si no es potencia) de cada serie en la leyenda y banda de ahorro (línea base frente a «Consumo real»). */
  summary?: boolean;
}

/** Promedio de una serie en el eje visible. */
export function meanOf(s: Map<string | number, number>): number | undefined {
  let a = 0;
  let k = 0;
  s.forEach((v) => {
    a += v;
    k++;
  });
  return k ? a / k : undefined;
}

/** Índice del máximo de cada mes (hora de Panamá) de una serie. */
export function monthlyMaxima(xs: Array<string | number>, s: Map<string | number, number>): number[] {
  const best = new Map<number, number>();
  xs.forEach((x, i) => {
    const v = s.get(x);
    if (v === undefined) {
      return;
    }
    const d = new Date(Number(x) - OFF);
    const m = d.getUTCFullYear() * 12 + d.getUTCMonth();
    const b = best.get(m);
    if (b === undefined || v > (s.get(xs[b]) ?? -Infinity)) {
      best.set(m, i);
    }
  });
  return [...best.values()];
}

interface Series {
  name: string;
  points: Map<string | number, number>;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const OFF = 5 * 3_600_000; // Panamá

// colores por significado: red morada, paneles ámbar, EMS azul, base gris, evitado verde
const COLORS: Array<[RegExp, string]> = [
  [/tendencia/i, '#FADE2A'],
  [/demanda/i, '#F2495C'],
  [/evitad/i, '#73BF69'],
  [/base/i, '#9AA0A6'],
  [/irrad/i, '#FF9830'], // también su pronóstico (discontinuo)
  [/pron/i, '#8AB8FF'],
  [/paneles|solar|fv/i, '#E8B10C'],
  [/red/i, '#B877D9'],
  [/hvac|climat/i, '#36A2B5'],
  [/ilumin|luces/i, '#F2CC0C'],
  [/equipo|enchuf|carga/i, '#8E9AAF'],
  [/ems|real|consumo/i, '#5794F2'],
];
const colorFor = (name: string, i: number) =>
  COLORS.find(([re]) => re.test(name))?.[1] ?? ['#5794F2', '#73BF69', '#FF9830', '#B877D9', '#F2CC0C'][i % 5];

/** Lee los data frames en series por nombre, con un eje x común (tiempo o texto). */
export function readSeries(frames: DataFrame[]): {
  xs: Array<string | number>;
  series: Series[];
  labels: Map<string, Series>;
  time: boolean;
} {
  const byName = new Map<string, Series>();
  const xs = new Map<string | number, number>();
  let time = true;
  for (const f of frames) {
    const xf = f.fields.find((x) => x.type === FieldType.time) ?? f.fields.find((x) => x.type === FieldType.string);
    if (!xf) {
      continue;
    }
    if (xf.type !== FieldType.time) {
      time = false;
    }
    for (const fld of f.fields) {
      if (fld === xf || fld.type !== FieldType.number) {
        continue;
      }
      const name = fld.config?.displayNameFromDS || fld.config?.displayName || fld.labels?._field || fld.name;
      const s = byName.get(name) ?? { name, points: new Map() };
      byName.set(name, s);
      for (let i = 0; i < f.length; i++) {
        const x = xf.values[i] as string | number;
        const v = fld.values[i];
        if (v !== null && v !== undefined && Number.isFinite(Number(v))) {
          s.points.set(x, Number(v));
          if (!xs.has(x)) {
            xs.set(x, xs.size);
          }
        }
      }
    }
  }
  const all = [...byName.values()];
  const labels = new Map(
    all.filter((s) => s.name.endsWith(' [etiqueta]')).map((s) => [s.name.replace(' [etiqueta]', ''), s])
  );
  // la línea base siempre primero (izquierda en las barras), después el EMS y lo demás; lo evitado al final
  const isBase = (s: Series) => (/base/i.test(s.name.split(' · ')[0]) ? 0 : /evitad/i.test(s.name) ? 2 : 1);
  const series = all.filter((s) => !s.name.endsWith(' [etiqueta]')).sort((a, b) => isBase(a) - isBase(b));
  const ordered = [...xs.keys()];
  if (time) {
    ordered.sort((a, b) => Number(a) - Number(b));
  }
  return { xs: ordered, series, labels, time };
}

/** Marcas «redondas» del eje y (pasos de 1, 2, 2,5 o 5 × 10ⁿ) hasta cubrir `max`. */
export function niceTicks(max: number, target = 4): number[] {
  if (!(max > 0)) {
    return [0, 1];
  }
  const raw = max / target;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw) ?? 10 * mag;
  const out: number[] = [];
  for (let v = 0; v <= max + step * 0.999; v += step) {
    out.push(Math.round(v * 1e6) / 1e6);
  }
  return out;
}

const fmt = (v: number, d = 0) => v.toLocaleString('es-PA', { minimumFractionDigits: d, maximumFractionDigits: d });

function timeLabel(t: number, span: number): string {
  const l = new Date(t - OFF);
  if (span <= 2.5 * 86_400_000) {
    return `${l.getUTCHours()}:${String(l.getUTCMinutes()).padStart(2, '0')}`;
  }
  if (span <= 70 * 86_400_000) {
    return `${l.getUTCDate()}/${l.getUTCMonth() + 1}`;
  }
  return MESES[l.getUTCMonth()];
}

function tooltipTitle(x: string | number, span: number, time: boolean, bars: boolean): string {
  if (!time) {
    return String(x);
  }
  const t = Number(x);
  const l = new Date(t - OFF);
  if (span <= 2.5 * 86_400_000) {
    const h = l.getUTCHours();
    return bars ? `${String(h).padStart(2, '0')}:00 – ${String(h + 1).padStart(2, '0')}:00` : timeLabel(t, span);
  }
  if (span > 70 * 86_400_000 && bars) {
    return `${MESES[l.getUTCMonth()]} ${l.getUTCFullYear()}`;
  }
  return `${l.getUTCDate()} ${MESES[l.getUTCMonth()]}`;
}

/** Marcas del eje de tiempo repartidas por tiempo (no por puntos): cada 3 h en un día, semanas o meses. */
export function timeTicks(t0: number, t1: number, maxTicks = 8): number[] {
  const span = t1 - t0;
  const out: number[] = [];
  if (span <= 2.5 * 86_400_000) {
    // el paso más fino que cabe: 5, 10, 15 o 30 min, o 1, 2, 3, 6 h (un día completo en una gráfica ancha: cada hora)
    const pasos = [5, 10, 15, 30, 60, 120, 180, 360, 720].map((m) => m * 60_000);
    const h3 = pasos.find((p) => span / p <= Math.max(maxTicks, 2)) ?? pasos[pasos.length - 1];
    for (let t = Math.ceil((t0 - OFF) / h3) * h3 + OFF; t <= t1; t += h3) {
      out.push(t);
    }
  } else if (span <= 70 * 86_400_000) {
    // cada día si cabe (una semana), cada 2 días o cada semana
    const w = [1, 2, 7].map((k) => k * 86_400_000).find((p) => span / p <= Math.max(maxTicks, 2)) ?? 7 * 86_400_000;
    for (let t = Math.ceil((t0 - OFF) / 86_400_000) * 86_400_000 + OFF; t <= t1; t += w) {
      out.push(t);
    }
  } else {
    const d = new Date(t0 - OFF);
    // el primer mes también se marca si el eje empieza en su primer día (p. ej. «ene» en el año completo)
    const desde = d.getUTCDate() === 1 ? d.getUTCMonth() : d.getUTCMonth() + 1;
    for (let y = d.getUTCFullYear(), m = desde; ; m++) {
      const t = Date.UTC(y, m, 1) + OFF;
      if (t > t1) {
        break;
      }
      out.push(t);
    }
  }
  return out;
}

interface Props {
  frames: DataFrame[];
  width: number;
  height: number;
  options: ChartOptions;
  /** Hora simulada (ms): se marca y se sombrea lo que aún es pronóstico. */
  now?: number;
  /** Arrastrar sobre la gráfica elige ese tramo de tiempo (ms del eje). */
  onSelectRange?: (t0: number, t1: number) => void;
  /** Hay un tramo elegido: se ofrece volver al rango completo. */
  onResetRange?: () => void;
}

/** Tiempo (ms) del eje en la posición `px` (líneas: lineal; barras: el borde de la ranura). */
export function pxToTime(px: number, padL: number, iw: number, xs: number[], bars: boolean): number {
  const f = Math.min(Math.max((px - padL) / iw, 0), 1);
  const t0 = xs[0];
  const t1 = xs[xs.length - 1];
  if (!bars || xs.length < 2) {
    return t0 + f * (t1 - t0);
  }
  const step = (t1 - t0) / (xs.length - 1);
  return t0 + f * (t1 - t0 + step);
}

export const ChartPanel: React.FC<Props> = ({ frames, width, height, options, now, onSelectRange, onResetRange }) => {
  const styles = useStyles2(getStyles);
  const theme = useTheme2();
  const [hover, setHover] = useState<{ i: number; px: number; py: number } | undefined>();
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const [drag, setDrag] = useState<{ a: number; b: number } | undefined>();
  const data = useMemo(() => readSeries(frames), [frames]);
  const kind = options.chartKind ?? 'lineas';
  const bars = kind === 'barras';
  const unit = options.yUnit ?? '';
  const dec = options.decimals ?? 0;
  const { xs, labels, time } = data;
  if (!xs.length || !data.series.length) {
    return <div className={styles.empty}>Sin datos</div>;
  }
  const visible = (s: Series) => !hidden.has(s.name) && !hidden.has(s.name.split(' · ')[1] ?? '');
  const isRef = (s: Series) => /^demanda m/i.test(s.name);
  // en barras, la demanda máxima no es una barra más: se dibuja como línea de referencia sobre los grupos
  const refs = bars ? data.series.filter((s) => isRef(s) && visible(s)) : [];
  const series = data.series.filter((s) => visible(s) && !(bars && isRef(s)));
  const barSeries = bars ? data.series.filter((s) => !isRef(s)) : data.series;

  // grupos de barras: «Grupo · Parte» se apila dentro del grupo
  const groups: Array<{ name: string; parts: Series[] }> = [];
  for (const s of series) {
    const [g, part] = s.name.includes(' · ') ? s.name.split(' · ') : [s.name, undefined];
    let grp = groups.find((x) => x.name === g);
    if (!grp) {
      grp = { name: g, parts: [] };
      groups.push(grp);
    }
    grp.parts.push(part ? { ...s, name: part } : s);
  }
  const allParts = [...new Set(barSeries.map((s) => s.name.split(' · ')[1]).filter(Boolean) as string[])];
  const stacked = allParts.length > 0;
  const groupNames = [...new Set(barSeries.map((s) => s.name.split(' · ')[0]))];

  const legendH = 26;
  const pad = { l: 52, r: 14, t: 22, b: 24 };
  const W = Math.max(width, 200);
  const H = Math.max(height - legendH, 120);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  let yMax = 0;
  if (bars) {
    for (const x of xs) {
      for (const g of groups) {
        yMax = Math.max(
          yMax,
          g.parts.reduce((a, p) => a + (p.points.get(x) ?? 0), 0)
        );
      }
    }
    for (const s of refs) {
      s.points.forEach((v) => (yMax = Math.max(yMax, v)));
    }
  } else {
    for (const s of series) {
      s.points.forEach((v) => (yMax = Math.max(yMax, v)));
    }
  }
  const ticks = niceTicks(yMax || 1);
  const top = ticks[ticks.length - 1];
  const sy = (v: number) => pad.t + ih - (v / top) * ih;

  const tMin = time ? Number(xs[0]) : 0;
  const tMax = time ? Number(xs[xs.length - 1]) : 0;
  const span = Math.max(tMax - tMin, 1);
  const n = xs.length;
  const sx = (i: number) =>
    bars
      ? pad.l + ((i + 0.5) / n) * iw
      : time
        ? pad.l + ((Number(xs[i]) - tMin) / span) * iw
        : pad.l + (i / Math.max(n - 1, 1)) * iw;
  const sxT = (t: number) => pad.l + ((t - tMin) / span) * iw;
  const every = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(iw / (bars ? 34 : 60)))));
  const xLabel = (i: number) => (time ? timeLabel(Number(xs[i]), span) : String(xs[i]));

  // el tramo sólo se elige en las gráficas de líneas; las de barras muestran siempre el periodo completo
  const canSelect = time && !bars && !!onSelectRange && n > 1;
  const pxOf = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return ((e.clientX - r.left) / r.width) * W;
  };
  const onDown = (e: React.MouseEvent<SVGSVGElement>) => {
    if (canSelect && e.button === 0) {
      e.preventDefault();
      const px = pxOf(e);
      setDrag({ a: px, b: px });
    }
  };
  const onUp = () => {
    if (drag && onSelectRange && Math.abs(drag.b - drag.a) > 8) {
      const ts = xs.map(Number);
      const a = pxToTime(Math.min(drag.a, drag.b), pad.l, iw, ts, bars);
      const b = pxToTime(Math.max(drag.a, drag.b), pad.l, iw, ts, bars);
      onSelectRange(a, b);
    }
    setDrag(undefined);
  };
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    if (drag) {
      setDrag({ a: drag.a, b: px });
    }
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(sx(i) - px);
      if (d < dist) {
        dist = d;
        best = i;
      }
    }
    setHover({ i: best, px: e.clientX - r.left, py: e.clientY - r.top });
  };

  const baseS = series.find((x) => /base/i.test(x.name));
  const emsS = series.find((x) => /^(con ems|consumo real)$/i.test(x.name.trim()));
  // energía de cada línea en el tramo visible: potencia (kW) × horas, con el paso real de los datos
  const pasoH = time && n > 1 ? span / (n - 1) / 3_600_000 : 1;
  const energiaUnidad = unit === 'kW' ? 'kWh' : unit;
  const media = (name: string) => {
    const ser = data.series.find((x) => x.name === name);
    const m = ser ? meanOf(ser.points) : undefined;
    return m === undefined || !ser
      ? undefined
      : unit === 'kW'
        ? m * ser.points.size * pasoH
        : unit === 'kWh'
          ? m * ser.points.size // energía de cada día u hora: el total es la suma
          : m;
  };
  const mBase = baseS ? media(baseS.name) : undefined;
  const ink = theme.colors.text.primary;
  const ink2 = theme.colors.text.secondary;
  const grid = theme.colors.border.weak;
  // paso de las franjas de barras (una hora, un día…) y posición de la hora simulada dentro de su franja
  const stepT = time && n > 1 ? span / (n - 1) : 0;
  const nowX =
    now === undefined || !time
      ? undefined
      : !bars
        ? now > tMin && now < tMax
          ? sxT(now)
          : undefined
        : stepT > 0 && now > tMin && now < tMax + stepT
          ? pad.l + ((now - tMin) / (stepT * n)) * iw
          : undefined;
  /** Barras: la franja i empieza después de la hora simulada (aún es pronóstico). */
  const futura = (i: number) => bars && nowX !== undefined && Number(xs[i]) > now!;
  /** Barras: la franja i contiene la hora simulada (lo medido hasta ahora). */
  const enCurso = (i: number) => bars && nowX !== undefined && Number(xs[i]) <= now! && now! < Number(xs[i]) + stepT;
  const esBase = (name: string) => groups.length > 1 && /base/i.test(name);
  const toggle = (name: string) =>
    setHidden((h) => {
      const s = new Set(h);
      if (s.has(name)) {
        s.delete(name);
      } else {
        s.add(name);
      }
      return s;
    });

  // filas del cuadro emergente
  let tipRows: Array<{ name: string; color: string; value: number; energy?: boolean }> = [];
  if (hover) {
    const x = xs[hover.i];
    if (bars) {
      for (const g of groups) {
        const total = g.parts.reduce((a, p) => a + (p.points.get(x) ?? 0), 0);
        const nota = esBase(g.name) ? '' : futura(hover.i) ? ' (pronóstico)' : enCurso(hover.i) ? ' (hasta ahora)' : '';
        tipRows.push({ name: g.name + nota, color: stacked ? 'transparent' : colorFor(g.name, 0), value: total });
        if (g.parts.length > 1) {
          g.parts.forEach((p, pi) =>
            tipRows.push({ name: `   ${p.name}`, color: colorFor(p.name, pi), value: p.points.get(x) ?? 0 })
          );
        }
        const lbl = labels.get(g.name)?.points.get(x);
        if (lbl !== undefined && (options.labelUnit ?? 'kWh') !== unit) {
          tipRows.push({ name: '   energía consumida', color: 'transparent', value: lbl, energy: true });
        }
      }
      refs.forEach((s, si) => {
        const v = s.points.get(x);
        if (v !== undefined) {
          tipRows.push({ name: s.name, color: colorFor(s.name, si), value: v });
        }
      });
    } else {
      tipRows = series
        .map((s, si) => ({ name: s.name, color: colorFor(s.name, si), value: s.points.get(x) ?? NaN }))
        .filter((r) => Number.isFinite(r.value))
        .sort((a, b) => b.value - a.value);
    }
  }

  return (
    <div className={styles.box}>
      <div className={styles.plot}>
        <svg
          width={W}
          height={H}
          onMouseMove={onMove}
          onMouseDown={onDown}
          onMouseUp={onUp}
          onMouseLeave={() => {
            setHover(undefined);
            setDrag(undefined);
          }}
          style={canSelect ? { cursor: 'crosshair', userSelect: 'none' } : undefined}
          role="img"
        >
          <defs>
            <pattern id="ems-rayado" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" stroke="rgba(0,0,0,0.38)" strokeWidth="2" />
            </pattern>
          </defs>
          {/* unidad sobre el eje, sin tapar los números */}
          <text x={pad.l - 6} y={12} textAnchor="end" fontSize={11} fill={ink2}>
            {unit}
          </text>
          {ticks.map((v) => (
            <g key={v}>
              <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={grid} />
              <text x={pad.l - 6} y={sy(v) + 4} textAnchor="end" fontSize={11} fill={ink2}>
                {fmt(v, top < 5 ? 1 : 0)}
              </text>
            </g>
          ))}
          {nowX !== undefined && (
            <rect x={nowX} y={pad.t} width={Math.max(0, W - pad.r - nowX)} height={ih} fill={ink} opacity={0.045} />
          )}
          {!bars && time
            ? timeTicks(tMin, tMax, Math.floor(iw / 30)).map((t) => (
                <g key={t}>
                  <line x1={sxT(t)} x2={sxT(t)} y1={pad.t} y2={pad.t + ih} stroke={grid} strokeOpacity={0.6} />
                  <text x={sxT(t)} y={H - 7} textAnchor="middle" fontSize={11} fill={ink2}>
                    {timeLabel(t, span)}
                  </text>
                </g>
              ))
            : xs.map((_, i) =>
                i % every === 0 ? (
                  <text key={i} x={sx(i)} y={H - 7} textAnchor="middle" fontSize={11} fill={ink2}>
                    {xLabel(i)}
                  </text>
                ) : null
              )}

          {bars &&
            xs.map((x, i) => {
              const slot = iw / n;
              const gw = Math.max(2, (slot * 0.82) / Math.max(groups.length, 1));
              const active = hover?.i === i;
              return groups.map((g, gi) => {
                const x0 = pad.l + i * slot + slot * 0.09 + gi * gw;
                let acc = 0;
                const total = g.parts.reduce((a, p) => a + (p.points.get(x) ?? 0), 0);
                const lbl = labels.get(g.name)?.points.get(x);
                // la línea base va rayada para distinguirla del EMS
                const base = esBase(g.name);
                // después de la hora simulada el EMS aún es pronóstico: barra tenue con contorno discontinuo
                const pron = !base && futura(i);
                return (
                  <g key={`${i}-${gi}`} opacity={hover && !active ? 0.7 : 1}>
                    {g.parts.map((p, pi) => {
                      const v = p.points.get(x) ?? 0;
                      const y1 = sy(acc + v);
                      const y0 = sy(acc);
                      acc += v;
                      const c = stacked ? colorFor(p.name, pi) : colorFor(g.name, gi);
                      const h = Math.max(0, y0 - y1);
                      const w = Math.max(1, gw - 1.5);
                      return (
                        <g key={pi}>
                          <rect x={x0} y={y1} width={w} height={h} fill={c} fillOpacity={pron ? 0.32 : 1} />
                          {base && <rect x={x0} y={y1} width={w} height={h} fill="url(#ems-rayado)" />}
                        </g>
                      );
                    })}
                    {pron && total > 0 && (
                      <rect
                        x={x0}
                        y={sy(total)}
                        width={Math.max(1, gw - 1.5)}
                        height={Math.max(0, sy(0) - sy(total))}
                        fill="none"
                        stroke={ink2}
                        strokeWidth={1}
                        strokeDasharray="3 2"
                        data-testid="ems-barra-pronostico"
                      />
                    )}
                    {lbl !== undefined && gw >= 10 && sy(0) - sy(total) > 34 && (
                      <text
                        x={x0 + gw / 2}
                        y={sy(total) + 5}
                        transform={`rotate(90 ${x0 + gw / 2} ${sy(total) + 5})`}
                        fontSize={Math.min(10.5, gw - 3)}
                        fill={pron ? ink : '#fff'}
                        fillOpacity={pron ? 0.75 : 0.95}
                        dominantBaseline="middle"
                      >
                        {fmt(lbl)} {options.labelUnit ?? 'kWh'}
                      </text>
                    )}
                  </g>
                );
              });
            })}

          {bars &&
            refs.map((s, si) => {
              // escalón: cada valor cubre el ancho de su grupo de barras
              const slot = iw / n;
              const segs: string[] = [];
              let lastY = 0;
              xs.forEach((x, i) => {
                const v = s.points.get(x);
                if (v !== undefined) {
                  lastY = sy(v);
                  segs.push(`M${(pad.l + i * slot).toFixed(1)},${lastY.toFixed(1)}h${slot.toFixed(1)}`);
                }
              });
              if (!segs.length) {
                return null;
              }
              const c = colorFor(s.name, si);
              const vals = [...s.points.values()];
              return (
                <g key={s.name}>
                  <path d={segs.join('')} fill="none" stroke={c} strokeWidth={1.8} strokeDasharray="8 5" />
                  <text x={W - pad.r - 2} y={lastY - 4} textAnchor="end" fontSize={11} fill={c}>
                    máx {fmt(Math.max(...vals), dec)} {unit}
                  </text>
                </g>
              );
            })}

          {!bars && options.summary && baseS && emsS && (
            <path
              d={(() => {
                const comun = xs
                  .map((x, i) => [i, baseS.points.get(x), emsS.points.get(x)] as const)
                  .filter(([, b, e]) => b !== undefined && e !== undefined);
                if (comun.length < 2) {
                  return '';
                }
                const ida = comun.map(([i, , e], k) => `${k ? 'L' : 'M'}${sx(i).toFixed(1)},${sy(e!).toFixed(1)}`);
                const vuelta = comun
                  .slice()
                  .reverse()
                  .map(([i, b]) => `L${sx(i).toFixed(1)},${sy(b!).toFixed(1)}`);
                return ida.join('') + vuelta.join('') + 'Z';
              })()}
              fill="#73BF69"
              opacity={0.13}
              data-testid="ems-chart-ahorro"
            />
          )}
          {!bars &&
            series.map((s, si) => {
              const pts: Array<[number, number]> = [];
              xs.forEach((x, i) => {
                const v = s.points.get(x);
                if (v !== undefined) {
                  pts.push([sx(i), sy(v)]);
                }
              });
              if (!pts.length) {
                return null;
              }
              const ref = /^demanda m/i.test(s.name);
              const dashed = ref || /pron|base/i.test(s.name);
              const fill =
                /real|paneles|irrad/i.test(s.name) && !/tendencia/i.test(s.name) && !(options.summary && s === emsS);
              const c = colorFor(s.name, si);
              const d = pts.map(([x, y], k) => `${k ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
              const last = pts[pts.length - 1];
              return (
                <g key={s.name}>
                  {fill && (
                    <path
                      d={`${d}L${last[0].toFixed(1)},${sy(0)}L${pts[0][0].toFixed(1)},${sy(0)}Z`}
                      fill={c}
                      opacity={0.12}
                    />
                  )}
                  <path
                    d={d}
                    fill="none"
                    stroke={c}
                    strokeWidth={ref ? 1.5 : options.monthlyMax ? 1.2 : 2}
                    strokeOpacity={options.monthlyMax && !ref ? 0.6 : 1}
                    strokeDasharray={ref ? '8 5' : dashed ? '6 4' : undefined}
                    strokeLinejoin="round"
                  />
                  {ref && (
                    <text x={W - pad.r - 2} y={last[1] - 4} textAnchor="end" fontSize={11} fill={c}>
                      {fmt(s.points.values().next().value ?? 0, dec)} {unit}
                    </text>
                  )}
                </g>
              );
            })}

          {!bars &&
            time &&
            options.monthlyMax &&
            series.map((s, si) => {
              if (/^demanda m/i.test(s.name)) {
                return null;
              }
              const c = colorFor(s.name, si);
              const others = series.filter((o) => o !== s && !/^demanda m/i.test(o.name));
              return (
                <g key={`max-${s.name}`}>
                  {monthlyMaxima(xs, s.points).map((i) => {
                    const v = s.points.get(xs[i])!;
                    const x = sx(i);
                    const y = sy(v);
                    // en cada mes, la serie con el máximo mayor rotula encima y las demás debajo
                    const d = new Date(Number(xs[i]) - OFF);
                    const below = others.some((o) => {
                      const j = monthlyMaxima(xs, o.points).find((k) => {
                        const e = new Date(Number(xs[k]) - OFF);
                        return e.getUTCMonth() === d.getUTCMonth() && e.getUTCFullYear() === d.getUTCFullYear();
                      });
                      return j !== undefined && (o.points.get(xs[j]) ?? 0) > v;
                    });
                    return (
                      <g key={i}>
                        <circle
                          cx={x}
                          cy={y}
                          r={3.5}
                          fill={c}
                          stroke={theme.colors.background.primary}
                          strokeWidth={1.5}
                        />
                        <text
                          x={x}
                          y={below ? y + 15 : y - 7}
                          textAnchor="middle"
                          fontSize={11}
                          fontWeight={500}
                          fill={c}
                          paintOrder="stroke"
                          stroke={theme.colors.background.primary}
                          strokeWidth={3}
                        >
                          {fmt(v, dec)}
                        </text>
                      </g>
                    );
                  })}
                </g>
              );
            })}

          {nowX !== undefined && (
            <g>
              <line
                x1={nowX}
                x2={nowX}
                y1={pad.t}
                y2={pad.t + ih}
                stroke={ink}
                strokeOpacity={0.5}
                strokeDasharray="3 3"
              />
              <text x={nowX + 4} y={pad.t + 11} fontSize={11} fill={ink}>
                ahora
              </text>
              <text x={W - pad.r - 4} y={pad.t + 11} textAnchor="end" fontSize={10.5} fill={ink2}>
                pronóstico
              </text>
            </g>
          )}
          {hover && (
            <line x1={sx(hover.i)} x2={sx(hover.i)} y1={pad.t} y2={pad.t + ih} stroke={ink2} strokeDasharray="2 3" />
          )}
          {hover &&
            !bars &&
            series.map((s, si) => {
              const v = s.points.get(xs[hover.i]);
              return v === undefined ? null : (
                <circle
                  key={s.name}
                  cx={sx(hover.i)}
                  cy={sy(v)}
                  r={3.5}
                  fill={colorFor(s.name, si)}
                  stroke={theme.colors.background.primary}
                  strokeWidth={1.5}
                />
              );
            })}
          {drag && Math.abs(drag.b - drag.a) > 2 && (
            <rect
              x={Math.max(pad.l, Math.min(drag.a, drag.b))}
              y={pad.t}
              width={Math.min(Math.abs(drag.b - drag.a), W - pad.r - Math.min(drag.a, drag.b))}
              height={ih}
              fill={theme.colors.primary.main}
              opacity={0.18}
              stroke={theme.colors.primary.border}
              data-testid="ems-chart-seleccion"
            />
          )}
        </svg>
        {onResetRange && !bars && (
          <button type="button" className={styles.reset} onClick={onResetRange} data-testid="ems-chart-reset">
            Ver todo
          </button>
        )}
        {hover && tipRows.length > 0 && (
          <div
            className={styles.tip}
            style={{
              left: hover.px + 230 > W ? Math.max(0, hover.px - 230) : hover.px + 14,
              top: Math.max(4, Math.min(hover.py - 20, H - 36 - tipRows.length * 18)),
            }}
          >
            <div className={styles.tipTitle}>{tooltipTitle(xs[hover.i], span, time, bars)}</div>
            {tipRows.map((r) => (
              <div key={r.name} className={styles.tipRow}>
                <span>
                  {r.color !== 'transparent' && <i style={{ background: r.color }} />}
                  {r.name}
                </span>
                <b>
                  {fmt(r.value, r.energy ? 0 : dec)} {r.energy ? (options.labelUnit ?? 'kWh') : unit}
                </b>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className={styles.legend}>
        {bars && nowX !== undefined && xs.some((_, i) => futura(i)) && (
          <span className={styles.legendGroup} data-testid="ems-leyenda-pronostico">
            <i className={styles.swatchPronostico} /> pronóstico (después de ahora)
          </span>
        )}
        {bars && stacked && groupNames.length > 1 && (
          <span className={styles.legendGroup}>
            <i className={styles.swatchRayado} /> {groupNames[0]}
            <i className={styles.swatchLiso} /> {groupNames.slice(1).join(', ')}
          </span>
        )}
        {bars &&
          !stacked &&
          groupNames.map((name, i) => (
            <button
              key={name}
              type="button"
              className={styles.legendItem}
              style={{ opacity: hidden.has(name) ? 0.4 : 1 }}
              onClick={() => toggle(name)}
              title="Mostrar u ocultar"
            >
              <i
                style={{
                  height: 9,
                  background: /base/i.test(name)
                    ? `repeating-linear-gradient(45deg, ${colorFor(name, i)}, ${colorFor(name, i)} 2px, #5f6368 2px, #5f6368 4px)`
                    : colorFor(name, i),
                }}
              />{' '}
              {name}
            </button>
          ))}
        {(bars && stacked ? allParts : bars ? [] : data.series.map((s) => s.name))
          .concat(bars ? data.series.filter(isRef).map((s) => s.name) : [])
          .map((name, i) => (
            <button
              key={name}
              type="button"
              className={styles.legendItem}
              style={{ opacity: hidden.has(name) ? 0.4 : 1 }}
              onClick={() => toggle(name)}
              title="Mostrar u ocultar"
            >
              <i style={{ background: colorFor(name, i), height: bars && !/^demanda m/i.test(name) ? 9 : 3 }} /> {name}
              {!bars && options.summary && media(name) !== undefined && (
                <b className={styles.legendValue}>
                  {' '}
                  {fmt(media(name)!, 0)} {energiaUnidad}
                  {/^(con ems|consumo real)$/i.test(name.trim()) && mBase
                    ? ` (${fmt(((media(name)! - mBase) / mBase) * 100, 0)} %)`
                    : ''}
                </b>
              )}
            </button>
          ))}
        {!bars && options.summary && baseS && emsS && (
          <span className={styles.legendItem}>
            <i style={{ background: '#73BF69', opacity: 0.5, height: 9 }} /> Ahorro del EMS
          </span>
        )}
      </div>
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  box: css`
    width: 100%;
    height: 100%;
    display: flex;
    flex-direction: column;
  `,
  plot: css`
    position: relative;
  `,
  reset: css`
    position: absolute;
    top: 0;
    right: ${theme.spacing(1)};
    padding: 1px 8px;
    border: 1px solid ${theme.colors.border.medium};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.secondary};
    color: ${theme.colors.text.primary};
    font-size: 11px;
    cursor: pointer;
  `,
  tip: css`
    position: absolute;
    pointer-events: none;
    min-width: 190px;
    padding: 6px 9px;
    border: 1px solid ${theme.colors.border.medium};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.primary};
    box-shadow: ${theme.shadows.z2};
    font-size: 12px;
    font-variant-numeric: tabular-nums;
    z-index: 2;
  `,
  tipTitle: css`
    font-weight: ${theme.typography.fontWeightMedium};
    margin-bottom: 3px;
  `,
  tipRow: css`
    display: flex;
    justify-content: space-between;
    gap: 12px;
    white-space: pre;
    color: ${theme.colors.text.secondary};
    i {
      display: inline-block;
      width: 9px;
      height: 9px;
      border-radius: 2px;
      margin-right: 6px;
    }
    b {
      color: ${theme.colors.text.primary};
      font-weight: 500;
    }
  `,
  legend: css`
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: ${theme.spacing(0, 1.5)};
    font-size: 12px;
    color: ${theme.colors.text.secondary};
  `,
  legendItem: css`
    border: none;
    background: none;
    padding: 0;
    color: inherit;
    font: inherit;
    cursor: pointer;
    i {
      display: inline-block;
      width: 14px;
      border-radius: 2px;
      vertical-align: middle;
      margin-right: 2px;
    }
  `,
  legendValue: css`
    color: ${theme.colors.text.primary};
    font-weight: ${theme.typography.fontWeightMedium};
    font-variant-numeric: tabular-nums;
  `,
  legendGroup: css`
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-right: ${theme.spacing(1)};
  `,
  swatchRayado: css`
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 2px;
    background: repeating-linear-gradient(45deg, #9aa0a6, #9aa0a6 2px, #5f6368 2px, #5f6368 4px);
  `,
  swatchLiso: css`
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 2px;
    margin-left: 6px;
    background: #9aa0a6;
  `,
  swatchPronostico: css`
    display: inline-block;
    width: 12px;
    height: 10px;
    border-radius: 2px;
    margin-right: 2px;
    background: rgba(87, 148, 242, 0.32);
    border: 1px dashed ${theme.colors.text.secondary};
  `,
  empty: css`
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    color: ${theme.colors.text.secondary};
  `,
});
