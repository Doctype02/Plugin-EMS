import React, { useId, useState } from 'react';
import { GrafanaTheme2 } from '@grafana/data';
import { css } from '@emotion/css';
import { useStyles2 } from '@grafana/ui';

export interface ChartSeries {
  name: string;
  color: string;
  points: Array<[number, number]>;
  dashed?: boolean;
  /** Relleno con degradado bajo la serie (además del área de la primera serie). */
  fill?: boolean;
}

interface Props {
  series: ChartSeries[];
  /** Líneas horizontales de referencia (umbral, límite). */
  rules?: Array<{ y: number; label: string; color: string }>;
  xLabel: (x: number) => string;
  yUnit: string;
  height?: number;
  /** Línea vertical (p. ej. «ahora»). */
  marker?: { x: number; label: string };
  /** Eje x fijo (si no, el rango de los datos). */
  xDomain?: [number, number];
  /** Ticks del eje x (si no, 5 equiespaciados). */
  xTicks?: number[];
  /** Rellena bajo la primera serie. */
  area?: boolean;
  /** Dibuja las series en escalones (potencia: cada escalón es un equipo que entra o sale). */
  step?: boolean;
}

/** Convierte una serie en escalones: mantiene el valor hasta el punto siguiente. */
function stepped(points: Array<[number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  points.forEach((p, i) => {
    if (i > 0) {
      out.push([p[0], points[i - 1][1]]);
    }
    out.push(p);
  });
  return out;
}

/** Gráfico de líneas liviano en SVG para las proyecciones (sin dependencias). */
export const MiniChart: React.FC<Props> = ({
  series,
  rules = [],
  xLabel,
  yUnit,
  height = 140,
  marker,
  xDomain,
  xTicks,
  area,
  step,
}) => {
  const styles = useStyles2(getStyles);
  const [hoverX, setHoverX] = useState<number | undefined>(undefined);
  const gid = useId().replace(/:/g, '');
  const W = 280;
  const H = height;
  const pad = { l: 30, r: 8, t: 18, b: 18 };
  const xs = series.flatMap((s) => s.points.map((p) => p[0]));
  const ys = [...series.flatMap((s) => s.points.map((p) => p[1])), ...rules.map((r) => r.y)];
  if (!xs.length) {
    return null;
  }
  const x0 = xDomain ? xDomain[0] : Math.min(...xs);
  const x1 = xDomain ? xDomain[1] : Math.max(...xs);
  const dataMin = Math.min(...ys);
  const dataMax = Math.max(...ys);
  // escala con pasos «redondos» (1, 2, 2.5, 5 × 10ⁿ) y 4 divisiones: ejes legibles como en un informe
  const rawSpan = Math.max(dataMax - Math.min(0, dataMin), 1e-6) * 1.06;
  const mag = 10 ** Math.floor(Math.log10(rawSpan / 4));
  const stepY = ([1, 2, 2.5, 5, 10].find((k) => k * mag * 4 >= rawSpan) ?? 10) * mag;
  const y0 = dataMin >= 0 ? 0 : Math.floor(dataMin / stepY) * stepY;
  const y1 = Math.max(y0 + stepY, Math.ceil((dataMax * 1.04) / stepY) * stepY);
  const sx = (x: number) => pad.l + ((x - x0) / Math.max(x1 - x0, 1e-9)) * (W - pad.l - pad.r);
  const sy = (y: number) => pad.t + (1 - (y - y0) / (y1 - y0)) * (H - pad.t - pad.b);
  const ticks: number[] = [];
  for (let v = y0; v <= y1 + stepY * 0.01; v += stepY) {
    ticks.push(v);
  }
  const xt = xTicks ?? [0, 0.25, 0.5, 0.75, 1].map((k) => x0 + (x1 - x0) * k);
  // lectura al pasar el cursor: el valor de cada serie en ese instante
  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / Math.max(r.width, 1)) * W;
    const x = x0 + ((px - pad.l) / (W - pad.l - pad.r)) * (x1 - x0);
    setHoverX(x < x0 || x > x1 ? undefined : x);
  };
  const readout =
    hoverX === undefined
      ? []
      : series
          .map((s) => ({ s, v: valueAt(s.points, hoverX, !!step) }))
          .filter((r): r is { s: ChartSeries; v: number } => r.v !== undefined);
  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        width="100%"
        className={styles.svg}
        role="img"
        onMouseMove={onMove}
        onMouseLeave={() => setHoverX(undefined)}
      >
        <defs>
          {series.map((s, i) => (
            <linearGradient key={s.name} id={`${gid}-g${i}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity={0.38} />
              <stop offset="100%" stopColor={s.color} stopOpacity={0.02} />
            </linearGradient>
          ))}
          <filter id={`${gid}-glow`} x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation={2.2} />
          </filter>
        </defs>
        {xt.map((x) => (
          <line key={`v${x}`} x1={sx(x)} x2={sx(x)} y1={pad.t} y2={H - pad.b} className={styles.gridV} />
        ))}
        {ticks.map((y, i) => (
          <g key={y}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(y)} y2={sy(y)} className={i === 0 ? styles.baseline : styles.grid} />
            {(ticks.length <= 6 || i % 2 === 0) && (
              <text x={pad.l - 4} y={sy(y) + 3} textAnchor="end" className={styles.axis}>
                {y.toFixed(stepY < 1 ? 1 : 0)}
              </text>
            )}
          </g>
        ))}
        {xt.map((x, i) => (
          <text
            key={x}
            x={sx(x)}
            y={H - 5}
            textAnchor={i === 0 ? 'start' : i === xt.length - 1 ? 'end' : 'middle'}
            className={styles.axis}
          >
            {xLabel(x)}
          </text>
        ))}
        {rules.map((r) => (
          <g key={r.label}>
            <line
              x1={pad.l}
              x2={W - pad.r}
              y1={sy(r.y)}
              y2={sy(r.y)}
              stroke={r.color}
              strokeDasharray="4 3"
              strokeWidth={1}
            />
            <rect
              x={W - pad.r - 4 - r.label.length * 5.1 - 6}
              y={sy(r.y) - 13}
              width={r.label.length * 5.1 + 8}
              height={11}
              rx={5.5}
              fill={r.color}
              opacity={0.16}
            />
            <text x={W - pad.r - 6} y={sy(r.y) - 4.8} textAnchor="end" className={styles.rule} fill={r.color}>
              {r.label}
            </text>
          </g>
        ))}
        {series.map((sr, i) =>
          (i === 0 ? area : sr.fill) && sr.points.length > 1 ? (
            <path
              key={`a${sr.name}`}
              d={`M${sx(sr.points[0][0])},${sy(Math.min(Math.max(y0, 0), y1))}L${(step ? stepped(sr.points) : sr.points)
                .map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`)
                .join('L')}L${sx(sr.points[sr.points.length - 1][0])},${sy(Math.min(Math.max(y0, 0), y1))}Z`}
              fill={`url(#${gid}-g${i})`}
            />
          ) : null
        )}
        {marker && (
          <g>
            {/* lo que falta del día, apenas sombreado */}
            <rect
              x={sx(marker.x)}
              y={pad.t}
              width={Math.max(0, W - pad.r - sx(marker.x))}
              height={H - pad.b - pad.t}
              className={styles.future}
            />
            <line x1={sx(marker.x)} x2={sx(marker.x)} y1={pad.t} y2={H - pad.b} className={styles.marker} />
            <rect
              x={sx(marker.x) - marker.label.length * 2.6 - 5}
              y={pad.t - 12}
              width={marker.label.length * 5.2 + 10}
              height={11}
              rx={5.5}
              className={styles.markerPill}
            />
            <text x={sx(marker.x)} y={pad.t - 3.8} textAnchor="middle" className={styles.markerText}>
              {marker.label}
            </text>
          </g>
        )}
        {series.map((s) => {
          const pts = (step ? stepped(s.points) : s.points)
            .map(([x, y]) => `${sx(x).toFixed(1)},${sy(y).toFixed(1)}`)
            .join(' ');
          return (
            <g key={s.name}>
              {!s.dashed && (
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={3}
                  opacity={0.35}
                  filter={`url(#${gid}-glow)`}
                  points={pts}
                />
              )}
              <polyline
                fill="none"
                stroke={s.color}
                strokeWidth={s.dashed ? 1.4 : 1.8}
                strokeDasharray={s.dashed ? '4 3' : undefined}
                strokeLinejoin="round"
                strokeLinecap="round"
                opacity={s.dashed ? 0.8 : 1}
                points={pts}
              />
            </g>
          );
        })}
        {/* punto vivo al final de cada serie continua (valor actual) */}
        {marker &&
          series
            .filter((s) => !s.dashed && s.points.length)
            .map((s) => {
              const [lx, ly] = s.points[s.points.length - 1];
              return (
                <g key={`end${s.name}`} pointerEvents="none">
                  <circle cx={sx(lx)} cy={sy(ly)} r={4.5} fill={s.color} opacity={0.25} />
                  <circle cx={sx(lx)} cy={sy(ly)} r={2.4} fill={s.color} className={styles.dot} />
                </g>
              );
            })}
        <text x={2} y={8} className={styles.axis}>
          {yUnit}
        </text>
        {readout.length > 0 && (
          <g pointerEvents="none">
            <line x1={sx(hoverX!)} x2={sx(hoverX!)} y1={pad.t} y2={H - pad.b} className={styles.cross} />
            {readout.map(({ s, v }) => (
              <circle key={s.name} cx={sx(hoverX!)} cy={sy(v)} r={3} fill={s.color} className={styles.dot} />
            ))}
          </g>
        )}
      </svg>
      {readout.length > 0 ? (
        <div className={styles.legend} data-testid="ems-chart-readout">
          <b>{xLabel(hoverX!)}</b>
          {readout.map(({ s, v }) => (
            <span key={s.name}>
              <i style={{ background: s.color }} /> {s.name} <b>{v.toFixed(Math.abs(v) < 10 ? 1 : 0)}</b> {yUnit}
            </span>
          ))}
        </div>
      ) : (
        series.length > 1 && (
          <div className={styles.legend}>
            {series.map((s) => (
              <span key={s.name}>
                <i style={{ background: s.color }} /> {s.name}
              </span>
            ))}
          </div>
        )
      )}
    </div>
  );
};

/** Valor de una serie en x: el último punto anterior (escalones) o la interpolación lineal. */
function valueAt(points: Array<[number, number]>, x: number, step: boolean): number | undefined {
  if (!points.length || x < points[0][0] || x > points[points.length - 1][0]) {
    return undefined;
  }
  let i = 0;
  while (i < points.length - 1 && points[i + 1][0] <= x) {
    i++;
  }
  const [xa, ya] = points[i];
  const next = points[i + 1];
  if (step || !next || next[0] === xa) {
    return ya;
  }
  return ya + ((next[1] - ya) * (x - xa)) / (next[0] - xa);
}

const getStyles = (theme: GrafanaTheme2) => ({
  svg: css`
    display: block;
  `,
  grid: css`
    stroke: ${theme.colors.border.weak};
    stroke-width: 0.6;
    stroke-dasharray: 2 3;
  `,
  gridV: css`
    stroke: ${theme.colors.border.weak};
    stroke-width: 0.5;
    opacity: 0.6;
  `,
  baseline: css`
    stroke: ${theme.colors.border.medium};
    stroke-width: 1;
  `,
  axis: css`
    font-size: 8.5px;
    font-variant-numeric: tabular-nums;
    fill: ${theme.colors.text.secondary};
  `,
  marker: css`
    stroke: ${theme.colors.text.secondary};
    stroke-width: 1;
    stroke-dasharray: 2 2;
  `,
  future: css`
    fill: ${theme.colors.text.primary};
    opacity: 0.03;
  `,
  markerPill: css`
    fill: ${theme.colors.background.canvas};
    stroke: ${theme.colors.border.medium};
    stroke-width: 0.8;
  `,
  markerText: css`
    font-size: 8px;
    font-weight: ${theme.typography.fontWeightMedium};
    fill: ${theme.colors.text.secondary};
  `,
  rule: css`
    font-size: 8.5px;
    font-weight: ${theme.typography.fontWeightMedium};
    font-variant-numeric: tabular-nums;
  `,
  cross: css`
    stroke: ${theme.colors.text.secondary};
    stroke-width: 1;
  `,
  dot: css`
    stroke: ${theme.colors.background.secondary};
    stroke-width: 1.5;
  `,
  legend: css`
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.spacing(0, 1.5)};
    min-height: 17px;
    font-size: 11px;
    font-variant-numeric: tabular-nums;
    color: ${theme.colors.text.secondary};
    b {
      color: ${theme.colors.text.primary};
      font-weight: 500;
    }
    i {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 2px;
      vertical-align: -1px;
      margin-right: 4px;
    }
  `,
});
