/**
 * Franja «Qué se está simulando» para Tiempo real, Zonas y Alarmas (modo «Sincronización» del panel).
 *
 * Mantiene esos dashboards siempre en el mismo día y hora que el Edificio 3D:
 *  - el 3D avisa por BroadcastChannel a las demás pestañas del navegador en cuanto el operador cambia algo;
 *  - además consulta el estado guardado en el servidor cada 3 s (cambios hechos desde otro equipo);
 *  - al cambiar el día o la hora, fija las variables `dia0` y `ahora` del dashboard: todas las consultas que las
 *    usan vuelven a ejecutarse al momento, aunque la pestaña esté en segundo plano.
 */
import React, { useEffect, useRef, useState } from 'react';
import { DataFrame, GrafanaTheme2 } from '@grafana/data';
import { config, locationService } from '@grafana/runtime';
import { css } from '@emotion/css';
import { Button, useStyles2, useTheme2 } from '@grafana/ui';
import { WEEKDAYS, atHour, atWeekday, localParts, setTime, simNow } from 'building/clock';
import { DemoState, demoFromJson, demoToJson, demoUrl, fetchDemo, pushDemo } from 'building/demoSync';
import { resumenDe } from './pdfReport';
import { generarReporte } from './pdfDocumento';
import { LienzoGrafica, Pedido } from './pdfGraficas';

export const DEMO_CHANNEL = 'ems-demo';
/** Hora del navegador (fuera del render). */
const wallNow = () => Date.now();
const DAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const OFF = 5 * 3_600_000; // Panamá = UTC−5

/** Variables del dashboard para un instante simulado: inicio del día y el instante (+1 s), en UTC. */
export function dayVars(t: number): { dia0: string; ahora: string } {
  const d0 = Math.floor((t - OFF) / 86_400_000) * 86_400_000 + OFF;
  return { dia0: new Date(d0).toISOString(), ahora: new Date(Math.floor(t / 1000) * 1000 + 1000).toISOString() };
}

export function simLabel(t: number, speed: number, playing: boolean): string {
  const l = new Date(t - OFF);
  const p2 = (n: number) => String(n).padStart(2, '0');
  const vel = !playing
    ? 'en pausa'
    : speed === 1
      ? 'velocidad real'
      : speed === 60
        ? '1 min/s'
        : speed === 600
          ? '10 min/s'
          : speed === 3600
            ? '1 h/s'
            : `×${speed}`;
  return `${DAYS[l.getUTCDay()]} ${p2(l.getUTCDate())}/${p2(l.getUTCMonth() + 1)}/${l.getUTCFullYear()} · ${p2(l.getUTCHours())}:${p2(l.getUTCMinutes())} · ${vel}`;
}

interface Props {
  controlUrl: string;
  /** Datos de las consultas de la franja: si se pasan, aparece el botón «Descargar PDF» (Tiempo real). */
  pdf?: DataFrame[];
}

export const SimSyncBar: React.FC<Props> = ({ controlUrl, pdf }) => {
  const styles = useStyles2(getStyles);
  const theme = useTheme2();
  const root = useRef<HTMLDivElement>(null);
  const [pdfEstado, setPdfEstado] = useState<'listo' | 'generando' | 'error'>('listo');
  // gráfica que se está dibujando en tema claro para el PDF (una cada vez)
  const [pedido, setPedido] = useState<Pedido | undefined>();
  const [state, setState] = useState<DemoState | undefined>();
  const [error, setError] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const last = useRef(0);
  const sentVars = useRef('');

  useEffect(() => {
    const url = demoUrl(controlUrl);
    let alive = true;
    const apply = (s: DemoState) => {
      if (alive && s.updatedAt >= last.current) {
        last.current = s.updatedAt;
        setState(s);
        setError(false);
      }
    };
    const pull = () =>
      fetchDemo(url)
        .then((s) => s && apply(s))
        .catch(() => alive && setError(true));
    void pull();
    const poll = setInterval(pull, 3000);
    let ch: BroadcastChannel | undefined;
    try {
      ch = new BroadcastChannel(DEMO_CHANNEL);
      ch.onmessage = (e) => {
        try {
          apply(typeof e.data === 'string' ? demoFromJson(e.data) : (e.data as DemoState));
        } catch {
          /* mensaje ajeno */
        }
      };
    } catch {
      /* navegador sin BroadcastChannel: queda el sondeo */
    }
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => {
      alive = false;
      clearInterval(poll);
      clearInterval(tick);
      ch?.close();
    };
  }, [controlUrl]);

  // al cambiar el estado (día, hora, velocidad) se fijan las variables: el dashboard vuelve a consultar ya
  useEffect(() => {
    if (!state) {
      return;
    }
    const v = dayVars(simNow(state.clock, Date.now()));
    const key = `${state.updatedAt}|${v.dia0}`;
    if (key !== sentVars.current) {
      sentVars.current = key;
      locationService.partial({ 'var-dia0': v.dia0, 'var-ahora': v.ahora }, true);
    }
  }, [state]);

  // elegir día y hora desde este dashboard: se guarda en el servidor y se avisa al 3D y a las demás pestañas
  const sendTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const elegir = (tNew: number, delay = 0) => {
    if (!state) {
      return;
    }
    const url = demoUrl(controlUrl);
    const next: DemoState = { ...state, clock: setTime(state.clock, tNew, wallNow()) };
    setState(next);
    const v = dayVars(tNew);
    locationService.partial({ 'var-dia0': v.dia0, 'var-ahora': v.ahora }, true);
    clearTimeout(sendTimer.current);
    sendTimer.current = setTimeout(() => {
      pushDemo(url, { clock: next.clock, opts: next.opts, user: config?.bootData?.user?.login })
        .then((at) => {
          last.current = at;
          sentVars.current = '';
          setState((s) => (s ? { ...s, updatedAt: at } : s));
          try {
            const ch = new BroadcastChannel(DEMO_CHANNEL);
            ch.postMessage(demoToJson({ ...next, updatedAt: at }));
            ch.close();
          } catch {
            /* sin BroadcastChannel */
          }
        })
        .catch(() => setError(true));
    }, delay);
  };

  const t = state ? simNow(state.clock, now) : undefined;
  const parts = t !== undefined ? localParts(t) : undefined;

  const generarPdf = async () => {
    if (!pdf || pdfEstado === 'generando') {
      return;
    }
    setPdfEstado('generando');
    try {
      // hora simulada al pulsar (sin conexión con la simulación: la variable «ahora» del dashboard)
      const tSim = t ?? (Date.parse(locationService.getSearchObject()['var-ahora'] as string) || wallNow());
      // cifras al pulsar: al desplazar la página para capturar, Grafana puede renovar los datos de la franja
      const resumen = resumenDe(pdf);
      await generarReporte({
        tSim,
        resumen,
        origen: root.current,
        fondo: theme.colors.background.primary,
        dibujar: (datos, w, h, ahora) =>
          new Promise((listo) =>
            setPedido({
              datos,
              w,
              h,
              ahora,
              listo: (img) => {
                setPedido(undefined);
                listo(img);
              },
            })
          ),
      });
      setPdfEstado('listo');
    } catch (e) {
      console.error('EMS: no se pudo generar el PDF', e);
      setPdfEstado('error');
    }
  };

  return (
    <div className={styles.bar} data-testid="ems-sim-sync" ref={root}>
      {pedido && <LienzoGrafica pedido={pedido} />}
      <span className={styles.title}>Qué se está simulando</span>
      <span className={styles.value}>
        {t !== undefined
          ? simLabel(t, state!.clock.speed, state!.clock.playing)
          : error
            ? 'Sin conexión con la simulación'
            : 'Conectando…'}
      </span>
      <span className={error ? styles.err : styles.ok}>
        {error ? 'sin conexión' : 'sincronizado con el Edificio 3D'}
      </span>
      {pdf && (
        <Button
          size="sm"
          variant={pdfEstado === 'error' ? 'destructive' : 'secondary'}
          icon={pdfEstado === 'generando' ? 'spinner' : 'file-alt'}
          disabled={pdfEstado === 'generando'}
          onClick={generarPdf}
          tooltip="Descarga el reporte del día que se está simulando en PDF: energía, costo, producción de los paneles y las gráficas del Resumen"
          data-testid="ems-sync-pdf"
        >
          {pdfEstado === 'generando' ? 'Generando PDF…' : pdfEstado === 'error' ? 'Reintentar PDF' : 'Descargar PDF'}
        </Button>
      )}
      {t !== undefined && parts && (
        <span className={styles.controls}>
          <span className={styles.days} role="group" aria-label="Día de la semana">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                className={i === parts.dow ? styles.dayOn : styles.day}
                onClick={() => elegir(atWeekday(t, i))}
                data-testid={`ems-sync-dia-${d}`}
              >
                {d}
              </button>
            ))}
          </span>
          <input
            type="range"
            className={styles.range}
            min={0}
            max={24 * 60 - 1}
            step={5}
            value={Math.round(parts.hour * 60)}
            onChange={(e) => elegir(atHour(t, Number(e.currentTarget.value) / 60), 400)}
            aria-label="Hora del día simulado"
            data-testid="ems-sync-hora"
          />
          <span className={styles.hours}>0 · 6 · 12 · 18 · 24 h</span>
        </span>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  bar: css`
    height: 100%;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: ${theme.spacing(2)};
    flex-wrap: wrap;
    text-align: center;
  `,
  title: css`
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
  value: css`
    font-size: 26px;
    font-weight: ${theme.typography.fontWeightMedium};
    color: ${theme.colors.success.text};
    font-variant-numeric: tabular-nums;
  `,
  controls: css`
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1.5)};
    flex-basis: 100%;
    justify-content: center;
  `,
  days: css`
    display: inline-flex;
    gap: 2px;
  `,
  day: css`
    padding: 2px 8px;
    border: 1px solid ${theme.colors.border.medium};
    border-radius: ${theme.shape.radius.default};
    background: transparent;
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
    cursor: pointer;
  `,
  dayOn: css`
    padding: 2px 8px;
    border: 1px solid ${theme.colors.primary.border};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.primary.main};
    color: ${theme.colors.primary.contrastText};
    font-size: ${theme.typography.bodySmall.fontSize};
    cursor: pointer;
  `,
  range: css`
    width: min(420px, 40vw);
    accent-color: ${theme.colors.primary.main};
  `,
  hours: css`
    font-size: 11px;
    color: ${theme.colors.text.secondary};
  `,
  ok: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.success.text};
  `,
  err: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.error.text};
  `,
});
