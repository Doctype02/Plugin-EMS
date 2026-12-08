import { referenceLines } from './demo-engine';
import { newEvent } from '../src/building/events';
import { SimOptions } from '../src/building/simulator';

const at = (h: number, m = 0, day = 3) => Date.UTC(2026, 10, day, h + 5, m);

describe('línea base y pronóstico del día', () => {
  it('no cambian cuando se simula una falla', () => {
    const opts: SimOptions = { limitKw: 170, pv: true, demoIncidents: false };
    const sinFalla = referenceLines(at(11), opts);
    const conFalla = referenceLines(at(11), {
      ...opts,
      events: [
        newEvent('corte_energia', at(9), 60),
        newEvent('falla_vrf', at(10), 120, { unit: 'VRF-P2' }),
      ],
      sensors: { Z03: { since: at(8), until: at(12), temp: 35 } as never },
      demoIncidents: true,
    });
    expect(conFalla.length).toBeGreaterThan(0);
    expect(conFalla).toEqual(sinFalla);
  });

  it('el pronóstico sí sigue lo que el operador eligió (límite de demanda)', () => {
    const a = referenceLines(at(11), { limitKw: 170, pv: true, demoIncidents: false });
    const b = referenceLines(at(11), { limitKw: 60, pv: true, demoIncidents: false });
    const pron = (l: string[]) => l.filter((x) => x.includes('escenario=sim_pron'));
    const base = (l: string[]) => l.filter((x) => x.includes('escenario=sim_base'));
    expect(pron(b)).not.toEqual(pron(a));
    expect(base(b)).toEqual(base(a));
  });
});
