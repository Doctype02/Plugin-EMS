import React from 'react';
import { PanelProps } from '@grafana/data';
import { EmsOptions } from '../types';
import { EmsPanel } from './EmsPanel';
import { SimSyncBar } from './SimSyncBar';

/** Punto de entrada del panel: el edificio 3D o la franja de sincronización con su simulación. */
export const EmsRoot: React.FC<PanelProps<EmsOptions>> = (props) =>
  props.options.mode === 'sincronizacion' ? (
    <SimSyncBar controlUrl={props.options.controlUrl} />
  ) : (
    <EmsPanel {...props} />
  );
