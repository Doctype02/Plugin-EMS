import { demoFromJson, demoToJson, demoUrl } from './demoSync';

describe('demostración guardada en el servidor', () => {
  it('con HTTPS va al mismo origen; en la red local, al puerto 1881', () => {
    expect(
      demoUrl('http://{host}:1880/ems/control', {
        protocol: 'https:',
        origin: 'https://ems.ejemplo',
        hostname: 'ems.ejemplo',
      })
    ).toBe('https://ems.ejemplo/ems/demo');
    expect(
      demoUrl('http://{host}:1880/ems/control', {
        protocol: 'http:',
        origin: 'http://192.168.0.23:3000',
        hostname: '192.168.0.23',
      })
    ).toBe('http://192.168.0.23:1881/ems/demo');
  });

  it('conserva los «hasta liberar» (Infinity) al guardar', () => {
    const s = {
      clock: { anchorReal: 1, anchorSim: 2, speed: 60, playing: true },
      opts: { limitKw: 170, overrides: { Z02: { setpoint: 23, since: 0, until: Infinity } } },
      updatedAt: 5,
    };
    expect(demoFromJson(demoToJson(s)).opts.overrides!.Z02.until).toBe(Infinity);
  });
});
