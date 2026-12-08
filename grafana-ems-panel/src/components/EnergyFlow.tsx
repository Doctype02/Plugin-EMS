/**
 * Diagrama de flujo de energía (unifilar simplificado): las tres fuentes —red, planta de respaldo y paneles
 * solares— llegan al tablero del edificio a través de la transferencia automática; el UPS alimenta los
 * servidores. Las líneas activas se colorean y muestran la potencia; en un corte la red se apaga y la planta
 * toma la carga.
 */
import React, { useId } from 'react';
import { css, keyframes } from '@emotion/css';
import { useStyles2, useTheme2 } from '@grafana/ui';
import { Glyph, GlyphName } from './Glyph';
import { BACKUP } from 'building/model';
import { MeterState } from 'building/telemetry';

interface Props {
  meter?: MeterState;
  pv: boolean;
}

const C = { grid: '#A352CC', gen: '#FF780A', pv: '#E8B10C', ups: '#5794F2', load: '#73BF69' };

const flow = keyframes`
  to { stroke-dashoffset: -16; }
`;

const getStyles = () => ({
  flow: css`
    animation: ${flow} 0.9s linear infinite;
    @media (prefers-reduced-motion: reduce) {
      animation: none;
    }
  `,
});

/** Trazo ortogonal con esquinas redondeadas (r px) a partir de una lista de puntos. */
function rounded(pts: Array<[number, number]>, r = 6): string {
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [x, y] = pts[i];
    const [nx, ny] = pts[i + 1];
    const a = Math.min(r, Math.hypot(x - px, y - py) / 2);
    const b = Math.min(r, Math.hypot(nx - x, ny - y) / 2);
    const ux = Math.sign(x - px);
    const uy = Math.sign(y - py);
    const vx = Math.sign(nx - x);
    const vy = Math.sign(ny - y);
    d += ` L${x - ux * a},${y - uy * a} Q${x},${y} ${x + vx * b},${y + vy * b}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L${last[0]},${last[1]}`;
}

export const EnergyFlow: React.FC<Props> = ({ meter: m, pv }) => {
  const theme = useTheme2();
  const styles = useStyles2(getStyles);
  const gid = useId().replace(/:/g, '');
  if (!m || !BACKUP.enabled) {
    return null;
  }
  const off = theme.colors.border.medium;
  const ink = theme.colors.text.primary;
  const ink2 = theme.colors.text.secondary;
  const bg = theme.colors.background.primary;
  const mode = m.powerMode ?? (m.gridOk === false ? 'ups' : 'red');
  const gridKw = mode === 'red' ? Math.max(m.pGrid ?? m.pTotal, 0) : 0;
  const genKw = m.pGen ?? 0;
  const pvKw = m.pPv ?? 0;
  const dark = mode === 'ups' || mode === 'sin_energia';
  const kw = (v: number) => `${v.toFixed(v < 10 ? 1 : 0)} kW`;
  const fuel = Math.max(0, Math.min(100, m.genFuelPct ?? 100));

  const ICON: Record<string, GlyphName> = {
    Red: 'pylon',
    Planta: 'generator',
    Paneles: 'sun',
    Edificio: 'building',
    'UPS serv.': 'battery',
  };
  const node = (
    x: number,
    y: number,
    label: string,
    value: string,
    color: string,
    on: boolean,
    extra?: React.ReactNode
  ) => (
    <g transform={`translate(${x} ${y})`}>
      <rect width={86} height={40} rx={7} fill={bg} />
      {on && <rect width={86} height={40} rx={7} fill={`url(#${gid}-tint)`} style={{ color }} />}
      <rect
        width={86}
        height={40}
        rx={7}
        fill="none"
        stroke={on ? color : off}
        strokeWidth={on ? 1.4 : 1}
        strokeOpacity={on ? 0.9 : 1}
      />
      <rect x={6} y={6} width={18} height={18} rx={5} fill={on ? color : off} fillOpacity={on ? 0.18 : 0.35} />
      <Glyph name={ICON[label] ?? 'bolt'} x={9} y={9} size={12} color={on ? color : ink2} />
      <text x={29} y={18.5} fontSize={9.5} fill={ink2}>
        {label}
      </text>
      <text
        x={8}
        y={34}
        fontSize={12}
        fontWeight={600}
        fill={on ? ink : ink2}
        style={{ fontVariantNumeric: 'tabular-nums' }}
      >
        {value}
      </text>
      {extra}
    </g>
  );
  const wire = (pts: Array<[number, number]>, color: string, on: boolean) => {
    const d = rounded(pts);
    return (
      <g>
        {on && <path d={d} fill="none" stroke={color} strokeWidth={6} strokeOpacity={0.12} strokeLinecap="round" />}
        <path
          d={d}
          fill="none"
          stroke={on ? color : off}
          strokeWidth={on ? 2 : 1.2}
          strokeDasharray={on ? undefined : '3 3'}
          strokeLinecap="round"
        />
        {/* sentido del flujo: pulsos que avanzan por la línea activa */}
        {on && (
          <path
            d={d}
            fill="none"
            stroke="#fff"
            strokeOpacity={0.75}
            strokeWidth={2}
            strokeDasharray="2 14"
            strokeLinecap="round"
            className={styles.flow}
          />
        )}
      </g>
    );
  };

  return (
    <svg
      viewBox="0 0 300 168"
      width="100%"
      role="img"
      aria-label="Flujo de energía del edificio"
      data-testid="ems-energy-flow"
    >
      {/* fuentes → transferencia / tablero */}
      <defs>
        <linearGradient id={`${gid}-tint`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity={0.16} />
          <stop offset="100%" stopColor="currentColor" stopOpacity={0.03} />
        </linearGradient>
      </defs>
      {wire(
        [
          [92, 24],
          [128, 24],
          [128, 70],
          [150, 70],
        ],
        C.grid,
        gridKw > 0.05
      )}
      {wire(
        [
          [92, 84],
          [150, 84],
        ],
        C.gen,
        genKw > 0.05
      )}
      {pv &&
        wire(
          [
            [92, 144],
            [128, 144],
            [128, 98],
            [150, 98],
          ],
          C.pv,
          pvKw > 0.05
        )}
      {wire(
        [
          [190, 84],
          [212, 84],
        ],
        C.load,
        !dark && m.pTotal > 0.05
      )}
      {wire(
        [
          [252, 104],
          [252, 122],
        ],
        C.ups,
        (m.upsKw ?? m.pCritical ?? 0) > 0.05 && mode !== 'sin_energia'
      )}

      {node(6, 4, 'Red', mode === 'red' ? kw(gridKw) : 'Sin tensión', C.grid, gridKw > 0.05)}
      {node(
        6,
        64,
        'Planta',
        mode === 'generador' ? kw(genKw) : mode === 'red' ? 'En espera' : 'Sin servicio',
        C.gen,
        genKw > 0.05,
        // nivel de diésel
        <g transform="translate(72 8)">
          <rect width={8} height={24} rx={2} fill="none" stroke={off} />
          <rect
            x={1}
            y={1 + (22 * (100 - fuel)) / 100}
            width={6}
            height={(22 * fuel) / 100}
            rx={1}
            fill={fuel < 20 ? '#F2495C' : '#C9A227'}
          />
        </g>
      )}
      {pv && node(6, 124, 'Paneles', kw(pvKw), C.pv, pvKw > 0.05)}

      {/* transferencia automática */}
      <g transform="translate(150 62)">
        <rect
          width={40}
          height={44}
          rx={7}
          fill={bg}
          stroke={mode === 'generador' ? C.gen : mode === 'red' ? C.grid : off}
          strokeWidth={1.4}
        />
        <Glyph
          name="switch"
          x={14}
          y={3}
          size={12}
          color={mode === 'generador' ? C.gen : mode === 'red' ? C.grid : ink2}
        />
        <text x={20} y={24} fontSize={8.5} textAnchor="middle" fill={ink2}>
          Transf.
        </text>
        <text x={20} y={37} fontSize={10.5} fontWeight={700} textAnchor="middle" fill={ink}>
          {mode === 'generador' ? 'Planta' : mode === 'red' ? 'Red' : '—'}
        </text>
      </g>

      {node(212, 64, 'Edificio', dark ? '0 kW' : kw(m.pTotal), C.load, !dark && m.pTotal > 0.05)}
      {node(
        212,
        122,
        'UPS serv.',
        mode === 'sin_energia' ? 'Agotado' : mode === 'ups' ? `${(m.upsMinutes ?? 0).toFixed(0)} min` : 'En línea',
        C.ups,
        mode !== 'sin_energia'
      )}
    </svg>
  );
};
