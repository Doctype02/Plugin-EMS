import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { GrafanaTheme2, colorManipulator } from '@grafana/data';
import { css, cx } from '@emotion/css';
import { Icon, useStyles2 } from '@grafana/ui';
import { WEEKDAYS, WEEKDAY_NAMES } from 'building/clock';
import {
  MONTH_NAMES,
  MONTH_SHORT,
  addDays,
  addMonths,
  clampIso,
  formatDmy,
  monthGrid,
  parseIso,
  parseTyped,
  toIso,
  weekday,
  withYearMonth,
} from 'building/calendar';

interface Props {
  /** Fecha elegida (AAAA-MM-DD). */
  value: string;
  min: string;
  max: string;
  /** Fecha «hoy» (hora de Panamá), marcada con un borde; se lee al abrir el selector. */
  getToday?: () => string;
  disabled?: boolean;
  onChange: (iso: string) => void;
}

type View = 'days' | 'months' | 'years';

const POP_W = 296;

/** Contenedor del calendario: el elemento a pantalla completa que contiene el botón, o el body. */
export function portalHost(trigger: Element | null, doc: Document = document): Element {
  const fs = doc.fullscreenElement;
  return fs && (!trigger || fs.contains(trigger)) ? fs : doc.body;
}
const MARGIN = 8;

export interface PopoverPos {
  top: number;
  left: number;
  /** Sólo si el calendario no cabe entero en la ventana: se recorta y se desplaza por dentro. */
  maxHeight?: number;
}

/**
 * Dónde abrir el calendario para que siempre se vea entero dentro de la ventana, también en portátiles de 14"
 * (1366×768 o 1920×1080 al 150 %, con la barra de tiempo a media pantalla): debajo del botón si cabe, si no encima;
 * si no cabe por ninguno de los dos lados se desliza hacia arriba hasta caber (puede tapar el botón) y, si la ventana
 * es más baja que el calendario, se limita su altura con desplazamiento interno.
 */
export function placePopover(
  r: { top: number; bottom: number; left: number },
  h: number,
  vw: number,
  vh: number,
  w = POP_W
): PopoverPos {
  const left = Math.max(MARGIN, Math.min(r.left, vw - w - MARGIN));
  const avail = vh - 2 * MARGIN;
  if (h > avail) {
    return { top: MARGIN, left, maxHeight: Math.max(120, avail) };
  }
  const below = r.bottom + 4;
  if (below + h <= vh - MARGIN) {
    return { top: below, left };
  }
  const above = r.top - 4 - h;
  if (above >= MARGIN) {
    return { top: above, left };
  }
  return { top: Math.max(MARGIN, vh - MARGIN - h), left };
}

/**
 * Selector de fecha propio de la barra de tiempo: el calendario nativo del navegador sólo deja pasar de mes en mes.
 * Aquí el año y el mes se eligen con un clic (cuadrículas de años y de meses), la fecha se puede escribir
 * (dd/mm/aaaa) y todo funciona con teclado: flechas por día y semana, RePág/AvPág por mes, Mayús+RePág/AvPág por año,
 * Inicio/Fin de la semana, Intro para elegir y Esc para cerrar. Nunca deja elegir fuera de [min, max].
 */
export const SimDatePicker: React.FC<Props> = ({ value, min, max, getToday, disabled, onChange }) => {
  const styles = useStyles2(getStyles);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<View>('days');
  /** Día con el foco del teclado; también decide qué mes se ve. */
  const [cursor, setCursor] = useState(value);
  const [typed, setTyped] = useState('');
  const [typedError, setTypedError] = useState(false);
  const [today, setToday] = useState<string | undefined>(undefined);
  /**
   * Dónde se monta el calendario: en el body o, si el panel está en pantalla completa (Fullscreen API), dentro del
   * elemento a pantalla completa, porque el navegador sólo pinta ese elemento y lo que cuelga de él.
   */
  const [host, setHost] = useState<Element | null>(null);
  const [pos, setPos] = useState<PopoverPos>({ top: 0, left: 0 });
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const focusGrid = useRef(false);

  const { y: cy, m: cm } = parseIso(cursor);
  const minY = parseIso(min).y;
  const maxY = parseIso(max).y;
  const minYm = min.slice(0, 7);
  const maxYm = max.slice(0, 7);
  const cursorYm = cursor.slice(0, 7);

  const place = useCallback(() => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) {
      return;
    }
    // altura natural (scrollHeight: sin el recorte de maxHeight) para decidir dónde cabe
    const h = popRef.current?.scrollHeight || 360;
    setPos(placePopover(r, h, window.innerWidth, window.innerHeight));
  }, []);

  const openPicker = () => {
    if (disabled) {
      return;
    }
    setCursor(clampIso(value, min, max));
    setView('days');
    setTyped(formatDmy(value));
    setTypedError(false);
    setToday(getToday?.());
    setHost(portalHost(triggerRef.current));
    focusGrid.current = true;
    setOpen(true);
  };

  const close = useCallback((refocus = true) => {
    setOpen(false);
    if (refocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const pick = (iso: string) => {
    const v = clampIso(iso, min, max);
    if (v !== value) {
      onChange(v);
    }
    close();
  };

  useLayoutEffect(() => {
    if (open) {
      place();
    }
  }, [open, view, place]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!popRef.current?.contains(t) && !triggerRef.current?.contains(t)) {
        close(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    // al entrar o salir de pantalla completa el calendario quedaría en el sitio equivocado: se cierra
    const onFullscreen = () => close(false);
    document.addEventListener('fullscreenchange', onFullscreen);
    return () => {
      document.removeEventListener('fullscreenchange', onFullscreen);
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open, close, place]);

  // el foco sigue al día/mes/año activo de la cuadrícula
  useEffect(() => {
    if (open && focusGrid.current) {
      gridRef.current?.querySelector<HTMLButtonElement>('[data-active="true"]')?.focus();
    }
  }, [open, view, cursor]);

  const moveTo = (iso: string) => {
    focusGrid.current = true;
    setCursor(clampIso(iso, min, max));
  };

  const onGridKey = (e: React.KeyboardEvent) => {
    let next: string | null = null;
    if (view === 'days') {
      switch (e.key) {
        case 'ArrowLeft':
          next = addDays(cursor, -1);
          break;
        case 'ArrowRight':
          next = addDays(cursor, 1);
          break;
        case 'ArrowUp':
          next = addDays(cursor, -7);
          break;
        case 'ArrowDown':
          next = addDays(cursor, 7);
          break;
        case 'PageUp':
          next = addMonths(cursor, e.shiftKey ? -12 : -1);
          break;
        case 'PageDown':
          next = addMonths(cursor, e.shiftKey ? 12 : 1);
          break;
        case 'Home':
          next = addDays(cursor, -weekday(cursor));
          break;
        case 'End':
          next = addDays(cursor, 6 - weekday(cursor));
          break;
      }
    } else if (view === 'months') {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }[e.key];
      if (step) {
        next = addMonths(cursor, step);
      }
    } else {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 }[e.key];
      if (step) {
        next = withYearMonth(cursor, Math.min(maxY, Math.max(minY, cy + step)), cm);
      }
    }
    if (next) {
      e.preventDefault();
      moveTo(next);
    }
  };

  const onPopKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (view !== 'days') {
        focusGrid.current = true;
        setView('days');
      } else {
        close();
      }
    }
  };

  const applyTyped = () => {
    const iso = parseTyped(typed);
    if (!iso || iso < min || iso > max) {
      setTypedError(true);
      return;
    }
    pick(iso);
  };

  const shiftMonth = (n: number) => {
    focusGrid.current = false;
    setCursor(clampIso(addMonths(cursor, n), min, max));
  };

  const label = (() => {
    const { y, m, d } = parseIso(value);
    return `${WEEKDAYS[weekday(value)]} ${String(d).padStart(2, '0')} ${MONTH_SHORT[m]} ${y}`;
  })();

  const years = Array.from({ length: maxY - minY + 1 }, (_, i) => minY + i);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={cx(styles.trigger, open && styles.triggerOpen)}
        onClick={() => (open ? close() : openPicker())}
        onKeyDown={(e) => {
          if (!open && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            openPicker();
          }
        }}
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Fecha simulada: ${formatDmy(value)}. Cambiar fecha`}
        data-testid="ems-sim-day-input"
      >
        <Icon name="calendar-alt" size="sm" />
        <span className={styles.triggerText}>{label}</span>
        <Icon name="angle-down" size="sm" />
      </button>

      {open &&
        host &&
        createPortal(
          <div
            ref={popRef}
            className={styles.pop}
            style={{ top: pos.top, left: pos.left, maxHeight: pos.maxHeight }}
            role="dialog"
            aria-label="Elegir fecha simulada"
            onKeyDown={onPopKey}
            data-testid="ems-date-picker"
          >
            <div className={styles.head}>
              <button
                type="button"
                className={styles.navBtn}
                onClick={() => (view === 'years' ? undefined : shiftMonth(view === 'months' ? -12 : -1))}
                disabled={view === 'years' || (view === 'months' ? cy <= minY : cursorYm <= minYm)}
                aria-label={view === 'months' ? 'Año anterior' : 'Mes anterior'}
              >
                <Icon name="angle-left" />
              </button>
              <button
                type="button"
                className={cx(styles.headBtn, view === 'months' && styles.headBtnOn)}
                onClick={() => {
                  focusGrid.current = true;
                  setView(view === 'months' ? 'days' : 'months');
                }}
                aria-label={`Mes: ${MONTH_NAMES[cm]}. Elegir mes`}
                aria-pressed={view === 'months'}
                data-testid="ems-date-month"
              >
                {MONTH_NAMES[cm]}
                <Icon name={view === 'months' ? 'angle-up' : 'angle-down'} size="sm" />
              </button>
              <button
                type="button"
                className={cx(styles.headBtn, view === 'years' && styles.headBtnOn)}
                onClick={() => {
                  focusGrid.current = true;
                  setView(view === 'years' ? 'days' : 'years');
                }}
                aria-label={`Año: ${cy}. Elegir año`}
                aria-pressed={view === 'years'}
                data-testid="ems-date-year"
              >
                {cy}
                <Icon name={view === 'years' ? 'angle-up' : 'angle-down'} size="sm" />
              </button>
              <button
                type="button"
                className={styles.navBtn}
                onClick={() => (view === 'years' ? undefined : shiftMonth(view === 'months' ? 12 : 1))}
                disabled={view === 'years' || (view === 'months' ? cy >= maxY : cursorYm >= maxYm)}
                aria-label={view === 'months' ? 'Año siguiente' : 'Mes siguiente'}
              >
                <Icon name="angle-right" />
              </button>
            </div>

            <div ref={gridRef} onKeyDown={onGridKey}>
              {view === 'days' && (
                <div role="grid" aria-label={`${MONTH_NAMES[cm]} de ${cy}`}>
                  <div className={styles.week} role="row">
                    {WEEKDAYS.map((w, i) => (
                      <span key={w} className={cx(styles.dow, i >= 5 && styles.weekend)} role="columnheader">
                        <abbr title={WEEKDAY_NAMES[i]}>{w}</abbr>
                      </span>
                    ))}
                  </div>
                  {Array.from({ length: 6 }, (_, row) => (
                    <div key={row} className={styles.week} role="row">
                      {monthGrid(cy, cm)
                        .slice(row * 7, row * 7 + 7)
                        .map((iso) => {
                          const { m, d } = parseIso(iso);
                          const out = iso < min || iso > max;
                          const active = iso === cursor;
                          return (
                            <span key={iso} role="gridcell" aria-selected={iso === value}>
                              <button
                                type="button"
                                className={cx(
                                  styles.cell,
                                  styles.day,
                                  m !== cm && styles.otherMonth,
                                  iso === today && styles.today,
                                  iso === value && styles.selected
                                )}
                                tabIndex={active ? 0 : -1}
                                data-active={active}
                                disabled={out}
                                onClick={() => pick(iso)}
                                aria-label={`${WEEKDAY_NAMES[weekday(iso)]} ${d} de ${MONTH_NAMES[m]} de ${parseIso(iso).y}`}
                                aria-current={iso === today ? 'date' : undefined}
                              >
                                {d}
                              </button>
                            </span>
                          );
                        })}
                    </div>
                  ))}
                </div>
              )}

              {view === 'months' && (
                <div className={styles.grid3} role="listbox" aria-label={`Meses de ${cy}`}>
                  {MONTH_SHORT.map((name, m) => {
                    const ym = toIso(cy, m, 1).slice(0, 7);
                    const active = m === cm;
                    return (
                      <button
                        key={name}
                        type="button"
                        role="option"
                        aria-selected={ym === value.slice(0, 7)}
                        className={cx(styles.cell, styles.big, ym === value.slice(0, 7) && styles.selected)}
                        tabIndex={active ? 0 : -1}
                        data-active={active}
                        disabled={ym < minYm || ym > maxYm}
                        onClick={() => {
                          focusGrid.current = true;
                          setCursor(clampIso(withYearMonth(cursor, cy, m), min, max));
                          setView('days');
                        }}
                        aria-label={`${MONTH_NAMES[m]} de ${cy}`}
                      >
                        {name}
                      </button>
                    );
                  })}
                </div>
              )}

              {view === 'years' && (
                <div className={styles.grid4} role="listbox" aria-label="Años">
                  {years.map((y) => {
                    const active = y === cy;
                    return (
                      <button
                        key={y}
                        type="button"
                        role="option"
                        aria-selected={y === parseIso(value).y}
                        className={cx(
                          styles.cell,
                          styles.big,
                          y === parseIso(value).y && styles.selected,
                          today && y === parseIso(today).y && styles.today
                        )}
                        tabIndex={active ? 0 : -1}
                        data-active={active}
                        onClick={() => {
                          focusGrid.current = true;
                          setCursor(clampIso(withYearMonth(cursor, y, cm), min, max));
                          setView('months');
                        }}
                      >
                        {y}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <form
              className={styles.foot}
              onSubmit={(e) => {
                e.preventDefault();
                applyTyped();
              }}
            >
              <input
                className={cx(styles.typed, typedError && styles.typedError)}
                value={typed}
                onChange={(e) => {
                  setTyped(e.currentTarget.value);
                  setTypedError(false);
                }}
                placeholder="dd/mm/aaaa"
                aria-label="Escribir fecha (dd/mm/aaaa)"
                aria-invalid={typedError}
                data-testid="ems-date-typed"
              />
              <button type="submit" className={styles.footBtn}>
                Ir
              </button>
              {today && today >= min && today <= max && (
                <button type="button" className={styles.footBtn} onClick={() => pick(today)}>
                  Hoy
                </button>
              )}
            </form>
            <div className={cx(styles.hint, typedError && styles.hintError)} aria-live="polite">
              {typedError
                ? `Fecha no válida: debe estar entre ${formatDmy(min)} y ${formatDmy(max)}`
                : `De ${formatDmy(min)} a ${formatDmy(max)}`}
            </div>
          </div>,
          host
        )}
    </>
  );
};

const getStyles = (theme: GrafanaTheme2) => {
  const accent = theme.visualization.getColorByName('orange');
  const ring = `outline: 2px solid ${colorManipulator.alpha(accent, 0.7)}; outline-offset: 1px;`;
  return {
    trigger: css`
      display: inline-flex;
      align-items: center;
      gap: ${theme.spacing(0.75)};
      height: 28px;
      padding: 0 ${theme.spacing(1)};
      border: 1px solid ${theme.colors.border.medium};
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.canvas};
      color: ${theme.colors.text.primary};
      font-size: ${theme.typography.bodySmall.fontSize};
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      cursor: pointer;
      &:hover:not(:disabled) {
        border-color: ${theme.colors.border.strong};
      }
      &:focus-visible {
        ${ring}
      }
      &:disabled {
        cursor: not-allowed;
        color: ${theme.colors.text.disabled};
      }
      svg {
        color: ${theme.colors.text.secondary};
      }
    `,
    triggerOpen: css`
      border-color: ${accent};
      svg:first-child {
        color: ${accent};
      }
    `,
    triggerText: css`
      text-transform: capitalize;
    `,
    pop: css`
      position: fixed;
      overflow-y: auto;
      overscroll-behavior: contain;
      z-index: ${theme.zIndex.portal};
      width: ${POP_W}px;
      padding: ${theme.spacing(1)};
      border: 1px solid ${theme.colors.border.medium};
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.primary};
      box-shadow: ${theme.shadows.z3};
      color: ${theme.colors.text.primary};
      font-family: ${theme.typography.fontFamily};
      font-size: ${theme.typography.bodySmall.fontSize};
      button:focus-visible,
      input:focus-visible {
        ${ring}
      }
    `,
    head: css`
      display: flex;
      align-items: center;
      gap: ${theme.spacing(0.5)};
      margin-bottom: ${theme.spacing(1)};
    `,
    navBtn: css`
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border: none;
      border-radius: ${theme.shape.radius.default};
      background: transparent;
      color: ${theme.colors.text.secondary};
      cursor: pointer;
      &:hover:not(:disabled) {
        background: ${theme.colors.action.hover};
        color: ${theme.colors.text.primary};
      }
      &:disabled {
        opacity: 0.3;
        cursor: default;
      }
    `,
    headBtn: css`
      flex: 1;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: ${theme.spacing(0.5)};
      height: 28px;
      border: 1px solid ${theme.colors.border.weak};
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.secondary};
      color: ${theme.colors.text.primary};
      font-size: ${theme.typography.body.fontSize};
      font-weight: ${theme.typography.fontWeightMedium};
      text-transform: capitalize;
      cursor: pointer;
      &:hover {
        border-color: ${theme.colors.border.strong};
      }
    `,
    headBtnOn: css`
      border-color: ${accent};
      color: ${accent};
    `,
    week: css`
      display: grid;
      grid-template-columns: repeat(7, 1fr);
      gap: 2px;
      margin-bottom: 2px;
    `,
    dow: css`
      text-align: center;
      padding: ${theme.spacing(0.25, 0)};
      color: ${theme.colors.text.secondary};
      font-size: 11px;
      abbr {
        text-decoration: none;
      }
    `,
    weekend: css`
      font-style: italic;
    `,
    cell: css`
      width: 100%;
      border: 1px solid transparent;
      border-radius: ${theme.shape.radius.default};
      background: transparent;
      color: ${theme.colors.text.primary};
      font-variant-numeric: tabular-nums;
      cursor: pointer;
      &:hover:not(:disabled) {
        background: ${theme.colors.action.hover};
      }
      &:disabled {
        color: ${theme.colors.text.disabled};
        opacity: 0.4;
        cursor: not-allowed;
        text-decoration: line-through;
      }
    `,
    day: css`
      height: 32px;
    `,
    big: css`
      height: 40px;
      text-transform: capitalize;
    `,
    otherMonth: css`
      color: ${theme.colors.text.disabled};
    `,
    today: css`
      border-color: ${colorManipulator.alpha(accent, 0.8)};
    `,
    selected: css`
      background: ${accent};
      border-color: ${accent};
      color: ${theme.colors.getContrastText(accent)};
      font-weight: ${theme.typography.fontWeightMedium};
      &:hover:not(:disabled) {
        background: ${colorManipulator.lighten(accent, 0.1)};
      }
    `,
    grid3: css`
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: ${theme.spacing(0.5)};
    `,
    grid4: css`
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: ${theme.spacing(0.5)};
    `,
    foot: css`
      display: flex;
      gap: ${theme.spacing(0.5)};
      margin-top: ${theme.spacing(1)};
      padding-top: ${theme.spacing(1)};
      border-top: 1px solid ${theme.colors.border.weak};
    `,
    typed: css`
      flex: 1;
      min-width: 0;
      height: 28px;
      padding: 0 ${theme.spacing(1)};
      border: 1px solid ${theme.colors.border.medium};
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.canvas};
      color: ${theme.colors.text.primary};
      font: inherit;
      font-variant-numeric: tabular-nums;
    `,
    typedError: css`
      border-color: ${theme.colors.error.border};
    `,
    footBtn: css`
      height: 28px;
      padding: 0 ${theme.spacing(1.25)};
      border: 1px solid ${theme.colors.border.medium};
      border-radius: ${theme.shape.radius.default};
      background: ${theme.colors.background.secondary};
      color: ${theme.colors.text.primary};
      cursor: pointer;
      &:hover {
        border-color: ${accent};
        color: ${accent};
      }
    `,
    hint: css`
      margin-top: ${theme.spacing(0.5)};
      color: ${theme.colors.text.secondary};
      font-size: 11px;
    `,
    hintError: css`
      color: ${theme.colors.error.text};
    `,
  };
};
