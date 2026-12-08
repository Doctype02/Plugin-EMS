import React from 'react';
import { PanelProps } from '@grafana/data';
import { css } from '@emotion/css';
import { Button } from '@grafana/ui';
import { EmsOptions } from '../types';
import { EmsPanel } from './EmsPanel';
import { SimSyncBar } from './SimSyncBar';
import { ChartPanel } from './ChartPanel';
import { useNewVersion } from './useNewVersion';
import { locationService } from '@grafana/runtime';
import { activeZoom, hoursFor, rangeFor, saveZoom } from './chartRange';

const aviso = css`
  position: absolute;
  inset: 0 0 auto 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  padding: 6px 10px;
  background: rgba(255, 152, 48, 0.95);
  color: #111;
  font-size: 13px;
  font-weight: 500;
`;

/** Hora simulada de la variable `ahora` del dashboard (sólo existe en los dashboards del día simulado). */
function horaSimulada(v: string): number | undefined {
  const t = v && !v.includes('$') ? Date.parse(v) : NaN;
  return Number.isFinite(t) ? t : undefined;
}

function tramoHoras(a: string, b: string): { h0: number; h1: number } | undefined {
  const h0 = Number(a);
  const h1 = Number(b);
  return a.includes('$') || !Number.isFinite(h0) || !Number.isFinite(h1) ? undefined : { h0, h1 };
}

/** Tiempo real: arrastrar fija las horas del día simulado (no toca el calendario de Grafana). */
function elegirHoras(t0: number, t1: number) {
  const { h0, h1 } = hoursFor(t0, t1);
  locationService.partial({ 'var-h0': String(h0), 'var-h1': String(h1) }, true);
}

/** Arrastrar sobre una gráfica: fija ese tramo en el selector de tiempo (y recuerda el rango anterior). */
function elegirTramo(t0: number, t1: number, from: number, to: number) {
  const q = locationService.getSearchObject();
  const r = rangeFor(t0, t1, from, to, Date.now());
  const prev = activeZoom(locationService.getLocation().pathname, String(q.from ?? ''), String(q.to ?? ''));
  saveZoom(locationService.getLocation().pathname, {
    prevFrom: prev?.prevFrom ?? String(q.from ?? 'now/d'),
    prevTo: prev?.prevTo ?? String(q.to ?? 'now/d'),
    from: String(r.from),
    to: String(r.to),
  });
  locationService.partial({ from: String(r.from), to: String(r.to) });
}

/** Punto de entrada del panel: el edificio 3D, la franja de sincronización o una gráfica. */
export const EmsRoot: React.FC<PanelProps<EmsOptions>> = (props) => {
  const nueva = useNewVersion();
  const q = locationService.getSearchObject();
  // Tiempo real: tramo de horas del día que simula el 3D (variables h0/h1), independiente del calendario de Grafana
  const horas = tramoHoras(props.replaceVariables('${h0}'), props.replaceVariables('${h1}'));
  const zoom = activeZoom(locationService.getLocation().pathname, String(q.from ?? ''), String(q.to ?? ''));
  const body =
    props.options.mode === 'sincronizacion' ? (
      <SimSyncBar controlUrl={props.options.controlUrl} pdf={props.options.pdfReport ? props.data.series : undefined} />
    ) : props.options.mode === 'grafica' ? (
      <ChartPanel
        frames={props.data.series}
        width={props.width}
        height={props.height}
        options={props.options}
        now={horaSimulada(props.replaceVariables('${ahora}'))}
        onSelectRange={(t0, t1) =>
          horas
            ? elegirHoras(t0, t1)
            : elegirTramo(t0, t1, props.timeRange.from.valueOf(), props.timeRange.to.valueOf())
        }
        onResetRange={
          horas
            ? horas.h0 > 0 || horas.h1 < 24
              ? () => locationService.partial({ 'var-h0': '0', 'var-h1': '24' }, true)
              : undefined
            : zoom
              ? () => locationService.partial({ from: zoom.prevFrom, to: zoom.prevTo })
              : undefined
        }
      />
    ) : (
      <EmsPanel {...props} />
    );
  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {body}
      {nueva && (
        <div className={aviso} data-testid="ems-version-nueva">
          Hay una versión nueva del panel EMS ({nueva}): recarga la página para verla.
          <Button size="sm" variant="secondary" onClick={() => window.location.reload()}>
            Recargar
          </Button>
        </div>
      )}
    </div>
  );
};
