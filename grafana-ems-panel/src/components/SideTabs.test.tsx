import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { SideTabItem, SideTabs } from './SideTabs';

type K = 'a' | 'b' | 'c';
const ITEMS: Array<SideTabItem<K>> = [
  { key: 'a', label: 'Resumen', icon: 'apps' },
  { key: 'b', label: 'Alarmas', icon: 'bell', count: 3, countLabel: '3 alarmas activas', tone: 'error' },
  { key: 'c', label: 'Control', icon: 'sliders-v-alt' },
];

const Harness = ({ width = 360 }: { width?: number }) => {
  const [active, setActive] = useState<K>('a');
  return <SideTabs items={ITEMS} active={active} onChange={setActive} width={width} idPrefix="t" />;
};

describe('SideTabs', () => {
  it('expone pestañas accesibles con el nombre exacto y la insignia aparte', () => {
    render(<Harness />);
    const alarmas = screen.getByRole('tab', { name: 'Alarmas' });
    expect(alarmas).toHaveAttribute('aria-selected', 'false');
    expect(alarmas).toHaveAttribute('aria-description', '3 alarmas activas');
    expect(alarmas).toHaveTextContent('3');
    expect(screen.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('tabindex', '0');
  });

  it('cambia con clic y con las flechas, Inicio y Fin', () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole('tab', { name: 'Control' }));
    expect(screen.getByRole('tab', { name: 'Control' })).toHaveAttribute('aria-selected', 'true');
    const list = screen.getByRole('tablist');
    fireEvent.keyDown(list, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(list, { key: 'ArrowLeft' });
    expect(screen.getByRole('tab', { name: 'Control' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(list, { key: 'Home' });
    expect(screen.getByRole('tab', { name: 'Resumen' })).toHaveFocus();
    fireEvent.keyDown(list, { key: 'End' });
    expect(screen.getByRole('tab', { name: 'Control' })).toHaveAttribute('aria-selected', 'true');
  });

  it('en muy poco ancho deja solo los iconos, con el nombre accesible intacto', () => {
    render(<Harness width={240} />);
    expect(screen.queryByText('Resumen')).toBeNull();
    expect(screen.getByRole('tab', { name: 'Resumen' })).toHaveAttribute('title', 'Resumen');
  });
});
