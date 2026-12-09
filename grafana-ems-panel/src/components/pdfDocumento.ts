/**
 * Armado del reporte PDF de Tiempo real (A4 apaisado, 2 páginas).
 *
 *  Página 1: cabecera con la identidad del edificio y el día simulado, datos del reporte, cinco indicadores clave,
 *            balance económico y energético del día, notas de cálculo y la gráfica «Consumo del día».
 *  Página 2: las otras cuatro gráficas del Resumen en una cuadrícula de 2×2.
 *  Todas:    pie con el edificio, la fecha de generación y «Página n de N».
 *
 * Las gráficas llegan ya dibujadas (pdfGraficas.tsx); aquí sólo se colocan, con su título y subtítulo.
 */
import type { jsPDF as JsPdf } from 'jspdf';
import {
  GRAFICAS,
  INFO_GRAFICA,
  Resumen,
  con,
  derivados,
  estadoRed,
  fechaSim,
  generado,
  nombreArchivo,
  num,
  usd,
} from './pdfReport';
import type { Dibujante, Imagen } from './pdfGraficas';

type Rgb = [number, number, number];
const C = {
  marino: [16, 37, 66] as Rgb,
  acento: [47, 128, 237] as Rgb,
  texto: [28, 33, 40] as Rgb,
  gris: [96, 106, 120] as Rgb,
  grisClaro: [150, 158, 170] as Rgb,
  linea: [218, 223, 230] as Rgb,
  fondo: [245, 247, 250] as Rgb,
  azul: [47, 128, 237] as Rgb,
  solar: [224, 158, 10] as Rgb,
  verde: [46, 158, 91] as Rgb,
  morado: [140, 90, 200] as Rgb,
  naranja: [232, 137, 12] as Rgb,
  rojo: [214, 69, 69] as Rgb,
  azulCabecera: [157, 184, 217] as Rgb,
};

const EDIFICIO = 'Edificio de oficinas · Ciudad de Panamá';
const SISTEMA = 'Sistema de gestión de energía (EMS)';

export interface Reporte {
  tSim: number;
  resumen: Resumen;
  /** Gráficas por id de panel (las que falten se marcan «Sin datos»). */
  graficas: Map<number, Imagen>;
  /** Títulos de los paneles tal como están en el dashboard. */
  titulos?: Map<number, string>;
  ahora?: Date;
}

/** Hueco de cada gráfica en el PDF (mm); pdfGraficas dibuja a esa proporción. */
export const HUECOS = {
  principal: { w: 166, h: 92 },
  cuadricula: { w: 130.5, h: 70 },
};

const colorRed = (v: number | undefined): Rgb => {
  switch (v === undefined ? -1 : Math.round(v)) {
    case 1:
      return C.verde;
    case 2:
      return C.naranja;
    case 3:
    case 0:
      return C.rojo;
    default:
      return C.grisClaro;
  }
};

/* Píxeles por mm al dibujar: la grande con texto de unos 8 pt; las de la cuadrícula un poco más densas para que
   quepan los rótulos «ahora» y «pronóstico». */
const PX_MM = { principal: 4.4, cuadricula: 4.8 };

/**
 * Prepara las gráficas y descarga el PDF. Cada gráfica se vuelve a dibujar con el tema claro a partir de los
 * datos del panel; si no se pueden leer, se usa la captura del panel en pantalla.
 */
export async function generarReporte(p: {
  tSim: number;
  resumen: Resumen;
  origen: HTMLElement | null;
  fondo: string;
  dibujar: Dibujante;
}): Promise<void> {
  const { capturarPanel, datosDePaneles } = await import('./pdfGraficas');
  const datos = await datosDePaneles(GRAFICAS, p.origen).catch(() => undefined);
  const graficas = new Map<number, Imagen>();
  const titulos = new Map<number, string>();
  for (const [i, id] of GRAFICAS.entries()) {
    const hueco = i === 0 ? HUECOS.principal : HUECOS.cuadricula;
    const d = datos?.get(id);
    let img: Imagen | undefined;
    if (d) {
      if (d.titulo) {
        titulos.set(id, d.titulo);
      }
      const k = i === 0 ? PX_MM.principal : PX_MM.cuadricula;
      const w = Math.round((hueco.w - 3) * k);
      const h = Math.round((hueco.h - 3) * k);
      img = await p.dibujar(d, w, h, p.tSim).catch(() => undefined);
    }
    img = img ?? (await capturarPanel(id, p.origen, p.fondo).catch(() => undefined));
    if (img) {
      graficas.set(id, img);
    }
  }
  await descargarPdf({ tSim: p.tSim, resumen: p.resumen, graficas, titulos });
}

export async function descargarPdf(rep: Reporte): Promise<void> {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
  doc.setProperties({
    title: `Reporte del día · EMS · ${fechaSim(rep.tSim).dia}`,
    subject: 'Energía, costo y producción solar del día simulado',
    creator: 'EMS · Grafana (Tiempo real)',
  });
  armar(doc, rep);
  doc.save(nombreArchivo(rep.tSim));
}

/** Escribe el documento completo (separado de la descarga para poder probarlo). */
export function armar(doc: JsPdf, rep: Reporte): void {
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 14;
  const ancho = W - 2 * M;
  const f = fechaSim(rep.tSim);
  const gen = generado(rep.ahora ?? new Date());
  const r = rep.resumen;
  const { netoUsd, respaldoKwh } = derivados(r);

  const color = (c: Rgb) => doc.setTextColor(c[0], c[1], c[2]);
  const relleno = (c: Rgb) => doc.setFillColor(c[0], c[1], c[2]);
  const trazo = (c: Rgb) => doc.setDrawColor(c[0], c[1], c[2]);
  const fuente = (estilo: 'normal' | 'bold', tam: number, c: Rgb = C.texto) => {
    doc.setFont('helvetica', estilo);
    doc.setFontSize(tam);
    color(c);
  };
  /** Texto con «₂» como subíndice (las fuentes estándar del PDF no lo traen). */
  const texto = (s: string, x: number, y: number, alinear: 'left' | 'right' = 'left') => {
    const partes = s.split('₂');
    if (partes.length === 1) {
      doc.text(s, x, y, { align: alinear });
      return;
    }
    const tam = doc.getFontSize();
    const anchoDe = (t: string) => doc.getTextWidth(t);
    const sub = () => {
      doc.setFontSize(tam * 0.65);
      const a = anchoDe('2');
      doc.setFontSize(tam);
      return a;
    };
    const total = partes.reduce((s2, p) => s2 + anchoDe(p), 0) + sub() * (partes.length - 1);
    let cx = alinear === 'right' ? x - total : x;
    partes.forEach((p, i) => {
      doc.text(p, cx, y);
      cx += anchoDe(p);
      if (i < partes.length - 1) {
        doc.setFontSize(tam * 0.65);
        doc.text('2', cx, y + tam * 0.12 * 0.3528);
        cx += doc.getTextWidth('2');
        doc.setFontSize(tam);
      }
    });
  };
  const etiqueta = (s: string, x: number, y: number) => {
    fuente('bold', 6.8, C.gris);
    doc.setCharSpace(0.25);
    doc.text(s.toUpperCase(), x, y);
    doc.setCharSpace(0);
  };

  // ── página 1: cabecera ──
  relleno(C.marino);
  doc.rect(0, 0, W, 26, 'F');
  relleno(C.acento);
  doc.rect(0, 26, W, 1.1, 'F');
  // marca: rayo estilizado dentro de un círculo
  relleno(C.acento);
  doc.circle(M + 6, 13, 6, 'F');
  relleno([255, 255, 255]);
  doc.triangle(M + 6.9, 7.8, M + 3.6, 13.8, M + 6.2, 13.8, 'F');
  doc.triangle(M + 5.8, 12.2, M + 8.4, 12.2, M + 5.1, 18.2, 'F');
  const xt = M + 16;
  fuente('bold', 7.5, C.azulCabecera);
  doc.setCharSpace(0.4);
  doc.text('REPORTE DIARIO DE ENERGÍA', xt, 10.5);
  doc.setCharSpace(0);
  fuente('bold', 16, [255, 255, 255]);
  doc.text(EDIFICIO, xt, 18.5);
  fuente('normal', 8.5, C.azulCabecera);
  doc.text(SISTEMA, W - M, 10.5, { align: 'right' });
  fuente('bold', 14, [255, 255, 255]);
  doc.text(f.dia.charAt(0).toUpperCase() + f.dia.slice(1), W - M, 18.5, { align: 'right' });

  // ── datos del reporte ──
  let y = 35;
  const meta: Array<[string, string]> = [
    ['Día simulado', f.dia],
    ['Datos hasta', `${f.hora} (hora de Panamá)`],
    ['Generado', gen],
    ['Fuente', 'Dashboard Tiempo real · simulación del Edificio 3D'],
  ];
  const anchosMeta = [52, 52, 46, ancho - 150];
  let xm = M;
  meta.forEach(([k, v], i) => {
    etiqueta(k, xm, y);
    fuente('normal', 9.5);
    doc.text(v, xm, y + 5);
    xm += anchosMeta[i];
  });
  y += 10;
  trazo(C.linea);
  doc.setLineWidth(0.3);
  doc.line(M, y, W - M, y);

  // ── indicadores clave ──
  y += 5;
  const gapK = 4;
  const wK = (ancho - 4 * gapK) / 5;
  const hK = 27;
  const kpis: Array<{ et: string; valor: string; unidad?: string; nota: string; c: Rgb; punto?: boolean }> = [
    {
      et: 'Energía comprada hoy',
      valor: num(r.redKwh ?? r.energiaKwh, 0),
      unidad: 'kWh',
      nota: r.redKwh !== undefined ? 'Medida en el contador de la red' : 'Consumo pagado: carga menos paneles',
      c: C.azul,
    },
    {
      et: 'Producción solar hoy',
      valor: num(r.solarKwh, 1),
      unidad: 'kWh',
      nota: `Ahora: ${con(r.solarKw, 1, 'kW')}`,
      c: C.solar,
    },
    {
      et: 'Costo neto del día',
      valor: usd(netoUsd),
      nota: `Compra ${usd(r.compraUsd)} - crédito ${usd(r.creditoUsd)}`,
      c: C.marino,
    },
    {
      et: 'Consumo en este momento',
      valor: num(r.consumoKw, 1),
      unidad: 'kW',
      nota: 'Potencia que se toma de la red',
      c: C.morado,
    },
    { et: 'Suministro', valor: estadoRed(r.red), nota: 'Estado de la red eléctrica', c: colorRed(r.red), punto: true },
  ];
  kpis.forEach((k, i) => {
    const x = M + i * (wK + gapK);
    relleno(C.fondo);
    doc.roundedRect(x, y, wK, hK, 1.6, 1.6, 'F');
    relleno(k.c);
    doc.rect(x, y + 1.6, 1.2, hK - 3.2, 'F');
    etiqueta(k.et, x + 5, y + 6.5);
    const sinDatos = k.valor === 'Sin datos';
    if (k.punto) {
      relleno(k.c);
      doc.circle(x + 6.6, y + 15.4, 1.6, 'F');
      fuente('bold', sinDatos ? 12 : 13, C.texto);
      doc.text(k.valor, x + 10, y + 16.8);
    } else {
      fuente('bold', sinDatos ? 12 : 19, C.texto);
      doc.text(k.valor, x + 5, y + 17.5);
      if (k.unidad && !sinDatos) {
        const wv = doc.getTextWidth(k.valor);
        fuente('normal', 9.5, C.gris);
        doc.text(k.unidad, x + 5 + wv + 1.5, y + 17.5);
      }
    }
    fuente('normal', 7, C.gris);
    doc.text(k.nota, x + 5, y + 23.5, { maxWidth: wK - 7 });
  });
  y += hK + 8;

  // ── columna izquierda: balance del día ──
  const wIzq = ancho - HUECOS.principal.w - 8;
  const yCol = y;
  const tabla = (titulo: string, filas: Array<[string, string, boolean?]>) => {
    fuente('bold', 10.5, C.marino);
    doc.text(titulo, M, y);
    y += 2.5;
    trazo(C.marino);
    doc.setLineWidth(0.5);
    doc.line(M, y, M + wIzq, y);
    y += 5.2;
    filas.forEach(([k, v, total], i) => {
      if (total) {
        trazo(C.texto);
        doc.setLineWidth(0.3);
        doc.line(M, y - 3.8, M + wIzq, y - 3.8);
      }
      fuente(total ? 'bold' : 'normal', 9, total ? C.texto : C.gris);
      doc.text(k, M, y);
      fuente('bold', 9, C.texto);
      doc.text(v, M + wIzq, y, { align: 'right' });
      if (!total && i < filas.length - 1 && !filas[i + 1][2]) {
        trazo(C.linea);
        doc.setLineWidth(0.2);
        doc.line(M, y + 2, M + wIzq, y + 2);
      }
      y += 6.2;
    });
    y += 3;
  };
  tabla('Balance económico del día', [
    ['Compra a la red', usd(r.compraUsd)],
    ['Crédito solar (excedente a 0.10 USD/kWh)', r.creditoUsd === undefined ? 'Sin datos' : `- ${usd(r.creditoUsd)}`],
    ['Costo neto', usd(netoUsd), true],
    ['Tarifa aplicada a la compra', r.tarifa === undefined ? 'Sin datos' : `${num(r.tarifa, 3)} USD/kWh`],
  ]);
  const energia: Array<[string, string]> = [
    ['Energía comprada a la red (contador)', con(r.redKwh, 0, 'kWh')],
    ['Energía hoy en el dashboard (carga menos paneles)', con(r.energiaKwh, 0, 'kWh')],
    ['Producción de los paneles solares', con(r.solarKwh, 1, 'kWh')],
  ];
  if (respaldoKwh !== undefined) {
    energia.push(['Cubierta por la planta de respaldo o la UPS', con(respaldoKwh, 0, 'kWh')]);
  }
  tabla('Energía del día', energia);
  // notas de cálculo
  fuente('bold', 7.5, C.gris);
  doc.text('Notas', M, y);
  y += 3.8;
  fuente('normal', 7, C.gris);
  const notas = [
    'Cifras del día simulado, desde las 00:00 hasta la hora indicada; las mismas que muestra el dashboard.',
    'Energía, costo y producción solar se calculan por intervalos de 15 minutos.',
    'El costo sólo cobra la energía comprada a la red, a la tarifa de cada intervalo; el excedente solar se acredita a 0.10 USD/kWh.',
    'Durante un corte de red la planta de respaldo o la UPS cubren la carga: esa energía cuenta en «Energía hoy» pero no se compra a la red ni se paga a la tarifa.',
  ];
  notas.forEach((n) => {
    const lineas = doc.splitTextToSize(`• ${n}`, wIzq) as string[];
    doc.text(lineas, M, y);
    y += lineas.length * 3.2 + 0.6;
  });

  // ── columna derecha: Consumo del día ──
  const xDer = M + wIzq + 8;
  grafica(GRAFICAS[0], xDer, yCol - 3.5, HUECOS.principal.w, HUECOS.principal.h);

  // ── página 2: cuadrícula de gráficas ──
  doc.addPage();
  relleno(C.marino);
  doc.rect(0, 0, W, 3, 'F');
  fuente('bold', 7.5, C.acento);
  doc.setCharSpace(0.4);
  doc.text('REPORTE DIARIO DE ENERGÍA', M, 12);
  doc.setCharSpace(0);
  fuente('bold', 14, C.marino);
  doc.text('Gráficas del día', M, 19);
  fuente('normal', 9, C.gris);
  doc.text(`${f.dia} · datos hasta las ${f.hora}`, W - M, 19, { align: 'right' });
  trazo(C.linea);
  doc.setLineWidth(0.3);
  doc.line(M, 22.5, W - M, 22.5);
  const { w: wc, h: hc } = HUECOS.cuadricula;
  const gx = ancho - 2 * wc;
  const filasY = [29, 29 + hc + 15.5];
  GRAFICAS.slice(1).forEach((id, i) => {
    grafica(id, M + (i % 2) * (wc + gx), filasY[Math.floor(i / 2)], wc, hc);
  });

  // ── pie de todas las páginas ──
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    trazo(C.linea);
    doc.setLineWidth(0.3);
    doc.line(M, H - 11, W - M, H - 11);
    fuente('normal', 7.5, C.grisClaro);
    doc.text(`${SISTEMA} · ${EDIFICIO}`, M, H - 6.5);
    doc.text(`Reporte del ${f.dia} · generado el ${gen}`, W / 2, H - 6.5, { align: 'center' });
    fuente('bold', 7.5, C.gris);
    doc.text(`Página ${i} de ${n}`, W - M, H - 6.5, { align: 'right' });
  }

  /** Título, subtítulo y gráfica (o «Sin datos») en el hueco x, y, w×h (mm; y = línea del título). */
  function grafica(id: number, x: number, yT: number, w: number, h: number) {
    const info = INFO_GRAFICA[id];
    fuente('bold', 10.5, C.marino);
    texto(rep.titulos?.get(id) ?? info?.titulo ?? `Panel ${id}`, x, yT + 3.5);
    fuente('normal', 7.5, C.gris);
    texto(info?.sub ?? '', x, yT + 8);
    const yI = yT + 10.5;
    trazo(C.linea);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, yI, w, h, 1.2, 1.2, 'S');
    const img = rep.graficas.get(id);
    if (!img) {
      fuente('normal', 9, C.grisClaro);
      doc.text('Sin datos para esta gráfica', x + w / 2, yI + h / 2, { align: 'center' });
      return;
    }
    // dentro del marco, con 1.5 mm de aire y la proporción de la imagen
    const pad = 1.5;
    let iw = w - 2 * pad;
    let ih = iw / img.aspecto;
    if (ih > h - 2 * pad) {
      ih = h - 2 * pad;
      iw = ih * img.aspecto;
    }
    doc.addImage(img.png, 'PNG', x + (w - iw) / 2, yI + (h - ih) / 2, iw, ih, undefined, 'FAST');
  }
}
