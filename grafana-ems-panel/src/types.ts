import { Azimuth } from 'building/iso';
import { ViewMode } from 'building/views';

export interface EmsOptions {
  /** «edificio» (panel 3D) o «sincronizacion» (franja que mantiene un dashboard en el día simulado del 3D). */
  mode?: 'edificio' | 'sincronizacion' | 'grafica';
  /**
   * Franja de sincronización: botón «Descargar PDF» con el resumen del día simulado. Las cifras salen de las
   * consultas de la propia franja (refId ENERGIA, SOLAR_KWH, COMPRA, CREDITO, CONSUMO, SOLAR, RED).
   */
  pdfReport?: boolean;
  /** Modo «Gráfica»: líneas o barras, unidad del eje y y decimales. */
  chartKind?: 'lineas' | 'barras';
  yUnit?: string;
  decimals?: number;
  labelUnit?: string;
  /** Líneas: marca y rotula el máximo de cada mes de cada serie. */
  monthlyMax?: boolean;
  /** Líneas: promedios en la leyenda y banda de ahorro (línea base frente a «Con EMS»). */
  summary?: boolean;
  demoMode: boolean;
  /** Guarda la demostración en el servidor (servicio ems-demo) para que la vean «Tiempo real» y los demás. */
  syncDemo?: boolean;
  /** Obsoleto: el refresco lo decide la velocidad elegida en la barra de tiempo. */
  refreshSeconds?: number;
  /** Velocidad inicial de la simulación (veces el reloj real; 1 = hora real). */
  demoSpeed: number;
  /** Muestra la barra de tiempo (hora, día y velocidad de la simulación). */
  showTimeBar?: boolean;
  limitKw: number;
  defaultView: ViewMode;
  azimuth: Azimuth;
  exploded: boolean;
  /**
   * Planta que se muestra al abrir el panel: 'auto' = la de la alarma más grave (sin alarmas, PB);
   * 'all' = vista de conjunto del edificio; 'roof' = azotea; '0'…'4' = esa planta.
   */
  defaultFloor?: string;
  showSummary: boolean;
  showSidebar: boolean;
  /** Permite enviar comandos (overrides y parámetros) desde el panel. */
  allowControl: boolean;
  /** Endpoint HTTP de Node-RED que recibe los comandos en modo en vivo. */
  controlUrl: string;
  animations: boolean;
  /**
   * Fotovoltaica en la azotea: 'auto' = en vivo si el medidor trae p_fv_kw, en demostración encendida;
   * 'on' / 'off' la fuerzan (variante del edificio con o sin FV).
   */
  pvMode?: 'auto' | 'on' | 'off';
  /** Control que simula el modo demostración: EMS por reglas con limitador o la línea base del modelo E+. */
  demoController?: 'reglas_dr' | 'baseline';
}
