import { eventsFromSelections, mergeEvents, mergeOccupancy, occupancyFromSelections } from './selections';
import { SimSelection } from './telemetry';

const at = Date.UTC(2026, 10, 3, 15, 0);
const MIN = 60_000;
const sel: SimSelection[] = [
  {
    tipo: 'evento',
    id: 'ola',
    clase: 'ola_calor',
    objetivo: 'edificio',
    detalle: 'Ola de calor',
    usuario: 'ana',
    remainingMin: 45,
    elapsedMin: 15,
    intensity: 4,
  },
  {
    tipo: 'evento',
    id: 'inc',
    clase: 'incendio',
    objetivo: 'Z03',
    detalle: 'Incendio',
    usuario: '',
    remainingMin: 10,
    elapsedMin: 5,
  },
  {
    tipo: 'ocupacion',
    id: 'ocupacion-Z02',
    clase: 'ocupacion',
    objetivo: 'Z02',
    detalle: '5 personas',
    usuario: 'ana',
    remainingMin: 30,
    people: 5,
  },
  {
    tipo: 'ocupacion',
    id: 'ocupacion-*',
    clase: 'ocupacion',
    objetivo: 'edificio',
    detalle: '50 %',
    usuario: '',
    pct: 50,
  },
  {
    tipo: 'unidad',
    id: 'unidad-VRF-P1',
    clase: 'ajuste_unidad',
    objetivo: 'VRF-P1',
    detalle: 'tope 60 %',
    usuario: '',
  },
];

describe('selecciones guardadas por el gemelo', () => {
  it('se convierten en eventos y personas del panel con su inicio y fin', () => {
    const ev = eventsFromSelections(sel, at);
    expect(ev).toEqual([
      { id: 'ola', kind: 'ola_calor', start: at - 15 * MIN, end: at + 45 * MIN, intensity: 4 },
      { id: 'inc', kind: 'incendio', zone: 'Z03', start: at - 5 * MIN, end: at + 10 * MIN },
    ]);
    const oc = occupancyFromSelections(sel, at);
    expect(oc.Z02).toEqual({ people: 5, since: at, until: at + 30 * MIN, user: 'ana' });
    expect(oc['*']).toEqual({ pct: 50, since: at, until: Infinity });
  });

  it('lo enviado después del último paso del gemelo se conserva hasta que lo confirme', () => {
    const twin = eventsFromSelections(sel, at);
    const nuevo = { id: 'corte', kind: 'corte_energia' as const, start: at + 2 * MIN, end: at + 32 * MIN };
    const viejo = {
      id: 'terminado',
      kind: 'puerta_abierta' as const,
      zone: 'Z01',
      start: at - 60 * MIN,
      end: at - MIN,
    };
    expect(mergeEvents([nuevo, viejo], twin, at).map((e) => e.id)).toEqual(['ola', 'inc', 'corte']);
    const occ = mergeOccupancy(
      { Z07: { people: 2, since: at + MIN, until: at + 9 * MIN } },
      occupancyFromSelections(sel, at),
      at
    );
    expect(Object.keys(occ).sort()).toEqual(['*', 'Z02', 'Z07']);
  });
});
