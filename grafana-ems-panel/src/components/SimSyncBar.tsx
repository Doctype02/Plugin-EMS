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
import { GrafanaTheme2 } from '@grafana/data';
import { locationService } from '@grafana/runtime';
import { css } from '@emotion/css';
import { useStyles2 } from '@grafana/ui';
import { simNow } from 'building/clock';
import { DemoState, demoFromJson, demoUrl, fetchDemo } from 'building/demoSync';

export const DEMO_CHANNEL = 'ems-demo';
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
}

export const SimSyncBar: React.FC<Props> = ({ controlUrl }) => {
  const styles = useStyles2(getStyles);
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

  const t = state ? simNow(state.clock, now) : undefined;
  return (
    <div className={styles.bar} data-testid="ems-sim-sync">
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
  ok: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.success.text};
  `,
  err: css`
    font-size: ${theme.typography.bodySmall.fontSize};
    color: ${theme.colors.error.text};
  `,
});
