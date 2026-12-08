import React, { useMemo, useState } from 'react';
import { GrafanaTheme2 } from '@grafana/data';
import { css } from '@emotion/css';
import { Button, Icon, Input, RadioButtonGroup, useStyles2 } from '@grafana/ui';
import { HVAC_BY_ID, ZONE_BY_ID } from 'building/model';
import { AlarmLevel, Status } from 'building/telemetry';
import { Acknowledgement, Incident, ackFor, formatDuration } from 'building/incidents';
import { StatusBadge } from './StatusBadge';

interface Props {
  /** Histórico de incidencias (activas y resueltas); sin valor mientras se calcula. */
  incidents?: Incident[];
  acks: Acknowledgement[];
  now: number;
  /** Datos del gemelo (InfluxDB): la recuperación es aproximada. */
  live?: boolean;
  onSelectZone: (zoneId: string) => void;
  onAcknowledge: (inc: Incident, note?: string) => void;
  onAcknowledgeAll: (list: Incident[]) => void;
}

type StateFilter = 'all' | 'active' | 'resolved';
type LevelFilter = 'all' | AlarmLevel;

const LEVEL_STATUS: Record<AlarmLevel, Status> = { crit: 'critical', warn: 'warning', info: 'ok' };
const LEVEL_LABEL: Record<AlarmLevel, string> = { crit: 'Crítica', warn: 'Alerta', info: 'Info' };
const MAX_SHOWN = 200;

const TZ = 'America/Panama';
const dayKey = (t: number) => new Date(t).toLocaleDateString('es-PA', { timeZone: TZ });
function fmt(t: number, now: number): string {
  const hm = new Date(t).toLocaleTimeString('es-PA', {
    timeZone: TZ,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (dayKey(t) === dayKey(now)) {
    return hm;
  }
  const d = new Date(t).toLocaleDateString('es-PA', { timeZone: TZ, day: '2-digit', month: 'short' });
  return `${d} ${hm}`;
}

/**
 * Pestaña «Alarmas»: histórico de incidencias del día al estilo de los problemas de Zabbix. Cada incidencia tiene
 * inicio, recuperación, duración y estado (activa / resuelta); el operador la reconoce, con una nota opcional.
 */
export const AlarmList: React.FC<Props> = ({
  incidents,
  acks,
  now,
  live,
  onSelectZone,
  onAcknowledge,
  onAcknowledgeAll,
}) => {
  const styles = useStyles2(getStyles);
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [levelFilter, setLevelFilter] = useState<LevelFilter>('all');
  const [noting, setNoting] = useState<string>();
  const [note, setNote] = useState('');

  const list = useMemo(() => incidents ?? [], [incidents]);
  const nActive = list.filter((i) => i.active).length;
  const shown = list.filter(
    (i) =>
      (stateFilter === 'all' || (stateFilter === 'active' ? i.active : !i.active)) &&
      (levelFilter === 'all' || i.level === levelFilter)
  );
  const pending = list.filter((i) => i.active && i.level !== 'info' && !ackFor(i, acks));

  if (!incidents) {
    return (
      <div className={styles.empty} data-testid="ems-alarms-loading">
        <Icon name="fa fa-spinner" /> Cargando el histórico de alarmas…
      </div>
    );
  }

  const save = (inc: Incident) => {
    onAcknowledge(inc, note.trim() || undefined);
    setNoting(undefined);
    setNote('');
  };

  return (
    <div className={styles.list} data-testid="ems-alarms">
      <div className={styles.caption}>
        Histórico del día{live ? '' : ' simulado'} desde las 00:00 · {nActive} activas · {list.length - nActive}{' '}
        resueltas
      </div>
      <RadioButtonGroup<StateFilter>
        size="sm"
        fullWidth
        value={stateFilter}
        onChange={setStateFilter}
        options={[
          { value: 'all', label: `Todas (${list.length})` },
          { value: 'active', label: `Activas (${nActive})` },
          { value: 'resolved', label: `Resueltas (${list.length - nActive})` },
        ]}
      />
      <RadioButtonGroup<LevelFilter>
        size="sm"
        fullWidth
        value={levelFilter}
        onChange={setLevelFilter}
        options={[
          { value: 'all', label: 'Todo' },
          { value: 'crit', label: 'Críticas' },
          { value: 'warn', label: 'Alertas' },
          { value: 'info', label: 'Info' },
        ]}
      />
      {pending.length > 1 && (
        <Button size="sm" variant="secondary" icon="check" onClick={() => onAcknowledgeAll(pending)}>
          Reconocer las activas ({pending.length})
        </Button>
      )}
      {shown.length === 0 && (
        <div className={styles.empty} data-testid="ems-alarms-empty">
          <Icon name="check-circle" />
          {list.length === 0
            ? 'Sin alarmas en el día'
            : stateFilter === 'active'
              ? 'Sin alarmas activas'
              : 'Ninguna incidencia con este filtro'}
        </div>
      )}
      {shown.slice(0, MAX_SHOWN).map((inc) => {
        const zone = ZONE_BY_ID[inc.zone];
        const ack = ackFor(inc, acks);
        const end = inc.end ?? now;
        return (
          <div
            key={inc.id}
            className={`${styles.item} ${inc.active ? '' : styles.resolved}`}
            data-testid={`ems-alarm-${inc.code}`}
            data-state={inc.active ? 'activa' : 'resuelta'}
          >
            <div className={styles.head}>
              <StatusBadge status={LEVEL_STATUS[inc.level]} label={LEVEL_LABEL[inc.level]} />
              <span className={styles.code}>{inc.code}</span>
              <span className={inc.active ? styles.stateActive : styles.stateResolved}>
                {inc.active ? 'ACTIVA' : 'RESUELTA'}
              </span>
            </div>
            <div className={styles.msg}>{inc.message}</div>
            <div className={styles.times}>
              <span title="Inicio">
                <Icon name="clock-nine" size="xs" /> {fmt(inc.start, now)}
              </span>
              <span title={inc.active ? 'Sigue activa' : 'Recuperación'}>
                → {inc.active ? 'ahora' : `${live ? '≈ ' : ''}${fmt(end, now)}`}
              </span>
              <span title="Duración">· {formatDuration(end - inc.start)}</span>
            </div>
            <div className={styles.actions}>
              {zone ? (
                <Button
                  size="sm"
                  variant="secondary"
                  fill="text"
                  icon="crosshair"
                  onClick={() => onSelectZone(zone.id)}
                >
                  {zone.id} · {zone.name}
                </Button>
              ) : (
                <span className={styles.muted}>{HVAC_BY_ID[inc.zone] ? `Unidad ${inc.zone}` : 'Edificio'}</span>
              )}
              {ack ? (
                <span className={styles.muted} title={ack.note}>
                  <Icon name="check" size="sm" /> Reconocida {fmt(ack.at, now)}
                  {ack.user ? ` · ${ack.user}` : ''}
                </span>
              ) : noting !== inc.id ? (
                <Button
                  size="sm"
                  variant="secondary"
                  fill="outline"
                  onClick={() => {
                    setNoting(inc.id);
                    setNote('');
                  }}
                >
                  Reconocer
                </Button>
              ) : null}
            </div>
            {ack?.note && <div className={styles.note}>«{ack.note}»</div>}
            {!ack && noting === inc.id && (
              <div className={styles.noteForm}>
                <Input
                  autoFocus
                  value={note}
                  placeholder="Nota (opcional): causa, acción tomada…"
                  maxLength={200}
                  onChange={(e) => setNote(e.currentTarget.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      save(inc);
                    } else if (e.key === 'Escape') {
                      setNoting(undefined);
                    }
                  }}
                />
                <Button size="sm" icon="check" onClick={() => save(inc)}>
                  Guardar
                </Button>
                <Button size="sm" variant="secondary" fill="text" onClick={() => setNoting(undefined)}>
                  Cancelar
                </Button>
              </div>
            )}
          </div>
        );
      })}
      {shown.length > MAX_SHOWN && (
        <div className={styles.muted}>
          Se muestran las {MAX_SHOWN} más recientes de {shown.length}.
        </div>
      )}
    </div>
  );
};

const getStyles = (theme: GrafanaTheme2) => ({
  list: css`
    display: flex;
    flex-direction: column;
    gap: ${theme.spacing(1)};
  `,
  caption: css`
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
  empty: css`
    display: flex;
    gap: ${theme.spacing(1)};
    align-items: center;
    color: ${theme.colors.text.secondary};
    padding: ${theme.spacing(1, 0)};
  `,
  item: css`
    padding: ${theme.spacing(1)};
    border: 1px solid ${theme.colors.border.weak};
    border-radius: ${theme.shape.radius.default};
    background: ${theme.colors.background.secondary};
  `,
  resolved: css`
    opacity: 0.78;
    background: transparent;
  `,
  head: css`
    display: flex;
    align-items: center;
    gap: ${theme.spacing(1)};
  `,
  code: css`
    font-weight: ${theme.typography.fontWeightMedium};
    font-size: ${theme.typography.bodySmall.fontSize};
    overflow: hidden;
    text-overflow: ellipsis;
  `,
  stateActive: css`
    margin-left: auto;
    font-size: ${theme.typography.bodySmall.fontSize};
    font-weight: ${theme.typography.fontWeightBold};
    color: ${theme.colors.error.text};
  `,
  stateResolved: css`
    margin-left: auto;
    font-size: ${theme.typography.bodySmall.fontSize};
    font-weight: ${theme.typography.fontWeightBold};
    color: ${theme.colors.success.text};
  `,
  msg: css`
    margin: ${theme.spacing(0.5, 0)};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
  times: css`
    display: flex;
    flex-wrap: wrap;
    gap: ${theme.spacing(0.75)};
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
    font-variant-numeric: tabular-nums;
  `,
  actions: css`
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: ${theme.spacing(1)};
  `,
  muted: css`
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
  `,
  note: css`
    margin-top: ${theme.spacing(0.5)};
    color: ${theme.colors.text.secondary};
    font-size: ${theme.typography.bodySmall.fontSize};
    font-style: italic;
  `,
  noteForm: css`
    display: flex;
    gap: ${theme.spacing(0.5)};
    align-items: center;
    margin-top: ${theme.spacing(0.5)};
  `,
});
