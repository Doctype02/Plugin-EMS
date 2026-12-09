/**
 * Gráficas del reporte PDF de Tiempo real, dibujadas sobre fondo blanco.
 *
 * Toma los mismos datos que muestra cada gráfica del dashboard (los resultados de la consulta del panel, que la
 * escena del dashboard ya tiene en memoria) y vuelve a dibujarla con el mismo componente ChartPanel, pero con el
 * tema claro de Grafana y al tamaño del hueco del PDF. Así el reporte se ve igual aunque Grafana esté en tema
 * oscuro, y el texto de los ejes queda legible.
 *
 * Si la escena no está disponible (otra versión de Grafana), se captura el panel tal como se ve en pantalla.
 */
import React, { useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { DataFrame, ThemeContext, createTheme } from '@grafana/data';
import { ChartPanel, ChartOptions } from './ChartPanel';

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));
const cuadro = () => new Promise((r) => requestAnimationFrame(() => r(undefined)));

export interface DatosPanel {
  id: number;
  titulo?: string;
  opciones: ChartOptions;
  series: DataFrame[];
}

export interface Imagen {
  png: string;
  /** Proporción ancho/alto de la imagen. */
  aspecto: number;
}

// ───────────────────────────── datos desde la escena del dashboard ─────────────────────────────

/* La escena del dashboard (Grafana ≥ 11.3) no es una API pública: se recorre con cuidado y, si cambia de forma,
   el reporte cae a la captura del panel en pantalla. */
type Nodo = { state?: Record<string, unknown> } & Record<string, unknown>;

function escena(): Nodo | undefined {
  return (window as unknown as { __grafanaSceneContext?: Nodo }).__grafanaSceneContext;
}

function buscarPanel(raiz: Nodo, clave: string): Nodo | undefined {
  const vistos = new Set<unknown>();
  const pila: unknown[] = [raiz];
  while (pila.length) {
    const o = pila.pop() as Nodo | undefined;
    if (!o || typeof o !== 'object' || vistos.has(o)) {
      continue;
    }
    vistos.add(o);
    const st = o.state;
    if (!st || typeof st !== 'object') {
      continue;
    }
    if (st.key === clave) {
      return o;
    }
    for (const v of Object.values(st)) {
      if (Array.isArray(v)) {
        pila.push(...v);
      } else if (v && typeof v === 'object') {
        pila.push(v);
      }
    }
  }
  return undefined;
}

interface Proveedor {
  state?: { data?: { series?: DataFrame[]; state?: string }; $data?: Proveedor };
}

function cadena(panel: Nodo): Proveedor[] {
  const out: Proveedor[] = [];
  let p = panel.state?.$data as Proveedor | undefined;
  for (let i = 0; p && i < 5; i++) {
    out.push(p);
    p = p.state?.$data;
  }
  return out;
}

const datosDe = (c: Proveedor[]) => c.find((p) => p.state?.data)?.state?.data;

/** Datos y opciones de cada gráfica; si el panel aún no consultó (fuera de pantalla), lo trae a la vista. */
export async function datosDePaneles(
  ids: number[],
  origen: HTMLElement | null
): Promise<Map<number, DatosPanel> | undefined> {
  const raiz = escena();
  if (!raiz) {
    return undefined;
  }
  const out = new Map<number, DatosPanel>();
  const scroller = contenedorScroll(origen);
  const pos = scroller.scrollTop;
  try {
    await recorrer(raiz);
  } finally {
    scroller.scrollTop = pos;
  }
  return out;

  async function recorrer(raiz: Nodo) {
    for (const id of ids) {
      try {
        const panel = buscarPanel(raiz, `panel-${id}`);
        if (!panel) {
          continue;
        }
        const c = cadena(panel);
        let d = datosDe(c);
        if (!d?.series?.length || d.state === 'Loading') {
          if (!d?.series?.length) {
            // panel todavía sin cargar (Grafana consulta al entrar en pantalla): se lleva a la vista un momento
            await llevarAPantalla(id, scroller);
          }
          for (let i = 0; i < 60; i++) {
            await espera(200);
            d = datosDe(c);
            if (d?.series?.length && d.state !== 'Loading') {
              break;
            }
          }
        }
        const copia = d?.series?.length
          ? // copia: Grafana reutiliza los arreglos de la consulta al refrescar el dashboard
            d.series.map((f) => ({ ...f, fields: f.fields.map((x) => ({ ...x, values: Array.from(x.values) })) }))
          : undefined;
        if (copia) {
          const st = panel.state ?? {};
          out.set(id, {
            id,
            titulo: typeof st.title === 'string' ? st.title : undefined,
            opciones: (st.options ?? {}) as ChartOptions,
            series: copia,
          });
        }
      } catch {
        /* ese panel queda para la captura en pantalla */
      }
    }
  }
}

// ───────────────────────────── dibujo con el tema claro ─────────────────────────────

/* La gráfica se dibuja con un portal del propio panel (mismo React que Grafana: un segundo árbol con
   react-dom/client empaquetado choca de versión), fuera de la pantalla, y se convierte en PNG. */

export interface Pedido {
  datos: DatosPanel;
  w: number;
  h: number;
  ahora?: number;
  listo: (img: Imagen | undefined) => void;
}

/** Dibuja una gráfica: la franja monta <LienzoGrafica> con el pedido y espera la imagen. */
export type Dibujante = (datos: DatosPanel, w: number, h: number, ahora?: number) => Promise<Imagen | undefined>;

export const LienzoGrafica: React.FC<{ pedido: Pedido }> = ({ pedido }) => {
  const caja = useRef<HTMLDivElement>(null);
  const tema = useMemo(() => createTheme({ colors: { mode: 'light' } }), []);
  const { datos, w, h, ahora, listo } = pedido;
  useEffect(() => {
    let vivo = true;
    (async () => {
      const { toPng } = await import('html-to-image');
      await cuadro();
      await cuadro();
      await espera(250);
      if (!vivo || !caja.current) {
        return;
      }
      // la leyenda puede ocupar más de una línea: se captura también lo que sobresale por debajo
      const alto = Math.max(h, Math.ceil(caja.current.scrollHeight));
      const png = await toPng(caja.current, { pixelRatio: 2.5, backgroundColor: '#ffffff', width: w, height: alto });
      listo({ png, aspecto: w / alto });
    })().catch(() => vivo && listo(undefined));
    return () => {
      vivo = false;
    };
  }, [pedido, w, h, listo]);
  return createPortal(
    <div
      style={{ position: 'fixed', left: -(w + 4000), top: 0, width: w, height: h, pointerEvents: 'none' }}
      aria-hidden
    >
      <ThemeContext.Provider value={tema}>
        <div
          ref={caja}
          style={{
            width: w,
            minHeight: h,
            overflow: 'visible',
            background: '#ffffff',
            color: tema.colors.text.primary,
            fontFamily: tema.typography.fontFamily,
            fontSize: 13,
          }}
        >
          <ChartPanel frames={datos.series} width={w} height={h} options={datos.opciones} now={ahora} />
        </div>
      </ThemeContext.Provider>
    </div>,
    document.body
  );
};

// ───────────────────────────── reserva: captura en pantalla ─────────────────────────────

function panelEnPantalla(id: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-viz-panel-key="panel-${id}"]`);
}

function contenedorScroll(desde: HTMLElement | null): HTMLElement {
  for (let el = desde?.parentElement ?? null; el; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 4) {
      return el;
    }
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** Lleva el panel a la vista (Grafana lo monta y consulta al entrar en pantalla) y espera a que cargue. */
async function llevarAPantalla(id: number, scroller: HTMLElement): Promise<HTMLElement | null> {
  let el = panelEnPantalla(id);
  for (let i = 0; !el && i < 40; i++) {
    const antes = scroller.scrollTop;
    scroller.scrollTop = antes + Math.max(200, scroller.clientHeight / 2);
    await espera(250);
    el = panelEnPantalla(id);
    if (!el && scroller.scrollTop === antes) {
      break;
    }
  }
  if (!el) {
    return null;
  }
  el.scrollIntoView({ block: 'center' });
  await espera(300);
  for (let i = 0; i < 40 && el.querySelector('[aria-label="Panel loading bar"]'); i++) {
    await espera(250);
  }
  return panelEnPantalla(id) ?? el;
}

/** Captura el contenido del panel (sin la cabecera) tal como se ve; se usa si no hay datos de la escena. */
export async function capturarPanel(
  id: number,
  origen: HTMLElement | null,
  fondo: string
): Promise<Imagen | undefined> {
  const { toPng } = await import('html-to-image');
  const scroller = contenedorScroll(origen);
  const pos = scroller.scrollTop;
  try {
    const el = await llevarAPantalla(id, scroller);
    if (!el) {
      return undefined;
    }
    await espera(400);
    const cont = el.querySelector<HTMLElement>('[data-testid="data-testid panel content"]') ?? el;
    const r = cont.getBoundingClientRect();
    if (r.width < 10 || r.height < 10) {
      return undefined;
    }
    const png = await toPng(cont, { pixelRatio: 2, backgroundColor: fondo });
    return { png, aspecto: r.width / r.height };
  } finally {
    scroller.scrollTop = pos;
  }
}
