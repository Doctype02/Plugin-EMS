import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SimDatePicker, placePopover, portalHost } from './SimDatePicker';

const Harness = ({ start = '2026-12-05', onChange }: { start?: string; onChange?: (v: string) => void }) => {
  const [v, setV] = useState(start);
  return (
    <SimDatePicker
      value={v}
      min="2011-01-01"
      max="2027-12-31"
      getToday={() => '2026-12-05'}
      onChange={(x) => {
        setV(x);
        onChange?.(x);
      }}
    />
  );
};

const open = () => fireEvent.click(screen.getByTestId('ems-sim-day-input'));

describe('SimDatePicker', () => {
  it('elige año, mes y día con tres clics', () => {
    const spy = jest.fn();
    render(<Harness onChange={spy} />);
    open();
    fireEvent.click(screen.getByTestId('ems-date-year'));
    fireEvent.click(screen.getByRole('option', { name: '2015' }));
    fireEvent.click(screen.getByRole('option', { name: 'marzo de 2015' }));
    fireEvent.click(screen.getByRole('button', { name: 'martes 17 de marzo de 2015' }));
    expect(spy).toHaveBeenCalledWith('2015-03-17');
    expect(screen.queryByTestId('ems-date-picker')).toBeNull();
    expect(screen.getByTestId('ems-sim-day-input')).toHaveTextContent('Ma 17 mar 2015');
  });

  it('sólo ofrece los años 2011 a 2027 y bloquea días fuera del rango', () => {
    render(<Harness start="2011-01-03" />);
    open();
    expect(screen.getByRole('button', { name: 'viernes 31 de diciembre de 2010' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mes anterior' })).toBeDisabled();
    fireEvent.click(screen.getByTestId('ems-date-year'));
    const years = screen.getAllByRole('option').map((o) => o.textContent);
    expect(years[0]).toBe('2011');
    expect(years[years.length - 1]).toBe('2027');
    expect(years).toHaveLength(17);
  });

  it('se maneja con teclado: flechas, RePág y Mayús+AvPág, Intro', () => {
    const spy = jest.fn();
    render(<Harness onChange={spy} />);
    open();
    const day = screen.getByRole('button', { name: 'sábado 5 de diciembre de 2026' });
    expect(day).toHaveFocus();
    fireEvent.keyDown(day, { key: 'ArrowRight' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'domingo 13 de diciembre de 2026' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'PageUp' });
    fireEvent.keyDown(document.activeElement!, { key: 'PageDown', shiftKey: true });
    expect(screen.getByRole('button', { name: 'sábado 13 de noviembre de 2027' })).toHaveFocus();
    fireEvent.keyDown(document.activeElement!, { key: 'PageDown', shiftKey: true });
    // no pasa de 31/12/2027
    expect(screen.getByRole('button', { name: 'viernes 31 de diciembre de 2027' })).toHaveFocus();
    fireEvent.click(document.activeElement!);
    expect(spy).toHaveBeenCalledWith('2027-12-31');
  });

  it('Esc cierra sin cambiar la fecha', () => {
    const spy = jest.fn();
    render(<Harness onChange={spy} />);
    open();
    fireEvent.keyDown(screen.getByTestId('ems-date-picker'), { key: 'Escape' });
    expect(screen.queryByTestId('ems-date-picker')).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });

  it('acepta una fecha escrita y rechaza la que está fuera del rango', () => {
    const spy = jest.fn();
    render(<Harness onChange={spy} />);
    open();
    const input = screen.getByTestId('ems-date-typed');
    fireEvent.change(input, { target: { value: '01/01/2010' } });
    fireEvent.submit(input);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(spy).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '4/7/2019' } });
    fireEvent.submit(input);
    expect(spy).toHaveBeenCalledWith('2019-07-04');
  });
});

describe('placePopover', () => {
  const btn = (top: number) => ({ top, bottom: top + 28, left: 700 });

  it('abre debajo del botón si cabe', () => {
    expect(placePopover(btn(290), 346, 1600, 1000)).toEqual({ top: 322, left: 700 });
  });

  it('abre encima si debajo no cabe', () => {
    expect(placePopover(btn(500), 346, 1600, 700)).toEqual({ top: 150, left: 700 });
  });

  it('en una ventana de portátil de 14" se sube hasta caber entero, aunque tape el botón', () => {
    // 1366×768 con la barra del navegador: ~1366×600 visibles; botón a media altura
    const p = placePopover(btn(290), 346, 1366, 600);
    expect(p.top).toBeGreaterThanOrEqual(8);
    expect(p.top + 346).toBeLessThanOrEqual(592);
    expect(p.maxHeight).toBeUndefined();
  });

  it('si la ventana es más baja que el calendario, limita la altura y se desplaza por dentro', () => {
    expect(placePopover(btn(100), 346, 1280, 300)).toEqual({ top: 8, left: 700, maxHeight: 284 });
  });

  it('no se sale por la derecha', () => {
    expect(placePopover({ top: 100, bottom: 128, left: 1200 }, 346, 1280, 900).left).toBe(1280 - 296 - 8);
  });
});

describe('pantalla completa', () => {
  afterEach(() => {
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: null });
  });

  it('monta el calendario dentro del elemento a pantalla completa', () => {
    const panel = document.createElement('div');
    document.body.appendChild(panel);
    render(<Harness />, { container: panel });
    Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: panel });
    open();
    expect(panel.contains(screen.getByTestId('ems-date-picker'))).toBe(true);
    expect(portalHost(screen.getByTestId('ems-sim-day-input'))).toBe(panel);
  });

  it('sin pantalla completa lo monta en el body', () => {
    expect(portalHost(null)).toBe(document.body);
  });
});
