import React, { KeyboardEvent, useRef } from 'react';
import { GrafanaTheme2, IconName } from '@grafana/data';
import { css, cx } from '@emotion/css';
import { Icon, IconButton, useStyles2 } from '@grafana/ui';

/** Tono del contador: las alarmas se pintan según su gravedad; el resto, neutro. */
export type TabTone = 'neutral' | 'warning' | 'error';

export interface SideTabItem<K extends string> {
  key: K;
  label: string;
  icon: IconName;
  /** Número que se muestra en la insignia (0 o undefined: sin insignia). */
  count?: number;
  /** Qué significa el número, para lectores de pantalla y el tooltip («3 alarmas»). */
  countLabel?: string;
  tone?: TabTone;
}

interface Props<K extends string> {
  items: Array<SideTabItem<K>>;
  active: K;
  onChange: (key: K) => void;
  /** Ancho disponible: por debajo de 360 px se compacta y por debajo de 270 px solo se ven los iconos (con tooltip). */
  width: number;
  idPrefix: string;
  /** Si el panel flota sobre la escena, botón de cerrar al final de la barra. */
  onClose?: () => void;
}

export const tabId = (prefix: string, key: string) => `${prefix}-tab-${key}`;
export const panelId = (prefix: string, key: string) => `${prefix}-panel-${key}`;

/**
 * Navegación del panel lateral: control segmentado con icono + nombre, insignias con color por gravedad y
 * teclado de pestañas WAI-ARIA (flechas, Inicio, Fin). Sustituye al TabsBar de Grafana, que en 380 px cortaba
 * la última pestaña y dejaba un texto pequeño y poco contrastado.
 */
export function SideTabs<K extends string>({ items, active, onChange, width, idPrefix, onClose }: Props<K>) {
  const styles = useStyles2(getStyles);
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const wrapRef = useRef<HTMLDivElement>(null);
  // al cambiar de pestaña el contenido empieza arriba (antes heredaba el desplazamiento de la anterior)
  const select = (key: K) => {
    if (key !== active) {
      wrapRef.current?.closest('aside')?.scrollTo({ top: 0 });
    }
    onChange(key);
  };
  const iconOnly = width < 270;
  const compact = width < 360;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = items.findIndex((t) => t.key === active);
    let next = -1;
    if (e.key === 'ArrowRight') {
      next = (i + 1) % items.length;
    } else if (e.key === 'ArrowLeft') {
      next = (i - 1 + items.length) % items.length;
    } else if (e.key === 'Home') {
      next = 0;
    } else if (e.key === 'End') {
      next = items.length - 1;
    }
    if (next >= 0) {
      e.preventDefault();
      select(items[next].key);
      refs.current[next]?.focus();
    }
  };

  return (
    <div ref={wrapRef} className={styles.wrap}>
      <div
        role="tablist"
        aria-label="Secciones del panel"
        className={cx(styles.list, compact && styles.listCompact, iconOnly && styles.listIconOnly)}
        onKeyDown={onKeyDown}
        data-testid="ems-side-tabs"
      >
        {items.map((t, i) => {
          const selected = t.key === active;
          const badge = t.count ? (t.count > 99 ? '99+' : String(t.count)) : undefined;
          const hint = badge ? `${t.label} · ${t.countLabel ?? t.count}` : t.label;
          return (
            <button
              key={t.key}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="tab"
              id={tabId(idPrefix, t.key)}
              aria-controls={panelId(idPrefix, t.key)}
              aria-selected={selected}
              aria-label={t.label}
              aria-description={badge ? (t.countLabel ?? String(t.count)) : undefined}
              tabIndex={selected ? 0 : -1}
              title={hint}
              className={cx(styles.tab, selected && styles.tabActive)}
              onClick={() => select(t.key)}
              data-testid={`ems-side-tab-${t.key}`}
            >
              <span className={styles.iconWrap}>
                <Icon name={t.icon} size="md" />
                {badge && (
                  <span aria-hidden data-badge className={cx(styles.badge, t.tone && styles[t.tone])}>
                    {badge}
                  </span>
                )}
              </span>
              {!iconOnly && <span className={styles.label}>{t.label}</span>}
            </button>
          );
        })}
      </div>
      {onClose && <IconButton name="times" size="lg" tooltip="Cerrar" onClick={onClose} className={styles.close} />}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => {
  const accent = theme.visualization.getColorByName('orange');
  return {
    // la barra queda pegada arriba al desplazar el contenido del panel lateral (que tiene 12 px de relleno)
    wrap: css`
      position: sticky;
      top: ${theme.spacing(-1.5)};
      z-index: 2;
      margin: ${theme.spacing(-1.5, -1.5, 0)};
      padding: ${theme.spacing(1.5, 1.5, 1)};
      background: ${theme.colors.background.primary};
      border-bottom: 1px solid ${theme.colors.border.weak};
      display: flex;
      align-items: center;
      gap: ${theme.spacing(1)};
    `,
    close: css`
      flex-shrink: 0;
      margin: 0;
    `,
    list: css`
      flex: 1;
      min-width: 0;
      display: flex;
      gap: 2px;
      padding: 3px;
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.secondary};
      border: 1px solid ${theme.colors.border.weak};
    `,
    listCompact: css`
      & [role='tab'] {
        padding: ${theme.spacing(0.5, 0.5)};
        font-size: 11px;
      }
    `,
    listIconOnly: css`
      justify-content: space-between;
    `,
    tab: css`
      flex: 1 1 auto;
      min-width: 0;
      min-height: 44px;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 3px;
      padding: ${theme.spacing(0.5, 0.75)};
      border: none;
      border-radius: calc(${theme.shape.radius.default} - 1px);
      background: transparent;
      color: ${theme.colors.text.secondary};
      font-family: inherit;
      font-size: ${theme.typography.bodySmall.fontSize};
      font-weight: ${theme.typography.fontWeightMedium};
      line-height: 1.1;
      cursor: pointer;
      position: relative;
      ${theme.transitions.handleMotion('no-preference')} {
        transition:
          background 120ms ease,
          color 120ms ease,
          box-shadow 120ms ease;
      }
      &:hover {
        color: ${theme.colors.text.primary};
        background: ${theme.colors.action.hover};
      }
      &:focus-visible {
        outline: 2px solid ${theme.colors.primary.main};
        outline-offset: 1px;
        z-index: 1;
      }
    `,
    tabActive: css`
      color: ${theme.colors.text.primary};
      background: ${theme.colors.background.primary};
      box-shadow:
        ${theme.shadows.z1},
        inset 0 -2px 0 ${accent};
      &:hover {
        background: ${theme.colors.background.primary};
      }
      & svg {
        color: ${accent};
      }
      & [data-badge] {
        box-shadow: 0 0 0 2px ${theme.colors.background.primary};
      }
    `,
    iconWrap: css`
      position: relative;
      display: inline-flex;
    `,
    label: css`
      max-width: 100%;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    `,
    badge: css`
      position: absolute;
      top: -6px;
      left: calc(100% - 6px);
      min-width: 16px;
      height: 16px;
      padding: 0 4px;
      border-radius: 8px;
      font-size: 10px;
      font-weight: ${theme.typography.fontWeightBold};
      line-height: 16px;
      text-align: center;
      font-variant-numeric: tabular-nums;
      color: ${theme.colors.text.primary};
      background: ${theme.colors.secondary.main};
      box-shadow: 0 0 0 2px ${theme.colors.background.secondary};
    `,
    neutral: css``,
    warning: css`
      color: ${theme.colors.warning.contrastText};
      background: ${theme.colors.warning.main};
    `,
    error: css`
      color: ${theme.colors.error.contrastText};
      background: ${theme.colors.error.main};
    `,
  };
};
