/**
 * «Descargar PDF» del dashboard Tiempo real (franja «Qué se está simulando» con la opción «Botón PDF»).
 *
 * El PDF es la foto del día que se está simulando en el Edificio 3D en el momento de pulsar el botón:
 *  - cabecera con el día simulado, la hora hasta la que hay datos y cuándo se generó;
 *  - resumen en cifras (energía pagada, producción de los paneles, compra a la red, crédito solar, costo neto,
 *    consumo y solar en este momento, estado de la red), leído de las consultas de la propia franja: mismas
 *    consultas que los indicadores del dashboard, así que las cifras coinciden con lo que se ve;
 *  - los indicadores y las gráficas del Resumen tal como se ven en pantalla (captura de cada panel).
 */
import type { DataFrame } from '@grafana/data';

const OFF = 5 * 3_600_000; // Panamá = UTC−5 (sin horario de verano)
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const p2 = (n: number) => String(n).padStart(2, '0');

/** Paneles del Resumen de Tiempo real que van al PDF, en orden (id del panel en el dashboard). */
export const INDICADORES = [2, 3, 4, 5, 6];
export const GRAFICAS = [9, 211, 210, 212, 213];

export interface Resumen {
  energiaKwh?: number;
  solarKwh?: number;
  compraUsd?: number;
  creditoUsd?: number;
  consumoKw?: number;
  solarKw?: number;
  red?: number;
}

/** Último valor numérico de las tablas de una consulta (refId) de la franja. */
export function valorDe(series: DataFrame[], refId: string): number | undefined {
  let v: number | undefined;
  for (const f of series) {
    if (f.refId !== refId) {
      continue;
    }
    for (const field of f.fields) {
      if (field.type !== 'number') {
        continue;
      }
      const vals = field.values as ArrayLike<number | null | undefined>;
      for (let i = vals.length - 1; i >= 0; i--) {
        const x = vals[i];
        if (typeof x === 'number' && Number.isFinite(x)) {
          v = x;
          break;
        }
      }
    }
  }
  return v;
}

export function resumenDe(series: DataFrame[]): Resumen {
  return {
    energiaKwh: valorDe(series, 'ENERGIA'),
    solarKwh: valorDe(series, 'SOLAR_KWH'),
    compraUsd: valorDe(series, 'COMPRA'),
    creditoUsd: valorDe(series, 'CREDITO'),
    consumoKw: valorDe(series, 'CONSUMO'),
    solarKw: valorDe(series, 'SOLAR'),
    red: valorDe(series, 'RED'),
  };
}

export const ESTADO_RED: Record<number, string> = {
  1: 'Red normal',
  2: 'Planta de respaldo',
  3: 'Sólo UPS',
  0: 'Sin energía',
};

/** Número con separador de miles «,» y decimales «.» (como los muestra Grafana en el dashboard). */
export function num(v: number | undefined, dec: number): string {
  if (v === undefined || !Number.isFinite(v)) {
    return 'Sin datos';
  }
  return v.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
}

export const usd = (v: number | undefined) => (v === undefined ? 'Sin datos' : `$${num(v, 2)}`);

/** Filas «concepto · valor» del resumen del PDF. */
export function filasResumen(r: Resumen): Array<[string, string]> {
  const neto = r.compraUsd !== undefined ? r.compraUsd - (r.creditoUsd ?? 0) : undefined;
  const con = (v: number | undefined, dec: number, unidad: string) =>
    v === undefined ? 'Sin datos' : `${num(v, dec)} ${unidad}`;
  return [
    ['Energía hoy (consumo pagado: carga menos paneles)', con(r.energiaKwh, 0, 'kWh')],
    ['Producción de los paneles solares hoy', con(r.solarKwh, 1, 'kWh')],
    ['Compra a la red (lo que se paga hoy)', usd(r.compraUsd)],
    ['Crédito solar (excedente inyectado a 0.10 USD/kWh)', usd(r.creditoUsd)],
    ['Costo neto del día (compra menos crédito)', usd(neto)],
    ['Consumo en este momento', con(r.consumoKw, 1, 'kW')],
    ['Solar en este momento', con(r.solarKw, 1, 'kW')],
    ['Red', r.red === undefined ? 'Sin datos' : (ESTADO_RED[Math.round(r.red)] ?? `Código ${r.red}`)],
  ];
}

/** «lunes 08/12/2026» y «14:35» del instante simulado (hora de Panamá). */
export function fechaSim(t: number): { dia: string; hora: string; iso: string } {
  const l = new Date(t - OFF);
  const y = l.getUTCFullYear();
  const m = p2(l.getUTCMonth() + 1);
  const d = p2(l.getUTCDate());
  return {
    dia: `${DIAS[l.getUTCDay()]} ${d}/${m}/${y}`,
    hora: `${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())}`,
    iso: `${y}-${m}-${d}`,
  };
}

/** Nombre del archivo: reporte-tiempo-real-2026-12-08-1435.pdf (día y hora simulados). */
export function nombreArchivo(t: number): string {
  const f = fechaSim(t);
  return `reporte-tiempo-real-${f.iso}-${f.hora.replace(':', '')}.pdf`;
}

/** Hora local del navegador para «Generado el …». */
export function generado(d: Date): string {
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** Texto apto para las fuentes estándar del PDF (sin subíndices). */
export const pdfTexto = (s: string) => s.replace(/₂/g, '2');

// ───────────────────────────── captura de los paneles ─────────────────────────────

const espera = (ms: number) => new Promise((r) => setTimeout(r, ms));

function buscarPanel(id: number): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[data-viz-panel-key="panel-${id}"]`);
}

/** Contenedor que desplaza el dashboard (Grafana carga los paneles al entrar en pantalla). */
function contenedorScroll(desde: HTMLElement | null): HTMLElement {
  for (let el = desde?.parentElement ?? null; el; el = el.parentElement) {
    const oy = getComputedStyle(el).overflowY;
    if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 4) {
      return el;
    }
  }
  return (document.scrollingElement as HTMLElement) ?? document.documentElement;
}

/** Lleva el panel a la pantalla y espera a que termine su consulta. */
async function asegurarPanel(id: number, scroller: HTMLElement): Promise<HTMLElement | null> {
  let el = buscarPanel(id);
  for (let i = 0; !el && i < 40; i++) {
    // todavía sin montar: bajar media pantalla y esperar a que Grafana lo cargue
    const antes = scroller.scrollTop;
    scroller.scrollTop = antes + Math.max(200, scroller.clientHeight / 2);
    await espera(250);
    el = buscarPanel(id);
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
  await espera(400); // últimas animaciones de la gráfica
  return buscarPanel(id) ?? el;
}

export interface Captura {
  id: number;
  png: string;
  w: number;
  h: number;
}

/** Captura cada panel (PNG ×2) tal como se ve; los que no aparecen se omiten. */
export async function capturarPaneles(ids: number[], origen: HTMLElement | null, fondo: string): Promise<Captura[]> {
  const { toPng, getFontEmbedCSS } = await import('html-to-image');
  const scroller = contenedorScroll(origen);
  const pos = scroller.scrollTop;
  const out: Captura[] = [];
  let fuentes: string | undefined;
  try {
    for (const id of ids) {
      const el = await asegurarPanel(id, scroller);
      if (!el) {
        continue;
      }
      const r = el.getBoundingClientRect();
      if (r.width < 10 || r.height < 10) {
        continue;
      }
      if (fuentes === undefined) {
        fuentes = await getFontEmbedCSS(el).catch(() => '');
      }
      const png = await toPng(el, {
        pixelRatio: 2,
        backgroundColor: fondo,
        fontEmbedCSS: fuentes,
        // sin el menú del panel ni los avisos que aparecen al pasar el ratón
        filter: (n) =>
          !(
            n instanceof HTMLElement &&
            (n.dataset.testid === 'panel-menu-button' || n.classList.contains('show-on-hover'))
          ),
      });
      out.push({ id, png, w: r.width, h: r.height });
    }
  } finally {
    scroller.scrollTop = pos;
  }
  return out;
}

// ───────────────────────────── armado del PDF ─────────────────────────────

export interface Reporte {
  tSim: number;
  resumen: Resumen;
  indicadores: Captura[];
  graficas: Captura[];
  ahora?: Date;
}

/** Arma el PDF (A4 apaisado) y lo descarga. */
export async function descargarPdf(rep: Reporte): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 12;
  const ancho = W - 2 * M;
  const f = fechaSim(rep.tSim);
  let y = M;

  const pie = () => {
    const n = doc.getNumberOfPages();
    for (let i = 1; i <= n; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(120);
      doc.text(pdfTexto(`EMS del edificio · Tiempo real · ${f.dia}`), M, H - 6);
      doc.text(`Página ${i} de ${n}`, W - M, H - 6, { align: 'right' });
    }
  };

  // cabecera
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(20);
  doc.text('Reporte del día · EMS del edificio', M, y + 6);
  y += 12;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(11);
  doc.setTextColor(40);
  doc.text(`Día simulado: ${f.dia} · datos hasta las ${f.hora} (hora de Panamá)`, M, y);
  y += 5.5;
  doc.setFontSize(9);
  doc.setTextColor(110);
  doc.text(`Generado el ${generado(rep.ahora ?? new Date())} desde el dashboard Tiempo real (pestaña Resumen)`, M, y);
  y += 7;

  // resumen en cifras
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(20);
  doc.text('Resumen del día', M, y);
  y += 3;
  const filas = filasResumen(rep.resumen);
  const alto = 6.2;
  const col = M + 120;
  doc.setFontSize(10);
  filas.forEach(([k, v], i) => {
    const yy = y + i * alto;
    if (i % 2 === 0) {
      doc.setFillColor(242, 244, 247);
      doc.rect(M, yy, 170, alto, 'F');
    }
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(50);
    doc.text(pdfTexto(k), M + 2, yy + 4.3);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20);
    doc.text(pdfTexto(v), col + 48, yy + 4.3, { align: 'right' });
  });
  y += filas.length * alto + 6;

  // imágenes: cada una a lo ancho disponible, de dos en dos si caben (como en el dashboard)
  const poner = (caps: Captura[], porFila: number, titulo?: string, altoMax = H - 2 * M - 10) => {
    if (!caps.length) {
      return;
    }
    if (titulo) {
      if (y + 20 > H - M) {
        doc.addPage();
        y = M;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(20);
      doc.text(titulo, M, y);
      y += 3;
    }
    const gap = 4;
    for (let i = 0; i < caps.length; i += porFila) {
      const fila = caps.slice(i, i + porFila);
      const totalW = fila.reduce((s, c) => s + c.w, 0);
      const disponible = ancho - gap * (fila.length - 1);
      let escala = disponible / totalW;
      let h = Math.max(...fila.map((c) => c.h * escala));
      const maxH = altoMax;
      if (h > maxH) {
        escala *= maxH / h;
        h = maxH;
      }
      if (y + h > H - M - 6) {
        doc.addPage();
        y = M;
      }
      // fila más estrecha que la página (alto limitado): centrada
      let x = M + (disponible - totalW * escala) / 2;
      for (const c of fila) {
        const w = c.w * escala;
        doc.addImage(c.png, 'PNG', x, y, w, c.h * escala, undefined, 'FAST');
        x += w + gap;
      }
      y += h + gap;
    }
  };

  poner(rep.indicadores, rep.indicadores.length, 'Indicadores en este momento');
  // «Consumo del día» a lo ancho; las demás de dos en dos
  const [primera, ...resto] = rep.graficas;
  if (primera) {
    doc.addPage();
    y = M;
    // alto limitado para que quepa debajo la primera pareja de gráficas
    poner([primera], 1, 'Gráficas del día', 82);
  }
  poner(resto, 2);

  if (!rep.indicadores.length && !rep.graficas.length) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(150, 60, 60);
    doc.text('No se pudieron capturar las gráficas del dashboard.', M, y);
  }
  pie();
  doc.save(nombreArchivo(rep.tSim));
}
