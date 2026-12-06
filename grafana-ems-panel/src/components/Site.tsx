/**
 * Entorno de la vista de conjunto: terreno que se funde con el fondo, acera, jardines, calle, árboles y la
 * sombra que proyecta el volumen del edificio. Todo se coloca en el plano rotado (origen en el centro del
 * edificio), así queda siempre detrás o a los lados del volumen en cualquier orientación y nunca tapa las
 * fachadas visibles ni los rótulos.
 *
 * También define los degradados de reflejo del muro cortina: van en coordenadas de pantalla sobre la caja
 * del edificio, de modo que el reflejo del cielo es continuo de una planta a otra (como en un render real).
 */
import React from 'react';
import { BUILDING } from 'building/model';
import { IsoConfig, Pt, path, project } from 'building/iso';
import { Materials, faceColor, lit } from 'building/materials';

/** Dirección de la sombra en el plano rotado (m de desplazamiento por m de altura). Luz desde la izquierda. */
export const SHADOW_DIR = { x: 0.62, y: 0.3 };

const HW = BUILDING.width / 2;
const HD = BUILDING.depth / 2;

/** Envolvente convexa (cadena monótona) de puntos de pantalla. */
export function hull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a.x - b.x || a.y - b.y);
  if (p.length < 3) {
    return p;
  }
  const cross = (o: Pt, a: Pt, b: Pt) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) {
      lower.pop();
    }
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (let i = p.length - 1; i >= 0; i--) {
    const q = p[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) {
      upper.pop();
    }
    upper.push(q);
  }
  upper.pop();
  lower.pop();
  return lower.concat(upper);
}

/** Sombra proyectada en el suelo por un rectángulo del plano rotado de altura h (m). */
export function castShadow(x0: number, y0: number, x1: number, y1: number, h: number, cfg: IsoConfig, z = 0): Pt[] {
  const base: Array<[number, number]> = [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];
  const pts: Pt[] = [];
  for (const [x, y] of base) {
    pts.push(project(x, y, z, cfg.scale));
    pts.push(project(x + h * SHADOW_DIR.x, y + h * SHADOW_DIR.y, z, cfg.scale));
  }
  return hull(pts);
}

/** Caja en el plano rotado: caras superior, frontal (y' mínimo) y lateral (x' máximo) en pantalla. */
function rbox(x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, cfg: IsoConfig) {
  const P = (x: number, y: number, z: number) => project(x, y, z, cfg.scale);
  return {
    top: [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)],
    front: [P(x0, y0, z0), P(x1, y0, z0), P(x1, y0, z1), P(x0, y0, z1)],
    side: [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)],
  };
}

/** Caja sólida con la luz de la escena. */
function solidBox(b: ReturnType<typeof rbox>, color: string, key: string, top?: string) {
  return (
    <g key={key}>
      <path d={path(b.front)} fill={faceColor(color, 'front')} />
      <path d={path(b.side)} fill={faceColor(color, 'side')} />
      <path d={path(b.top)} fill={top ?? color} />
    </g>
  );
}

/** Auto estilizado a lo largo de x' (carrocería, cabina con vidrios, sombra). */
function car(x: number, y: number, color: string, cfg: IsoConfig, M: Materials, key: string) {
  const L = 4.4;
  const Wd = 1.8;
  const glass = M.dark ? '#22303f' : '#5d7389';
  const body = rbox(x, y, x + L, y + Wd, 0.25, 0.95, cfg);
  const cab = rbox(x + 1.1, y + 0.12, x + 3.3, y + Wd - 0.12, 0.95, 1.45, cfg);
  const sh = rbox(x - 0.1, y - 0.1, x + L + 0.5, y + Wd + 0.3, 0, 0, cfg);
  return (
    <g key={key}>
      <path d={path(sh.top)} fill="#000" opacity={M.shadowOpacity * 0.9} />
      {solidBox(body, color, 'b', lit(color, 1.12))}
      <path d={path(cab.front)} fill={glass} />
      <path d={path(cab.side)} fill={lit(glass, 0.85)} />
      <path d={path(cab.top)} fill={lit(color, 1.05)} />
    </g>
  );
}

/** Farola: poste, brazo y luminaria (encendida de noche con su halo en el suelo). */
function lamp(x: number, y: number, cfg: IsoConfig, M: Materials, night: boolean, idPrefix: string, key: string) {
  const s = cfg.scale;
  const base = project(x, y, 0, s);
  const top = project(x, y, 5, s);
  const head = project(x + 0.9, y, 4.9, s);
  const pole = M.dark ? '#7b828b' : '#6b727b';
  const pool = project(x + 0.9, y, 0, s);
  return (
    <g key={key}>
      {night && (
        <ellipse cx={pool.x} cy={pool.y} rx={s * 3} ry={s * 1.5} fill={`url(#${idPrefix}-glow)`} opacity={0.8} />
      )}
      <path
        d={`M${base.x},${base.y}L${top.x},${top.y}L${head.x},${head.y}`}
        fill="none"
        stroke={pole}
        strokeWidth={s * 0.12}
        strokeLinejoin="round"
      />
      <ellipse cx={head.x} cy={head.y + s * 0.08} rx={s * 0.35} ry={s * 0.16} fill={night ? '#ffe9a8' : pole} />
    </g>
  );
}

/**
 * Marquesina del acceso principal en la fachada frontal de la planta baja: losa delgada de vidrio y acero
 * sobre dos columnas, frente al camino de entrada.
 */
export const Canopy: React.FC<{ cfg: IsoConfig; M: Materials; night: boolean }> = ({ cfg, M, night }) => {
  const y0 = -HD - 2.4;
  const y1 = -HD;
  const steel = M.dark ? '#9aa1aa' : '#d9dcdf';
  const slab = rbox(-3.2, y0, 3.2, y1, 2.55, 2.75, cfg);
  const cols = [-2.8, 2.6].map((x) => rbox(x, y0 + 0.3, x + 0.18, y0 + 0.48, 0, 2.55, cfg));
  const glow = night ? rbox(-3, y0 + 0.2, 3, y1, 2.548, 2.55, cfg) : undefined;
  return (
    <g pointerEvents="none" data-testid="ems-canopy">
      {cols.map((c, i) => solidBox(c, steel, `col${i}`))}
      {solidBox(slab, steel, 'slab', lit(steel, 1.08))}
      {glow && <path d={path(glow.front)} fill="#ffe9a8" opacity={0.6} />}
    </g>
  );
};

interface Tree {
  x: number;
  y: number;
  /** Altura total (m). */
  h: number;
  kind: 'round' | 'palm';
}

/** Árboles del plano rotado: hilera tras el edificio, a su izquierda, y algunos junto a la calle. */
const TREES: Tree[] = [
  // detrás a la derecha (y' alto)
  { x: -HW - 2, y: HD + 5.2, h: 5.2, kind: 'round' },
  { x: -HW + 5, y: HD + 5.6, h: 6, kind: 'round' },
  { x: -HW + 12, y: HD + 5.2, h: 5.4, kind: 'palm' },
  { x: -HW + 19, y: HD + 5.6, h: 6.2, kind: 'round' },
  { x: HW + 4.5, y: HD + 4.8, h: 5, kind: 'round' },
  // detrás a la izquierda (x' bajo)
  { x: -HW - 5.2, y: HD - 3, h: 5.6, kind: 'round' },
  { x: -HW - 5.6, y: HD - 10, h: 6.4, kind: 'palm' },
  { x: -HW - 5.2, y: HD - 17, h: 5.4, kind: 'round' },
  // esquina delantera izquierda, junto a la calle
  { x: -HW - 5.2, y: -HD - 4.2, h: 5.8, kind: 'palm' },
  { x: -HW - 1.5, y: -HD - 5.2, h: 4.6, kind: 'round' },
];

/** Profundidad de un punto del plano rotado (mayor = más al fondo), como `Prism.depth`. */
const depthOf = (x: number, y: number) => y - x;

interface SiteProps {
  cfg: IsoConfig;
  M: Materials;
  idPrefix: string;
  /** Altura del volumen (m) para la sombra. */
  height: number;
  night: boolean;
}

/** Terreno, calle, jardines y sombra del edificio (se dibuja antes del volumen). */
export const SiteGround: React.FC<SiteProps> = ({ cfg, M, idPrefix, height, night }) => {
  const s = cfg.scale;
  const P = (x: number, y: number, z = 0) => project(x, y, z, s);
  const quad = (x0: number, y0: number, x1: number, y1: number, z = 0) => [
    P(x0, y0, z),
    P(x1, y0, z),
    P(x1, y1, z),
    P(x0, y1, z),
  ];
  const R = 30;
  const sidewalk = 1.6;
  const lawn = 7.2;
  const roadY0 = -HD - lawn - 0.4;
  const roadY1 = roadY0 - 7;
  // marcas de la calle (línea discontinua central)
  const dashes: string[] = [];
  for (let x = -R; x < R; x += 3) {
    dashes.push(path(quad(x, (roadY0 + roadY1) / 2 - 0.08, x + 1.6, (roadY0 + roadY1) / 2 + 0.08)));
  }
  const shadow = castShadow(-HW, -HD, HW, HD, height, cfg, 0);
  return (
    <g pointerEvents="none" data-testid="ems-site">
      {/* terreno amplio: se desvanece hacia el fondo */}
      <path d={path(quad(-R, -R, R, R, -0.08))} fill={`url(#${idPrefix}-groundFade)`} />
      {/* calle con bordillo y marcas */}
      <path d={path(quad(-R, roadY1, R, roadY0, -0.07))} fill={`url(#${idPrefix}-roadFade)`} />
      <path d={dashes.join('')} fill={M.dark ? '#d8c27a' : '#f4f1e6'} opacity={0.5} />
      <path
        d={path(quad(-R, roadY0, R, roadY0 + 0.4, -0.065))}
        fill={lit(M.ground, M.dark ? 1.35 : 1.04)}
        opacity={0.8}
      />
      {/* jardines alrededor del edificio */}
      <path d={path(quad(-HW - lawn, -HD - lawn, HW + lawn, HD + lawn, -0.06))} fill={`url(#${idPrefix}-lawnFade)`} />
      {/* caminos de acceso: al frente y al patio técnico */}
      <path d={path(quad(-3, -HD - lawn - 0.4, 3, -HD, -0.055))} fill={M.ground} />
      <path d={path(quad(HW, -HD + 1.5, HW + lawn, -HD + 4.5, -0.055))} fill={M.ground} />
      {/* acera / plaza pavimentada */}
      <path d={path(quad(-HW - sidewalk, -HD - sidewalk, HW + sidewalk, HD + sidewalk, -0.05))} fill={M.ground} />
      <path
        d={path(quad(-HW - sidewalk, -HD - sidewalk, HW + sidewalk, HD + sidewalk, -0.05))}
        fill="none"
        stroke={M.groundEdge}
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      {/* farolas junto a la acera de la calle y autos estacionados / en la vía */}
      {[-28, -18, -8].map((x, i) => lamp(x, roadY0 + 0.6, cfg, M, night, idPrefix, `lp${i}`))}
      {car(-17, roadY1 + 1.2, M.dark ? '#8e1f2a' : '#b8323e', cfg, M, 'car1')}
      {car(-10, roadY0 - 3.2, M.dark ? '#c9ccd1' : '#e7e9ec', cfg, M, 'car2')}
      {car(-26, roadY0 - 3.1, M.dark ? '#2f4f7a' : '#3e6aa5', cfg, M, 'car3')}
      {/* sombra proyectada del volumen (suave) */}
      <path
        d={path(shadow)}
        fill="#000"
        opacity={night ? M.shadowOpacity * 0.45 : M.shadowOpacity * 1.05}
        filter={`url(#${idPrefix}-soft)`}
      />
    </g>
  );
};

/** Árbol en pantalla: sombra en el suelo, tronco y copa con luz desde arriba a la izquierda. */
function treeEl(t: Tree, cfg: IsoConfig, M: Materials, idPrefix: string, key: string) {
  const s = cfg.scale;
  const base = project(t.x, t.y, 0, s);
  const sh = project(t.x + t.h * SHADOW_DIR.x * 0.7, t.y + t.h * SHADOW_DIR.y * 0.7, 0, s);
  const trunk = M.dark ? '#5a4a3a' : '#7a6249';
  if (t.kind === 'palm') {
    const top = project(t.x, t.y, t.h, s);
    const r = s * 1.6;
    const frond = (a: number) => {
      const dx = Math.cos(a) * r;
      const dy = Math.sin(a) * r * 0.55;
      return `M${top.x},${top.y} Q${top.x + dx * 0.6},${top.y + dy * 0.6 - r * 0.45} ${top.x + dx},${top.y + dy + r * 0.25}`;
    };
    return (
      <g key={key}>
        <ellipse
          cx={(base.x + sh.x) / 2}
          cy={(base.y + sh.y) / 2}
          rx={s * 1.4}
          ry={s * 0.6}
          fill="#000"
          opacity={M.shadowOpacity * 0.7}
        />
        <path
          d={`M${base.x - s * 0.12},${base.y} Q${base.x + s * 0.5},${(base.y + top.y) / 2} ${top.x},${top.y} L${top.x + s * 0.1},${top.y} Q${base.x + s * 0.6},${(base.y + top.y) / 2} ${base.x + s * 0.12},${base.y}Z`}
          fill={trunk}
        />
        {Array.from({ length: 9 }, (_, i) => (
          <path
            key={i}
            d={frond((i / 9) * Math.PI * 2 + 0.3)}
            fill="none"
            stroke={i % 2 ? M.leaf : M.leafHi}
            strokeWidth={s * 0.32}
            strokeLinecap="round"
          />
        ))}
      </g>
    );
  }
  const trunkTop = project(t.x, t.y, t.h * 0.45, s);
  const c = project(t.x, t.y, t.h * 0.68, s);
  const r = s * t.h * 0.27;
  return (
    <g key={key}>
      <ellipse
        cx={(base.x + sh.x) / 2}
        cy={(base.y + sh.y) / 2}
        rx={r * 1.25}
        ry={r * 0.55}
        fill="#000"
        opacity={M.shadowOpacity * 0.8}
      />
      <path
        d={`M${base.x - s * 0.13},${base.y}L${trunkTop.x - s * 0.07},${trunkTop.y}L${trunkTop.x + s * 0.07},${trunkTop.y}L${base.x + s * 0.13},${base.y}Z`}
        fill={trunk}
      />
      <circle cx={c.x + r * 0.45} cy={c.y + r * 0.2} r={r * 0.72} fill={lit(M.leaf, 0.8)} />
      <circle cx={c.x - r * 0.4} cy={c.y + r * 0.15} r={r * 0.7} fill={`url(#${idPrefix}-leaf)`} />
      <circle cx={c.x} cy={c.y - r * 0.3} r={r * 0.78} fill={`url(#${idPrefix}-leaf)`} />
      <circle cx={c.x - r * 0.25} cy={c.y - r * 0.55} r={r * 0.32} fill={M.leafHi} opacity={0.45} />
    </g>
  );
}

/**
 * Árboles del entorno. Todos quedan detrás o a la izquierda del volumen en pantalla, así que se dibujan antes
 * del edificio (ordenados de atrás hacia adelante) y nunca tapan fachadas ni rótulos.
 */
export const Trees: React.FC<{ cfg: IsoConfig; M: Materials; idPrefix: string }> = ({ cfg, M, idPrefix }) => (
  <g pointerEvents="none" data-testid="ems-trees">
    {[...TREES]
      .sort((a, b) => depthOf(b.x, b.y) - depthOf(a.x, a.y))
      .map((t, i) => treeEl(t, cfg, M, idPrefix, `t${i}`))}
  </g>
);

/**
 * Degradados del entorno y del muro cortina. `box` es la caja del edificio en pantalla (unidades del SVG):
 * el reflejo recorre todo el volumen en diagonal, con una franja brillante como la de un cielo despejado.
 */
export const SiteDefs: React.FC<{
  id: string;
  M: Materials;
  box: { x: number; y: number; w: number; h: number };
  night: boolean;
  sky: { top: string; bottom: string };
}> = ({ id, M, box, night, sky }) => {
  const dark = M.dark;
  const g = dark
    ? night
      ? { hi: '#2a3a50', base: '#141d29', deep: '#0d131b', streak: '#3a4e68' }
      : { hi: '#7d9cbb', base: '#34506c', deep: '#22374c', streak: '#b4cde3' }
    : night
      ? { hi: '#56708c', base: '#2b3b4e', deep: '#1f2b39', streak: '#6e88a4' }
      : { hi: '#d6e5f2', base: '#86a6c4', deep: '#5f7f9e', streak: '#f4f9fd' };
  const x0 = box.x;
  const y0 = box.y;
  const x1 = box.x + box.w;
  const y1 = box.y + box.h;
  return (
    <defs>
      {/* cara frontal (más iluminada): cielo arriba, franja brillante en diagonal */}
      <linearGradient
        id={`${id}-cwFront`}
        gradientUnits="userSpaceOnUse"
        x1={x0}
        y1={y0}
        x2={x1 * 0.4 + x0 * 0.6}
        y2={y1}
      >
        <stop offset="0%" stopColor={g.hi} />
        <stop offset="28%" stopColor={g.base} />
        <stop offset="40%" stopColor={g.streak} />
        <stop offset="47%" stopColor={g.hi} />
        <stop offset="60%" stopColor={g.base} />
        <stop offset="78%" stopColor={g.deep} />
        <stop offset="88%" stopColor={g.base} />
        <stop offset="100%" stopColor={g.deep} />
      </linearGradient>
      {/* cara lateral (en sombra): más oscura, reflejo más débil */}
      <linearGradient
        id={`${id}-cwSide`}
        gradientUnits="userSpaceOnUse"
        x1={x1}
        y1={y0}
        x2={x0 * 0.35 + x1 * 0.65}
        y2={y1}
      >
        <stop offset="0%" stopColor={lit(g.hi, 0.8)} />
        <stop offset="30%" stopColor={lit(g.base, 0.78)} />
        <stop offset="45%" stopColor={lit(g.streak, 0.72)} />
        <stop offset="55%" stopColor={lit(g.base, 0.75)} />
        <stop offset="100%" stopColor={lit(g.deep, 0.8)} />
      </linearGradient>
      {/* terreno, jardín y calle: se funden con el fondo */}
      <radialGradient
        id={`${id}-groundFade`}
        gradientUnits="userSpaceOnUse"
        cx={0}
        cy={0}
        r={1}
        gradientTransform={`translate(${(x0 + x1) / 2} ${y1 - box.h * 0.12}) scale(${box.w * 0.85} ${box.w * 0.45})`}
      >
        <stop offset="0%" stopColor={dark ? '#262b31' : '#e2e5e1'} />
        <stop offset="60%" stopColor={dark ? '#20242a' : '#e9ebe8'} stopOpacity={0.85} />
        <stop offset="100%" stopColor={sky.bottom} stopOpacity={0} />
      </radialGradient>
      <radialGradient
        id={`${id}-lawnFade`}
        gradientUnits="userSpaceOnUse"
        cx={0}
        cy={0}
        r={1}
        gradientTransform={`translate(${(x0 + x1) / 2} ${y1 - box.h * 0.15}) scale(${box.w * 0.7} ${box.w * 0.38})`}
      >
        <stop offset="0%" stopColor={dark ? '#34503a' : '#a9c79b'} />
        <stop offset="75%" stopColor={dark ? '#2c4231' : '#b7d1aa'} />
        <stop offset="100%" stopColor={dark ? '#26362b' : '#c9dcbf'} stopOpacity={0.6} />
      </radialGradient>
      <radialGradient
        id={`${id}-roadFade`}
        gradientUnits="userSpaceOnUse"
        cx={0}
        cy={0}
        r={1}
        gradientTransform={`translate(${x0 + box.w * 0.3} ${y1}) scale(${box.w * 0.75} ${box.w * 0.42})`}
      >
        <stop offset="0%" stopColor={dark ? '#2e3238' : '#9da3aa'} />
        <stop offset="70%" stopColor={dark ? '#2a2e33' : '#a9aeb4'} stopOpacity={0.9} />
        <stop offset="100%" stopColor={dark ? '#2a2e33' : '#b9bdc2'} stopOpacity={0} />
      </radialGradient>
    </defs>
  );
};
