import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SimDatePicker } from './SimDatePicker';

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
