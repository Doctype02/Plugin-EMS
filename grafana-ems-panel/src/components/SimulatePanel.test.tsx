import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SimulatePanel } from './SimulatePanel';
import { newEvent } from 'building/events';
import { simulate } from 'building/simulator';

const H = 3_600_000;
const d0 = Date.UTC(2026, 11, 8, 5); // 8 dic 2026, 00:00 de Panamá
const now = d0 + 11 * H;
const sim = { limitKw: 75, demoIncidents: false };

const setup = (events = [newEvent('incendio', d0 + 10 * H, 45, { zone: 'Z09' })]) => {
  const onSaveDay = jest.fn();
  const onDeleteDay = jest.fn();
  render(
    <SimulatePanel
      now={now}
      snapshot={simulate(now, sim)}
      sim={sim}
      events={events}
      demoIncidents={false}
      canControl
      live={false}
      onCommand={jest.fn()}
      onDemoIncidents={jest.fn()}
      dayStart={d0}
      onSaveDay={onSaveDay}
      onDeleteDay={onDeleteDay}
    />
  );
  return { onSaveDay, onDeleteDay };
};

describe('Simular: fallas del día', () => {
  it('avisa que la falla no está guardada y permite guardarla', () => {
    const { onSaveDay } = setup();
    expect(screen.getByTestId('ems-day-events-status').textContent).toContain('1 falla sin guardar');
    fireEvent.click(screen.getByTestId('ems-day-save'));
    expect(onSaveDay).toHaveBeenCalledTimes(1);
  });

  it('con todo guardado no se puede volver a guardar, y eliminar pide confirmación', () => {
    const { onDeleteDay } = setup([{ ...newEvent('incendio', d0 + 10 * H, 45, { zone: 'Z09' }), saved: true }]);
    expect(screen.getByTestId('ems-day-events-status').textContent).toContain('1 falla guardada');
    expect((screen.getByTestId('ems-day-save') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId('ems-day-delete'));
    expect(onDeleteDay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Eliminar' }));
    expect(onDeleteDay).toHaveBeenCalledTimes(1);
  });
});
