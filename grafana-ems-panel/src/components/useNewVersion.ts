import { useEffect, useState } from 'react';
import { config } from '@grafana/runtime';

const ID = 'doctype02-ems-panel';

/**
 * Grafana es una aplicación de una sola página: si se actualiza el panel mientras una pestaña está abierta, esa
 * pestaña sigue con el código viejo hasta recargarla. Cada minuto se compara la versión del servidor con la que
 * cargó la página; devuelve la nueva si cambió.
 */
export function useNewVersion(): string | undefined {
  const [nueva, setNueva] = useState<string | undefined>();
  useEffect(() => {
    const cargada = config.panels?.[ID]?.info?.version;
    if (!cargada) {
      return;
    }
    let alive = true;
    const check = () =>
      fetch(`${config.appSubUrl ?? ''}/public/plugins/${ID}/plugin.json`, { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : undefined))
        .then((p) => {
          const v = p?.info?.version;
          if (alive && v && v !== cargada) {
            setNueva(v);
          }
        })
        .catch(() => undefined);
    const first = setTimeout(check, 5000);
    const timer = setInterval(check, 60_000);
    return () => {
      alive = false;
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  return nueva;
}
