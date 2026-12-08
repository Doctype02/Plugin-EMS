import { PanelPlugin } from '@grafana/data';
import { EmsOptions } from './types';
import { EmsRoot } from './components/EmsRoot';
import { VIEW_LABELS, ViewMode } from './building/views';
import { SPEEDS } from './building/clock';
import { FLOORS, LIMIT_KW, LIMIT_RANGE } from './building/model';

export const plugin = new PanelPlugin<EmsOptions>(EmsRoot).setPanelOptions((builder) =>
  builder
    .addRadio({
      path: 'mode',
      name: 'Modo',
      description:
        'Edificio 3D, o franja de sincronización: mantiene el dashboard donde se coloca en el día y hora simulados del Edificio 3D',
      defaultValue: 'edificio',
      settings: {
        options: [
          { value: 'edificio', label: 'Edificio 3D' },
          { value: 'sincronizacion', label: 'Sincronización' },
          { value: 'grafica', label: 'Gráfica' },
        ],
      },
    })
    .addBooleanSwitch({
      path: 'pdfReport',
      name: 'Botón «Descargar PDF»',
      description:
        'Descarga el resumen del día simulado con las gráficas del dashboard. Las cifras salen de las consultas de este panel (refId ENERGIA, SOLAR_KWH, COMPRA, CREDITO, CONSUMO, SOLAR, RED)',
      defaultValue: false,
      showIf: (c) => c.mode === 'sincronizacion',
    })
    .addRadio({
      path: 'chartKind',
      name: 'Tipo de gráfica',
      defaultValue: 'lineas',
      settings: {
        options: [
          { value: 'lineas', label: 'Líneas' },
          { value: 'barras', label: 'Barras' },
        ],
      },
      showIf: (c) => c.mode === 'grafica',
    })
    .addTextInput({ path: 'yUnit', name: 'Unidad del eje y', defaultValue: 'kW', showIf: (c) => c.mode === 'grafica' })
    .addNumberInput({ path: 'decimals', name: 'Decimales', defaultValue: 0, showIf: (c) => c.mode === 'grafica' })
    .addTextInput({
      path: 'labelUnit',
      name: 'Unidad del texto dentro de las barras',
      defaultValue: 'kWh',
      showIf: (c) => c.mode === 'grafica',
    })
    .addBooleanSwitch({
      path: 'monthlyMax',
      name: 'Rotular el máximo de cada mes',
      defaultValue: false,
      showIf: (c) => c.mode === 'grafica' && c.chartKind === 'lineas',
    })
    .addBooleanSwitch({
      path: 'summary',
      name: 'Energía en la leyenda y banda de ahorro',
      defaultValue: false,
      showIf: (c) => c.mode === 'grafica' && c.chartKind === 'lineas',
    })
    .addRadio({
      path: 'defaultView',
      name: 'Vista inicial',
      defaultValue: 'status',
      settings: {
        options: (Object.keys(VIEW_LABELS) as ViewMode[]).map((value) => ({ value, label: VIEW_LABELS[value] })),
      },
    })
    .addRadio({
      path: 'azimuth',
      name: 'Orientación inicial',
      description: 'Rotación del edificio en la vista isométrica',
      defaultValue: 0,
      settings: {
        options: [
          { value: 0, label: 'Sur-este' },
          { value: 90, label: 'Sur-oeste' },
          { value: 180, label: 'Nor-oeste' },
          { value: 270, label: 'Nor-este' },
        ],
      },
    })
    .addSelect({
      path: 'defaultFloor',
      name: 'Planta inicial',
      description:
        'Automática: la planta con la alarma más grave (sin alarmas, la planta baja). Se cambia con el selector de plantas del panel',
      defaultValue: 'auto',
      settings: {
        options: [
          { value: 'auto', label: 'Automática (alarma más grave)' },
          { value: 'all', label: 'Edificio completo' },
          { value: 'roof', label: 'Azotea' },
          ...[...FLOORS].reverse().map((f) => ({ value: String(f.level), label: `${f.short} · ${f.name}` })),
        ],
      },
    })
    .addBooleanSwitch({
      path: 'exploded',
      name: 'Vista explotada',
      description:
        'Planta: interior en corte (apagado = exterior). Edificio: plantas separadas (apagado = volumen compacto)',
      defaultValue: true,
    })
    .addNumberInput({
      path: 'limitKw',
      name: 'Límite de demanda (kW)',
      description: `Límite del EMS para la respuesta a la demanda (si los datos no traen limite_kw); Node-RED acepta ${LIMIT_RANGE[0]}–${LIMIT_RANGE[1]} kW`,
      defaultValue: LIMIT_KW,
      settings: { min: LIMIT_RANGE[0], max: LIMIT_RANGE[1] },
    })
    .addRadio({
      path: 'pvMode',
      name: 'Fotovoltaica en la azotea',
      description:
        'Automático: en vivo se muestra si el medidor publica p_fv_kw; en demostración se simula el edificio con FV',
      defaultValue: 'auto',
      settings: {
        options: [
          { value: 'auto', label: 'Automático' },
          { value: 'on', label: 'Con FV' },
          { value: 'off', label: 'Sin FV' },
        ],
      },
    })
    .addBooleanSwitch({
      path: 'demoMode',
      name: 'Datos de demostración',
      description:
        'Simula el edificio en el navegador. Apagado, usa las consultas del panel (InfluxDB, docs/CONTRATO.md)',
      defaultValue: true,
    })
    .addBooleanSwitch({
      path: 'syncDemo',
      name: 'Guardar la demostración en el servidor',
      description:
        'Lo que se elige en el panel (hora, día, velocidad, eventos, controles) se guarda en el servicio ems-demo, que escribe los mismos datos en InfluxDB para «Tiempo real» y los demás dashboards',
      defaultValue: true,
      showIf: (c) => c.demoMode,
    })
    .addRadio({
      path: 'demoSpeed',
      name: 'Velocidad inicial de la simulación',
      description: 'Se cambia en la barra de tiempo del panel; 1 = hora real de Panamá',
      defaultValue: 60,
      settings: {
        options: SPEEDS.map((s) => ({ value: s.value, label: s.label, description: s.hint })),
      },
      showIf: (c) => c.demoMode,
    })
    .addRadio({
      path: 'demoController',
      name: 'Control simulado',
      description: 'EMS por reglas con limitador de demanda, o la operación del modelo EnergyPlus (línea base)',
      defaultValue: 'reglas_dr',
      settings: {
        options: [
          { value: 'reglas_dr', label: 'EMS (reglas + DR)' },
          { value: 'baseline', label: 'Línea base E+' },
        ],
      },
      showIf: (c) => c.demoMode,
    })
    .addBooleanSwitch({
      path: 'showTimeBar',
      name: 'Barra de tiempo',
      description: 'Elegir día, hora y velocidad de la simulación desde el panel',
      defaultValue: true,
    })
    .addBooleanSwitch({
      path: 'animations',
      name: 'Animaciones',
      description:
        'Personas, aire de los difusores, ventiladores, LEDs y flujo eléctrico (se apagan si el sistema pide menos movimiento)',
      defaultValue: true,
    })
    .addBooleanSwitch({
      path: 'allowControl',
      name: 'Permitir control del edificio',
      description: 'Overrides por zona y parámetros del EMS (requiere rol Editor o Admin)',
      defaultValue: true,
    })
    .addTextInput({
      path: 'controlUrl',
      name: 'URL de control (Node-RED)',
      description:
        'Endpoint HTTP que publica los comandos por MQTT en modo en vivo. {host} = el host con el que se abrió Grafana',
      defaultValue: 'http://{host}:1880/ems/control',
      showIf: (c) => c.allowControl && !c.demoMode,
    })
    .addBooleanSwitch({ path: 'showSummary', name: 'Mostrar encabezado', defaultValue: true })
    .addBooleanSwitch({
      path: 'showSidebar',
      name: 'Mostrar panel lateral',
      description: 'Alarmas, medidor y detalle de zona (en paneles anchos)',
      defaultValue: true,
    })
);
