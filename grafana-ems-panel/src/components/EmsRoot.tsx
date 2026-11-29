import React from 'react';
import { PanelProps } from '@grafana/data';
import { css } from '@emotion/css';
import { Button } from '@grafana/ui';
import { EmsOptions } from '../types';
import { EmsPanel } from './EmsPanel';
import { SimSyncBar } from './SimSyncBar';
import { ChartPanel } from './ChartPanel';
import { useNewVersion } from './useNewVersion';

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

/** Punto de entrada del panel: el edificio 3D, la franja de sincronización o una gráfica. */
export const EmsRoot: React.FC<PanelProps<EmsOptions>> = (props) => {
  const nueva = useNewVersion();
  const body =
    props.options.mode === 'sincronizacion' ? (
      <SimSyncBar controlUrl={props.options.controlUrl} />
    ) : props.options.mode === 'grafica' ? (
      <ChartPanel
        frames={props.data.series}
        width={props.width}
        height={props.height}
        options={props.options}
        now={horaSimulada(props.replaceVariables('${ahora}'))}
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
