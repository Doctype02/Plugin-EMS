/**
 * Modo «Gráfica» del panel: líneas o barras con etiquetas dentro de las barras (p. ej. los kWh de cada mes) y
 * barras agrupadas y apiladas (línea base frente a EMS, por tipo de consumo). Grafana no ofrece estas dos cosas
 * en sus gráficas nativas.
 *
 * Datos (cualquier consulta): un campo de tiempo o de texto (eje x) y campos numéricos (series).
 *  - «Grupo · Parte»   → barras apiladas por grupo (p. ej. «Línea base · HVAC», «Con EMS · HVAC»).
 *  - «Serie [etiqueta]» → texto que se escribe dentro de la barra (o del grupo) «Serie».
 *  - En líneas, una serie cuyo nombre empieza por «Demanda máx» se dibuja como línea discontinua de referencia,
 *    y las que contienen «pronóstico» o «base» van discontinuas.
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
}

interface Series {
  name: string;
  points: Map<string | number, number>;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const OFF = 5 * 3_600_000; // Panamá

const COLORS: Array<[RegExp, string]> = [
  [/demanda/i, '#F2495C'],
  [/base/i, '#8E8E8E'],
  [/pron/i, '#8AB8FF'],
  [/paneles|solar|fv/i, '#E8B10C'],
  [/red/i, '#A352CC'],
  [/hvac|climat/i, '#36A2B5'],
  [/ilumin|luces/i, '#D6B656'],
  [/equipo|enchuf|carga/i, '#7C8AA5'],
  [/co2|co₂/i, '#73BF69'],
  [/irrad/i, '#FF9830'],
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
  const series = all.filter((s) => !s.name.endsWith(' [etiqueta]'));
  const ordered = [...xs.keys()];
  if (time) {
    ordered.sort((a, b) => Number(a) - Number(b));
  }
  return { xs: ordered, series, labels, time };
}

const fmt = (v: number, d = 0) => v.toLocaleString('es-PA', { minimumFractionDigits: d, maximumFractionDigits: d });

function timeLabel(t: number, span: number): string {
  const l = new Date(t - OFF);
  if (span <= 2.5 * 86_400_000) {
    return `${String(l.getUTCHours()).padStart(2, '0')}:00`;
  }
  if (span <= 70 * 86_400_000) {
    return `${l.getUTCDate()}/${l.getUTCMonth() + 1}`;
  }
  return MESES[l.getUTCMonth()];
}

/** Marcas del eje de tiempo repartidas por tiempo (no por puntos): cada 3 h en un día, semanas o meses. */
export function timeTicks(t0: number, t1: number): number[] {
  const span = t1 - t0;
  const out: number[] = [];
  if (span <= 2.5 * 86_400_000) {
    const h3 = 3 * 3_600_000;
    for (let t = Math.ceil((t0 - OFF) / h3) * h3 + OFF; t <= t1; t += h3) {
      out.push(t);
    }
  } else if (span <= 70 * 86_400_000) {
    const w = 7 * 86_400_000;
    for (let t = Math.ceil((t0 - OFF) / 86_400_000) * 86_400_000 + OFF; t <= t1; t += w) {
      out.push(t);
    }
  } else {
    const d = new Date(t0 - OFF);
    for (let y = d.getUTCFullYear(), m = d.getUTCMonth() + 1; ; m++) {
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
}

export const ChartPanel: React.FC<Props> = ({ frames, width, height, options }) => {
  const styles = useStyles2(getStyles);
  const theme = useTheme2();
  const [hover, setHover] = useState<number | undefined>();
  const data = useMemo(() => readSeries(frames), [frames]);
  const kind = options.chartKind ?? 'lineas';
  const unit = options.yUnit ?? '';
  const dec = options.decimals ?? 0;
  const { xs, series, labels, time } = data;
  if (!xs.length || !series.length) {
    return <div className={styles.empty}>Sin datos</div>;
  }
  const legendH = 22;
  const pad = { l: 56, r: 12, t: 10, b: 26 };
  const W = Math.max(width, 200);
  const H = Math.max(height - legendH, 120);
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;

  // grupos de barras: «Grupo · Parte» se apila dentro del grupo
  const groups: Array<{ name: string; parts: Series[] }> = [];
  for (const s of series) {
    const [g, part] = s.name.includes(' · ') ? s.name.split(' · ') : [s.name, undefined];
    const grp = groups.find((x) => x.name === g) ?? (groups.push({ name: g, parts: [] }), groups[groups.length - 1]);
    grp.parts.push(part ? { ...s, name: part } : s);
  }
  const partNames = [...new Set(groups.flatMap((g) => g.parts.map((p) => p.name)))];
  const stacked = groups.some((g) => g.parts.length > 1);

  let yMax = 0;
  if (kind === 'barras') {
    for (const x of xs) {
      for (const g of groups) {
        yMax = Math.max(
          yMax,
          g.parts.reduce((a, p) => a + (p.points.get(x) ?? 0), 0)
        );
      }
    }
  } else {
    for (const s of series) {
      s.points.forEach((v) => (yMax = Math.max(yMax, v)));
    }
  }
  yMax = yMax > 0 ? yMax * 1.1 : 1;
  const sy = (v: number) => pad.t + ih - (v / yMax) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((k) => k * yMax);

  const tMin = time ? Number(xs[0]) : 0;
  const tMax = time ? Number(xs[xs.length - 1]) : 0;
  const span = Math.max(tMax - tMin, 1);
  const n = xs.length;
  const sx = (i: number) =>
    kind === 'barras'
      ? pad.l + ((i + 0.5) / n) * iw
      : time
        ? pad.l + ((Number(xs[i]) - tMin) / span) * iw
        : pad.l + (i / Math.max(n - 1, 1)) * iw;
  const xLabel = (i: number) => (time ? timeLabel(Number(xs[i]), span) : String(xs[i]));
  const every = Math.max(1, Math.ceil(n / Math.max(4, Math.floor(iw / 60))));

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    let dist = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(sx(i) - px);
      if (d < dist) {
        dist = d;
        best = i;
      }
    }
    setHover(best);
  };

  const legendItems = kind === 'barras' && stacked ? partNames : series.map((s) => s.name);
  const ink2 = theme.colors.text.secondary;

  return (
    <div className={styles.box}>
      <svg width={W} height={H} onMouseMove={onMove} onMouseLeave={() => setHover(undefined)} role="img">
        {ticks.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(v)} y2={sy(v)} stroke={theme.colors.border.weak} />
            <text x={pad.l - 6} y={sy(v) + 4} textAnchor="end" fontSize={11} fill={ink2}>
              {fmt(v, v < 10 && yMax < 20 ? 1 : 0)}
            </text>
          </g>
        ))}
        <text x={4} y={pad.t + 8} fontSize={11} fill={ink2}>
          {unit}
        </text>
        {kind === 'lineas' && time
          ? timeTicks(tMin, tMax).map((t) => (
              <text
                key={t}
                x={pad.l + ((t - tMin) / span) * iw}
                y={H - 8}
                textAnchor="middle"
                fontSize={11}
                fill={ink2}
              >
                {timeLabel(t, span)}
              </text>
            ))
          : xs.map((_, i) =>
              i % every === 0 ? (
                <text key={i} x={sx(i)} y={H - 8} textAnchor="middle" fontSize={11} fill={ink2}>
                  {xLabel(i)}
                </text>
              ) : null
            )}

        {kind === 'barras' &&
          xs.map((x, i) => {
            const slot = iw / n;
            const gw = Math.max(2, (slot * 0.8) / groups.length);
            return groups.map((g, gi) => {
              const x0 = pad.l + i * slot + slot * 0.1 + gi * gw;
              let acc = 0;
              const total = g.parts.reduce((a, p) => a + (p.points.get(x) ?? 0), 0);
              const lbl = labels.get(g.name)?.points.get(x);
              const opacity = gi === 0 && groups.length > 1 ? 0.55 : 1;
              return (
                <g key={`${i}-${gi}`}>
                  {g.parts.map((p, pi) => {
                    const v = p.points.get(x) ?? 0;
                    const y1 = sy(acc + v);
                    const y0 = sy(acc);
                    acc += v;
                    const c = stacked ? colorFor(p.name, pi) : colorFor(g.name, gi);
                    return (
                      <rect
                        key={pi}
                        x={x0}
                        y={y1}
                        width={gw - 1}
                        height={Math.max(0, y0 - y1)}
                        fill={c}
                        opacity={opacity}
                      />
                    );
                  })}
                  {lbl !== undefined && gw >= 9 && sy(0) - sy(total) > 30 && (
                    <text
                      x={x0 + gw / 2}
                      y={sy(total) + 6}
                      transform={`rotate(90 ${x0 + gw / 2} ${sy(total) + 6})`}
                      fontSize={Math.min(11, gw - 2)}
                      fill="#fff"
                      dominantBaseline="middle"
                    >
                      {fmt(lbl)} {options.labelUnit ?? 'kWh'}
                    </text>
                  )}
                </g>
              );
            });
          })}

        {kind === 'lineas' &&
          series.map((s, si) => {
            const pts: string[] = [];
            xs.forEach((x, i) => {
              const v = s.points.get(x);
              if (v !== undefined) {
                pts.push(`${sx(i).toFixed(1)},${sy(v).toFixed(1)}`);
              }
            });
            const ref = /^demanda m/i.test(s.name);
            const dashed = ref || /pron|base/i.test(s.name);
            return (
              <polyline
                key={s.name}
                points={pts.join(' ')}
                fill="none"
                stroke={colorFor(s.name, si)}
                strokeWidth={ref ? 1.5 : 2}
                strokeDasharray={ref ? '8 5' : dashed ? '5 4' : undefined}
              />
            );
          })}

        {hover !== undefined && (
          <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={pad.t + ih} stroke={ink2} strokeDasharray="2 3" />
        )}
      </svg>
      <div className={styles.legend}>
        {hover !== undefined && <b>{xLabel(hover)}</b>}
        {(kind === 'barras' && !stacked ? groups.map((g) => g.name) : legendItems).map((name, i) => {
          let val: number | undefined;
          if (hover !== undefined) {
            const x = xs[hover];
            if (kind === 'barras' && stacked) {
              val = undefined;
            } else {
              val = (series.find((s) => s.name === name) ?? groups.find((g) => g.name === name)?.parts[0])?.points.get(
                x
              );
            }
          }
          return (
            <span key={name}>
              <i style={{ background: colorFor(name, i) }} /> {name}
              {val !== undefined && (
                <b>
                  {' '}
                  {fmt(val, dec)} {unit}
                </b>
              )}
            </span>
          );
        })}
        {hover !== undefined && kind === 'barras' && stacked && (
          <span>
            {groups.map((g) => (
              <b key={g.name}>
                {' '}
                {g.name}:{' '}
                {fmt(
                  g.parts.reduce((a, p) => a + (p.points.get(xs[hover]) ?? 0), 0),
                  dec
                )}{' '}
                {unit}
              </b>
            ))}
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
  legend: css`
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.spacing(0, 1.5)};
    font-size: 11px;
    color: ${theme.colors.text.secondary};
    font-variant-numeric: tabular-nums;
    i {
      display: inline-block;
      width: 10px;
      height: 3px;
      vertical-align: middle;
      margin-right: 3px;
    }
    b {
      color: ${theme.colors.text.primary};
      font-weight: 500;
    }
  `,
  empty: css`
    display: flex;
    height: 100%;
    align-items: center;
    justify-content: center;
    color: ${theme.colors.text.secondary};
  `,
});
