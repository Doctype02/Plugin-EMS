# Changelog

## 1.20.4

- Iluminación sin parpadeos: el balance entre luz natural y artificial ya no se recalcula en cada paso. El EMS
  decide el nivel cada **10 min**, sube enseguida si falta luz pero sólo atenúa si sobra al menos un **10 %**
  (histéresis) y pasa de un nivel a otro con un **fundido de 3 min**. Parámetros en `config/edificio.yaml`
  (`luces_recalculo_min`, `luces_banda_bajar`, `luces_fundido_min`); la misma regla en el gemelo Python y en Node-RED.
- Las luces de una zona se apagan sólo tras el retardo de vacancia del detector (15 min, `retardo_vacancia_min`,
  como ya hacía el EMS en Python y Node-RED): los baños dejan de encenderse y apagarse cada vez que entra alguien.
- El cuarto de servidores sigue con su mínimo del 25 % de luces.

## 1.20.3

- Reporte PDF: el «precio medio» salía por debajo de la tarifa (p. ej. 0,144 con tarifa de 0,157 USD/kWh) los días
  con corte de red. Dividía la compra a la red entre «Energía hoy» (carga menos paneles), que también cuenta lo que
  cubre la planta de respaldo durante el corte y no se paga. Ahora el PDF muestra la **tarifa aplicada** (ponderada
  por la energía comprada) y la **energía comprada a la red medida en el contador**; aparte, «Energía hoy» del
  dashboard y, si hubo corte, la energía que cubrieron la planta o la UPS.
- Dos consultas nuevas en la franja de Tiempo real (RED_KWH y TARIFA), con el estándar de 15 min.

## 1.20.2

- Reporte PDF de Tiempo real con diseño nuevo (A4 apaisado, 2 páginas):
  - Página 1: cabecera con el edificio y el día simulado, datos del reporte (día, hora de corte, fecha de
    generación, fuente), cinco indicadores clave (energía comprada, producción solar, costo neto, consumo ahora y
    estado de la red), balance económico (compra, crédito solar, costo neto, precio medio USD/kWh), energía del
    día, notas de cálculo y la gráfica «Consumo del día».
  - Página 2: Consumo por tipo y hora, Costo de operación por hora, CO₂ del día e Irradiación solar del día.
  - Pie en todas las páginas con el sistema, el edificio, la fecha de generación y «Página n de N».
- Las gráficas ya no son capturas de la pantalla: se vuelven a dibujar con los mismos datos del panel, en tema
  claro y al tamaño del hueco del PDF, así que se leen bien aunque Grafana esté en tema oscuro. Si la versión de
  Grafana no deja leer esos datos, se usa la captura como antes.
- Las gráficas que están fuera de pantalla se cargan antes de dibujarlas (la página vuelve a su sitio al terminar).

## 1.20.1

- Tiempo real: «Costo por hora», «Consumo por tipo», CO₂ e irradiación avanzan con la hora simulada: lo medido hasta
  ahora y el pronóstico después (tenue y discontinuo). El eje sigue siendo el día completo y la línea base no cambia.

## 1.20.0

- Tiempo real: botón «Descargar PDF» en la franja «Qué se está simulando». Descarga un reporte (A4 apaisado) del día
  que se está simulando en el Edificio 3D: día y hora hasta la que hay datos, resumen en cifras (energía hoy,
  producción de los paneles en kWh, compra a la red, crédito solar, costo neto, consumo y solar en este momento,
  estado de la red), los indicadores y las gráficas del Resumen (Consumo del día, Consumo por tipo y hora, Costo de
  operación por hora, CO₂ del día, Irradiación solar del día) tal como se ven en pantalla.
- Las cifras salen de consultas de la propia franja, copiadas de los indicadores del dashboard, para que coincidan
  con lo que se ve. La producción solar del día es nueva: promedio de cada intervalo de 15 min × 15/60 h.
- Opción nueva del panel en modo «Sincronización»: «Botón «Descargar PDF»» (apagada por defecto).

## 1.19.6

- Las fallas simuladas ya no quedan guardadas en el día por defecto. Antes, una falla (incendio, corte, falla de VRF…)
  seguía en la simulación al cambiar de fecha y volvía a aparecer al regresar a ese día. Ahora, al pasar a otro día
  (calendario, barra de tiempo o medianoche) se olvidan las que no se guardaron; una falla en curso que cruza la
  medianoche sigue hasta terminar.
- Pestaña Simular, «Fallas del día»: dice cuántas hay sin guardar y guardadas, con dos botones: «Guardar fallas del
  día» (quedan en esa fecha y vuelven a aparecer al regresar) y «Eliminar fallas del día» (con confirmación; el día se
  rehace como si no hubieran ocurrido). Las guardadas llevan la etiqueta «guardada».
- Crear una falla nueva ya no borra de la historia del día las fallas que ya terminaron ese día.
- La etiqueta de la cabecera dice «Simulado · sincronizado» en lugar de «Simulación guardada»: indica que el servidor
  comparte la simulación con los demás dashboards, no que las fallas queden guardadas.

## 1.19.5

- La capacidad de las unidades de aire se muestra en BTU/h en lugar de kW térmicos (54,18 kW → 184 900 BTU/h):
  rótulo «Climatización» de la zona, tooltip de la zona y de la unidad exterior, diseño de la zona, lista de
  unidades al simular fallas y tope de capacidad del controlador. La potencia eléctrica sigue en kW y los datos
  (MQTT, InfluxDB, configuración) siguen en kW.

## 1.19.4

- Sobreocupación: el aire sube su consumo para sostener la consigna. Antes, en la sobreocupación diaria de la demo
  (Z03, 2:00 a 3:30 PM) la temperatura subía hasta +3 °C de forma ficticia mientras el VRF seguía a carga parcial.
  Ahora la carga de las personas sube la modulación del compresor, la sala se queda en su consigna (unas décimas de
  desfase mientras la gente entra o sale) y la gente entra y sale en 15 min. La alarma de esa sala es ahora la de
  ocupación alta (ya no «Temperatura alta»).
- El limitador de demanda nunca recorta el aire de una zona por encima de su aforo.

## 1.19.3

- El calendario de la barra de tiempo se ve también con el panel en pantalla completa: antes se montaba fuera del
  elemento a pantalla completa y el navegador no lo pintaba. Ahora se monta dentro de él, y se cierra al entrar o
  salir de pantalla completa.

## 1.19.2

- El calendario de la barra de tiempo se abre siempre dentro de la ventana: en portátiles de 14" (1366×768 o
  1920×1080 al 150 %) se abría por debajo del borde de la pantalla y no se veía. Ahora abre debajo del botón si cabe,
  si no encima, y si no cabe por ningún lado se sube hasta verse entero (en ventanas muy bajas se desplaza por dentro).

## 1.19.1

- Fachada con parasoles verticales de aluminio, marquesina en el acceso de la planta baja, farolas (encendidas de
  noche) junto a la calle.
- Gráficas del panel lateral con aspecto más profesional (mismos datos): áreas con degradado (también la FV), escala
  con pasos redondos, rejilla fina, punto del valor actual y rótulo «ahora», zona del resto del día atenuada y rótulo
  del límite en píldora. «Fuentes de energía» con íconos por fuente, esquinas redondeadas, fondo tintado en las
  activas y pulsos que muestran el sentido del flujo (se detienen con «reducir movimiento»).

## 1.19.0

- Gemelo digital más realista (sin cambiar datos ni simulación):
  - Edificio: muro cortina de vidrio a toda altura con reflejo del cielo continuo entre plantas, montantes y
    travesaño, antepechos oscuros, cantos de losa claros, paneles de hormigón con juntas y sombreado vertical de cada
    paño. De noche, las plantas con luces encendidas brillan detrás del vidrio.
  - Entorno: terreno que se funde con el fondo, jardines, acera, calle con marcas, accesos, árboles y palmeras, y
    sombra proyectada del volumen.
  - Planta de respaldo: bastidor, puertas de servicio y rejilla del radiador en la cabina; tanque de diésel cilíndrico
    sobre cunas con mirilla de nivel (mismos colores por nivel de combustible); cerca de malla y sombras de los equipos.
  - Azotea: módulos FV inclinados 10° hacia el sur con soportes y sombra de cada fila.
  - Interior: ventanales de piso a techo, luz natural que entra por las ventanas, muros con sombreado, escritorios
    con panel divisorio, teclado, ratón y monitor con pie, y sillas con base de cinco rayos.

## 1.18.3

- «Consumo del edificio en el año» por día (kWh/día, en tramos de 3 días o menos por hora) y marcas diarias en el eje
  al ver una semana.

## 1.18.2

- Pestaña «Simular»: se quita el evento «Puerta o ventana abierta» (y su alarma `PUERTA_ABIERTA`) del panel, de la
  demo y del gemelo.

## 1.18.1

- «Consumo del edificio en el año» con los datos de cada hora, sin promediar; la leyenda da la energía de cada línea
  en el tramo visible (kWh) en vez del promedio.

## 1.18.0

- Modo «Gráfica», opción «Promedios en la leyenda y banda de ahorro»: la leyenda muestra el promedio de cada línea en
  el tramo visible (y el % del consumo real frente a la línea base) y se sombrea en verde el ahorro del EMS. La usa
  «Consumo del edificio en el año». El eje anual marca también enero.

## 1.17.1

- Eje de tiempo con el paso más fino que cabe: cada hora en el día completo y cada 30, 15, 10 o 5 min en tramos
  cortos, con líneas guía verticales.
- El tramo sólo se elige y se aplica en las gráficas de líneas; las de barras muestran siempre el periodo completo.

## 1.17.0

- Tiempo real: arrastrar sobre una gráfica elige un tramo de horas **del día que simula el Edificio 3D** (variables
  h0/h1), sin pasar por el calendario de Grafana, que confundía el día simulado con el de hoy; el selector de tiempo
  vuelve a estar oculto. En Resultados, arrastrar elige un tramo dentro de 2026.
- Eje de tiempo con una marca por hora en tramos de hasta 8 h.

## 1.16.1

- Modo «Gráfica»: arrastrar sobre la gráfica elige ese tramo de tiempo (p. ej. 08:00–12:00 en «Consumo del día»);
  todas las gráficas del dashboard pasan a ese tramo del día del Edificio 3D. «Ver todo» vuelve al rango anterior.

## 1.16.0

- Modo «Gráfica», barras: una serie «Demanda máx…» ya no es un grupo de barras más; se dibuja como línea de referencia
  discontinua (un escalón por grupo) con su máximo rotulado, aparece en el cuadro emergente y en la leyenda. La usa
  «Consumo del edificio en el año», que pasa a barras por mes.
- Selector de fecha propio en la barra de tiempo (sustituye al calendario nativo del navegador, que sólo dejaba
  pasar de mes en mes): un clic en el año abre la cuadrícula 2011–2027, otro en el mes abre los 12 meses y luego
  el día; también se puede escribir la fecha (dd/mm/aaaa) o volver a «Hoy». Con teclado: flechas por día y semana,
  RePág/AvPág por mes, Mayús+RePág/AvPág por año, Inicio/Fin de la semana, Intro para elegir y Esc para cerrar.
  Tema oscuro con acento naranja; se mantiene el rango 01/01/2011–31/12/2027 (días fuera del rango tachados y
  fechas escritas fuera del rango rechazadas con aviso).

## 1.15.1

- Planta y UPS en kVA, fechas simulables del 01/01/2011 al 31/12/2027 y la demostración como fuente de los datos
  en vivo con las mismas reglas que el gemelo (ver la entrada 1.15.0).

## 1.15.0

- Simulación escalonada y realista en el modo demostración: la planta tarda 1 min en tomar la carga (el UPS cubre
  ese minuto) y el ascensor entra en el último bloque; al volver la red la planta sigue 5 min mientras la
  transferencia verifica la red (NFPA 110), luego retransfiere y los tomacorrientes vuelven planta por planta;
  la fotovoltaica espera 5 min tras la retransferencia (NEC 705 / IEEE 1547).
- La ola de calor, la sobreocupación y los picos de carga suben y bajan en rampa; con alarma de incendio los
  ascensores salen de servicio; el cuarto de servidores nunca baja del 25 % de iluminación.
- La planta de respaldo se muestra en kVA, como se especifican los grupos electrógenos: «Planta 150 kVA · en espera» y,
  en marcha, la potencia aparente con la activa entre paréntesis.
- La barra de tiempo sólo permite simular fechas del 01/01/2011 al 31/12/2027 (selector con mínimo y máximo, fecha
  escrita a mano fuera del rango ignorada y reloj que se detiene en el borde); Node-RED y el gemelo rechazan
  también fechas fuera de ese rango.
- La demostración sigue siendo la fuente de los datos en vivo (servicio `ems-demo`) y ahora reproduce las mismas
  reglas que el gemelo: la gente forzada entra y sale en ~15 min, el incendio crece en ~2 min, la planta se enfría
  5 min tras la retransferencia y el diésel gastado se repone a medianoche.
  `ems-demo` escribe también la fase de la transferencia, el estado de la planta, la potencia aparente del
  alternador y el UPS en kVA, como el gemelo.

## 1.14.0

- Pestañas del panel 3D rediseñadas: control segmentado con icono y nombre, sin cortar «Simular» en 330–380 px;
  la pestaña activa resalta con fondo, icono naranja y subrayado; insignias con color por gravedad (rojo si hay
  alarmas críticas, ámbar si hay avisos o simulaciones en curso); barra fija arriba al desplazar el contenido;
  el contenido vuelve arriba al cambiar de pestaña; teclado completo (flechas, Inicio, Fin) y anillo de foco
  visible; objetivos táctiles de 44 px; en el panel flotante el botón de cerrar va en la misma barra.

## 1.13.0

- Arranque escalonado de los lunes: tras el fin de semana con el aire apagado, una planta por hora desde las 3:00
  (los demás días, una cada 15 min desde las 7:00). Evita el pico de las 9:00 que dejaba la demanda máxima con EMS
  por encima de la línea base.

## 1.12.3

- «Año 2026» más legible: consumo en medias semanales, demanda máxima por mes en barras con el kW dentro, todos
  los meses en el eje de las barras, la línea base siempre a la izquierda y tendencia de 30 días en la irradiación.
- Opción «Rotular el máximo de cada mes» en las gráficas de líneas.

## 1.12.0

- Gráficas más claras: eje y con valores redondos y la unidad encima; marca «ahora» con el pronóstico sombreado
  en las gráficas del día; cuadro emergente con todos los valores al pasar el cursor; la línea base rayada en las
  barras; relleno suave del consumo real, los paneles y la irradiación; leyenda más grande que oculta o muestra
  cada serie al hacer clic.

## 1.11.2

- Gráficas: marcas del eje de tiempo cada 3 h (día) o cada mes (año), sin etiquetas repetidas.

## 1.11.1

- La franja «Qué se está simulando» de Tiempo real, Zonas y Alarmas tiene los días de la semana y la hora del día:
  se puede elegir desde ahí y se aplica a la vez en el 3D y en todos los dashboards.
- Aviso «Hay una versión nueva del panel EMS: recarga la página» cuando el servidor tiene otra versión que la que
  cargó la pestaña (Grafana no recarga el código del panel al navegar entre dashboards).

## 1.11.0

- **Modo «Gráfica»** del panel: líneas o barras con el texto dentro de la barra (p. ej. los kWh de cada mes) y
  barras agrupadas y apiladas (línea base frente a EMS, por tipo de consumo). Lo usan las gráficas nuevas de
  «Resultados» (año 2026 por meses) y de «Tiempo real» (día simulado en el 3D): consumo, costo, demanda máxima,
  irradiación, CO₂ y consumo por tipo.
- Resumen: las tres líneas sin la columna de kW; el medidor general sin tensión L-L, corriente ni energía FV.

## 1.10.0

- **Tiempo real, Zonas y Alarmas siempre sincronizados con el Edificio 3D**: modo «Sincronización» del panel (la
  franja «Qué se está simulando»). El 3D avisa al instante a las demás pestañas del navegador (BroadcastChannel) y
  la franja consulta además el estado guardado cada 3 s; al cambiar el día o la hora fija las variables del
  dashboard y todas las gráficas vuelven a consultar enseguida, aunque la pestaña esté en segundo plano.
- **Los enchufes no se regulan**: sin corte por vacancia, sin recorte por demanda y sin control manual; siguen su
  horario de uso con y sin EMS. Sólo se cortan en contingencia (tablero de emergencia con la planta).

## 1.9.1

- La insignia dice «Conectando…» mientras el panel carga la simulación guardada (antes decía «Simulado»).
- El proxy HTTPS sirve el código del panel con `Cache-Control: no-cache`: el navegador ya no se queda con una
  versión anterior del panel tras una actualización.

## 1.9.0

- **La demostración es la fuente de los datos en vivo.** El panel calcula la demostración en el navegador
  (respuesta inmediata, como siempre) y guarda su estado —reloj, velocidad, día, eventos, controles manuales,
  personas, ajustes de unidades y sensores— en el servicio `ems-demo` del servidor, que corre el mismo simulador
  y escribe los mismos datos en InfluxDB. «Tiempo real» y los demás dashboards muestran exactamente lo que se ve en
  el 3D, y lo elegido sigue al recargar, desde otro navegador o tras reiniciar el servidor.
- Insignia «Simulación guardada» (o «Simulado · sin guardar» si el servidor no responde). Opción
  «Guardar la demostración en el servidor».

## 1.8.0

- **La barra de la demostración es la estándar también en vivo**: reproducir/pausar, velocidad (Real, 1 min/s,
  10 min/s, 1 h/s), días de la semana, calendario, hora del día y «Ahora». En vivo cada cambio mueve el reloj del
  gemelo digital del servidor, que responde al instante: el 3D, «Tiempo real» y los demás dashboards muestran los
  mismos datos, y lo elegido queda guardado. Mientras el gemelo aplica el cambio la barra dice «Aplicando…».
- El reloj, el sol y la curva del día del 3D siguen la hora simulada; las curvas se dibujan en horas simuladas.
- Sustituye al selector «Día simulado» de la 1.7.8.

## 1.7.8

- **Día simulado** (sustituido en la 1.8.0 por la barra completa): en vivo, la barra de tiempo tenía un selector «Día simulado». El gemelo sigue en vivo (los
  datos se fechan con la hora real y se ven en todos los dashboards) pero usa el clima, el día de la semana, los
  horarios, las reglas y la tarifa de la fecha elegida. El botón de historial vuelve a hoy. La elección queda
  guardada en el gemelo y aparece en «Tiempo real → Simulación elegida en el Edificio 3D».

## 1.7.7

- **Lo simulado desde el panel queda guardado en el gemelo**: en vivo, los eventos y las personas fijadas se
  recuperan de los datos (medida `simulacion`), así que siguen visibles al recargar la página, desde otro navegador
  y tras reiniciar el servidor. Lo recién enviado se conserva hasta que el gemelo lo confirma en su siguiente paso.
  El dashboard «Tiempo real» muestra las mismas selecciones en la tabla «Simulación elegida en el Edificio 3D».

## 1.7.6

- El **modelo 3D muestra el consumo total del edificio** (edificio, título, curva del día, «Consumo hoy»); los
  paneles se restan sólo para lo que se paga: «Pagado hoy (− FV)», costo, CO₂ y la línea «Pagado» de la curva.
- **El medidor general mide la importación de la red** (acometida): potencia activa, reactiva, aparente, factor de
  potencia, corriente y las tres líneas son de lo que entra de la red (carga − paneles). Sin red (corte) marca 0
  aunque la planta alimente el edificio. La carga de los equipos y la FV aparecen debajo como balance
  (carga − FV = red).
- **Energía pagada del día** suma sólo lo importado en cada instante (lo exportado al mediodía no la descuenta);
  en vivo la energía del día sale de la tendencia de 24 h, porque los acumulados del gemelo cuentan desde su arranque.

## 1.7.5

- **Consumo pagado**: el edificio 3D, el título «Edificio», la curva del día, la energía de hoy y el medidor muestran
  la carga menos lo que dan los paneles (lo que se paga a la red), no la carga bruta. La carga de los equipos
  sigue en el diagrama de flujo («Carga») y en el detalle del medidor.
- El dashboard «Edificio 3D (en vivo)» sale del modo demostración: el edificio muestra los datos en tiempo real
  del gemelo (InfluxDB).

## 1.7.4

- **Las 3 líneas (L1, L2, L3) en el panel**: tarjeta «Las 3 líneas» en la pestaña Resumen, con
  la corriente, la tensión y la potencia de cada línea, el desbalance y la gráfica de corriente por línea del día
  (en escalones). El «Medidor general» también las detalla. En vivo salen del medidor (`i_l1_a`…`i_l3_a`,
  `v_l*_v`, `p_l*_kw`, `desbalance_pct`); en demostración se calculan con el mismo reparto que el gemelo.
- Las gráficas del panel muestran el valor de cada serie al pasar el cursor.
- Corrección: en vivo el panel descartaba el modo de energía, la planta y el UPS del medidor (sólo se veían en
  demostración).

## 1.7.3

- Modo demostración con el **encendido escalonado por planta** del EMS (PB 7:00, P1 7:15, P2 7:30, P3 7:45, P4 8:00,
  sin pasillos ni baños), tomado de `config/edificio.yaml → ems.arranque_por_planta`.

## 1.7.2

Nada cambia de golpe en un corte simulado (modo demostración), igual que en el gemelo:

- Durante los 15 s de arranque de la planta sólo el UPS sostiene los servidores; después la planta toma primero
  luces y ascensor.
- **Toma de carga escalonada**: tras la transferencia (y también al volver la red) los terminales esperan su
  protección de rearranque y vuelven por turnos, 2 cada 5 min; cada zona se calienta mientras espera y recupera
  su consigna poco a poco.
- Un corte fuera de horario ya no hace saltar la temperatura de las zonas que estaban apagadas.

## 1.7.1

- La «Demanda del día» se dibuja en escalones (cada escalón es un equipo que entra o sale), como las gráficas de
  potencia de los dashboards.

## 1.7.0

Planta de respaldo: el corte de red ya no deja el edificio a oscuras.

- **La planta se ve**: en la vista de conjunto, el patio técnico junto al edificio muestra el grupo electrógeno
  (con humo en el escape cuando está en marcha), el tanque de diésel con su nivel y el tablero de transferencia.
  La tarjeta «Fuentes de energía» del resumen dibuja el flujo de red, planta y paneles hacia el edificio y el
  UPS de los servidores.
- **En vivo**: lee del medidor el modo de energía, la potencia y carga de la planta, el diésel, la autonomía y
  la solar recortada; el aviso de corte distingue «en planta de respaldo» de «sólo UPS».
- **Modo demostración**: en un corte la planta alimenta los VRF, el ascensor, la iluminación y los servidores;
  los paneles se reconectan a los 5 min y se recortan para respetar la carga mínima de la planta; reglas de
  emergencia (luces al 70 %, consigna 25 °C, pasillos sin aire). Evento nuevo «Falla de la planta de respaldo».

## 1.6.3

- **Órdenes seguras con HTTPS**: cuando Grafana se sirve por HTTPS, las órdenes de control van al mismo origen
  (`/ems/control`), donde el proxy inverso sólo las deja pasar con una sesión de Grafana válida. Con HTTP (red
  local) se sigue usando la URL configurada.

## 1.6.2

Modo demostración más realista, alineado con el gemelo digital y las reglas nuevas del EMS.

- **Aire apagado fuera de horario**: noches, sábados y domingos la temperatura de cada zona sigue al clima
  exterior (modelo RC integrado hora a hora con el clima desde el último fin de jornada, con el sol y el standby):
  sube de día y baja de noche con retraso. Antes quedaba fija en 25,5 °C. Si pasa de 32 °C arranca la
  protección por calor.
- **Pre-enfriamiento escalonado con rampa**: 2 terminales arrancan cada 5 min (las plantas altas primero) y la
  consigna baja 3 °C/h desde la temperatura de la zona; la potencia de la mañana sube en rampa, sin escalón.
- **Llegada gradual**: los horarios pasan en rampas de 60 min (`scheduleTransitionMin`) y cada zona llega
  ±25 min según el día; luces y enchufes se encienden a medida que llega la gente.
- **Radiación al cielo** sólo en los opacos (muros × 0,5, techo × 1), como el gemelo 2R2C; la capacitancia
  total incluye la masa del edificio (0,095 kWh/K·m²).

## 1.6.1

Animaciones fluidas (~60 fps) y pruebas e2e al día con Grafana 13.2.

- **Movimiento a la tasa de la pantalla**: las personas que caminan, los ventiladores de las condensadoras, el
  aire de los casetes VRF, el flujo de la montante, los LEDs, el humo y la llama de un incendio y el brillo de
  la FV ya no usan SMIL (`<animate>`), que en Chrome recalculaba los estilos de todo el SVG en cada frame
  (~100 ms por frame). Cada elemento describe su animación en `data-mo` y `components/motion.ts` la ejecuta con
  Web Animations (o con un bucle `requestAnimationFrame` compartido si no hay soporte), sin re-renderizar React.
  La fase continúa entre refrescos de la simulación (sin saltos) y la velocidad cambia suavemente cuando cambia
  la carga. Las animaciones se pausan con el botón, con `prefers-reduced-motion`, fuera de pantalla
  (IntersectionObserver) y con la pestaña oculta.
- **Reloj continuo**: con la simulación acelerada la hora y el cursor de la barra de tiempo siguen al reloj
  visual al minuto entre instantáneas (el cursor avanza de minuto en minuto, antes de 5 en 5).
- **Simulación más liviana**: la energía del día reutiliza los tramos de 15 min ya calculados y la tendencia de
  2 h avanza de punto en punto (200 s) reutilizando 36 de sus 37 instantáneas: `simulate()` pasa de ~90 ms a
  ~5 ms y la tendencia de ~115 ms a ~7 ms. La curva del día de la demostración ya no se recalcula con cada
  tendencia. La instantánea se refresca cada ~5 min simulados (1 s a 1 min/s, 500 ms a 10 min/s, 250 ms a 1 h/s)
  en una transición de React y se detiene con la pestaña oculta.
- **Medido** (Grafana 13.2.4, Playwright, 5 s por caso, fps con `requestAnimationFrame`): con Chromium con GPU
  planta 1 min/s 12 → 60 fps, planta 10 min/s 4.6 → 60, edificio 1 min/s 14 → 56, edificio 10 min/s 5.6 → 58;
  en headless (raster por software) 11 → 59, 5.0 → 58.5, 13 → 59 y 5.3 → 58.6. Scripting de 26–91 ms a
  0.4–1.7 ms por frame y estilos/layout de 43–116 ms a ~1–1.6 ms; el hilo principal deja de estar saturado
  (~100 % → 36–46 % en headless).
- **Pruebas e2e** (`tests/panel.spec.ts`) pasan contra Grafana 13.2.4: viewport de 1920×1440 (con 1280×720 el
  editor deja el panel en ~600×300 px y el panel oculta el selector de plantas y la leyenda completa), raíz del
  panel por `data-testid="ems-panel"`, espera de la primera carga del plugin, pestaña «Control» con coincidencia
  exacta (chocaba con «Controladores»), clic en la ficha de la zona (queda encima de la planta) y la montante se
  comprueba por su rótulo (es una línea vertical de ancho 0). `@grafana/plugin-e2e` 3.15.4.

## 1.6.0

Escena 3D y sistema visual con acabado de producto (gemelo digital / BMS).

- **Luz y materiales**: una sola luz direccional para toda la escena (cara superior plena, frontal en media luz,
  lateral en sombra) y paleta neutra y desaturada en los dos temas (`building/materials.ts`). Losas con canto
  y filo claro, muros con grosor y remate, ventanas con vidrio que refleja el cielo (cálido de noche con las
  luces encendidas), carpintería y muro cortina translúcido sobre el antepecho de las fachadas delanteras.
  Sombra ambiental al pie de los muros y sombras de contacto bajo muebles, equipos y unidades de la azotea.
- **Pisos con su acabado** por tipo de zona (alfombra modular, madera, piedra, porcelanato y piso técnico),
  dibujados en el plano con patrones compartidos.
- **Estado y capas sin tapar los materiales**: en _Estado_ una zona normal queda limpia; alerta y crítico
  llevan tinte translúcido, contorno grueso y rayado diagonal (no sólo color); sin datos, rayado gris. Las
  capas de datos (temperatura, ocupación, potencia, iluminación, HVAC) son un tinte translúcido con contorno.
  En la vista de volumen cada zona lleva una franja con el color de la capa al pie de la fachada.
- **Mobiliario y equipos a escala** con un mismo lenguaje: puestos con escritorio, pedestal, monitor (encendido
  si hay gente) y silla orientada; mesa de juntas con sillas alrededor; recepción con mostrador y sofás;
  racks con puerta, unidades y LEDs; baños con mamparas, inodoros y lavamanos; plantas; núcleo del ascensor
  con puertas hacia el pasillo; casetes VRF de 4 vías con LED de estado y flujo de aire; personas sentadas o
  de pie con proporciones reales.
- **Azotea**: membrana con juntas y sombra en el parapeto, módulos FV con celdas y brillo según la
  generación, condensadoras VRF con serpentín de lamas, bancada metálica, ventiladores con rejilla y tuberías.
- **Fichas de zona** compactas (marca de estado + código + nombre + valor de la capa, «M» si está en manual)
  con **anti-solape 2D** (`placeLabels`: prueba desplazamientos alrededor del ancla, prioriza la zona
  seleccionada y las alarmas, respeta los márgenes de la escena y esquiva los marcadores de eventos) y línea
  guía al ancla; se pueden pulsar y pasar el mouse como la zona. El detalle queda en la ventana emergente.
  En escalas diminutas se omiten las fichas.
- **Accesibilidad**: la marca de estado tiene forma propia (círculo normal, triángulo alerta, rombo crítico,
  anillo sin datos) en las fichas y en la leyenda.
- **Sistema visual común**: pestañas del panel lateral compactas (ya no se corta «Controladores»), periodo
  del día fuera de la regla de la barra de tiempo (ya no se encima con «24»), insignia de alarmas del botón
  _Edificio_ que no empuja la ocupación, radios del tema en el selector de plantas, rótulos de la vista de
  conjunto y de la azotea con el mismo estilo de ficha.
- **Paneles pequeños**: cabecera en una sola fila con la capa en un desplegable, barra de herramientas
  reducida, título corto de la planta y la escena aprovecha más alto.

## 1.5.0

Simulación y modificación de los **controladores** del edificio, en vivo (gemelo vía Node-RED) y en el modo
simulado local.

- **Pestaña «Controladores»**: las 11 unidades (6 VRF + 5 PTAC) con su estado real — potencia, carga %, COP
  real, modo, zonas servidas (con su temperatura) — y un editor por unidad: encender/apagar, modo (_Auto_
  obedece al EMS, _Frío local_ con termostato propio que ignora el deslastre, _Ventilación_ sin compresor),
  **capacidad máxima** 0–100 %, **setpoint propio** de sus zonas (18–30 °C) y **factor de COP** 0.5–1.2
  (degradación). Duración 15 min / 1 h / 4 h o _sin límite_ (hasta liberar), _Automático_ por unidad,
  _Liberar todo_ y botón _Falla_ que reutiliza el evento `falla_vrf`. Se confirma en línea al apagar una
  unidad y siempre en **VRF-SRV** (zona crítica Z06), que se envía con `confirmar: true`.
- **Datos del sensor** en el detalle de cada zona (también en Z06, con confirmación): tabla _lee el
  controlador_ frente a _real_ (temperatura, HR, presencia) y forzado de la lectura: desfase (−10…10 °C) o
  valor fijo (5–50 °C), HR fija, presencia ocupada/vacía y sensor congelado. El EMS y el termostato reaccionan
  al dato forzado; la física sigue con el valor real.
- **Simulador local**: las unidades ajustadas cambian la física (libre flotación sin frío, tope de capacidad,
  COP), quedan fuera del limitador de demanda en control local y se informan en `snapshot.units`; los
  sensores forzados mueven la regulación (con +x °C la zona real queda x °C bajo el setpoint), disparan
  `TEMP_ALTA`, `SENSOR_CONGELADO` (a los 30 min → modo seguro) y `AJUSTE_CRITICO`.
- **En vivo**: lee la measurement `unidad` y los campos de zona `temp_real_c`, `hr_pct`, `hr_real_pct`,
  `ocupado_real`, `sensor_*` (docs/CONTRATO.md). El dashboard de ejemplo agrega la consulta E (`unidad`).
- **Selector de plantas con ocupación**: cada planta muestra personas / aforo con una barrita de % en el borde
  inferior; el botón _Edificio_ muestra el total y su tooltip el porcentaje.
- Azotea: estado _Apagada (manual)_ y, en la ventana de la unidad, COP real y ajuste manual vigente.
- `modelData.ts` incluye `critical` por unidad y `CONTROLLER_LIMITS` (rangos de `ems/controladores.py`).

## 1.4.0

Interfaz más clara en el panel 3D y en los controles de operación.

- **Límite de demanda / potencia máxima del edificio: 170 kW** (regenerado desde `config/edificio.yaml`;
  rango de Node-RED 42–561 kW). Es el valor por defecto de la opción _Límite de demanda_ y del dashboard de
  ejemplo.
- **Medidor de demanda** en el Resumen: potencia (o importación neta con FV) frente al límite con barra,
  franja de alerta desde el 85 %, marca del límite y de la demanda de 15 min, margen restante y fichas de
  respuesta a la demanda (en espera / activa · etapa), FV, red y consumo. Indicadores del encabezado con
  barra de potencia/límite, ficha de FV y estado DR.
- **Controles de operación**: deslizador + campo numérico + botones ± con el rango visible (límite 42–561 kW,
  setpoint con ocupación 20–28 °C, antes 22–26), aviso de valor fuera de rango y «actual → nuevo»;
  confirmación en línea antes de aplicar parámetros, acciones rápidas, ocupación del edificio, _Todo a
  automático_ y apagar el HVAC de una zona; aviso de envío (_Enviando…_ / aplicado / error con el motivo)
  y controles deshabilitados mientras se envía. Los parámetros se validan antes de enviarlos
  (`validateParams`). Control de zona agrupado en _Climatización_, _Iluminación y enchufes_ y _Personas_.
- **Zonas**: paso del mouse con contorno discontinuo y tinte del color primario, selección con relleno; el
  rótulo de la zona se resalta. Detalle de zona con cabecera de estado y fichas (temperatura frente al
  setpoint, potencia, ocupantes, HVAC) con tendencia.
- **Paneles pequeños**: encabezado y barra de tiempo compactos (sin velocidad ni días) en paneles bajos o
  angostos; el título de la planta ya no queda bajo la leyenda. Gráfico de demanda sin rótulos encimados.

## 1.3.1

- Visualización más legible: vista por defecto de **una planta grande** (la de la alarma más grave, si no la
  PB; nueva opción _Planta inicial_) con un **selector de plantas en corte** (Edificio, Azotea, P4…PB: peor
  estado, °C media, kW y alarmas); **azotea** a tamaño completo con kW de cada VRF y generación de cada campo
  FV; **vista de conjunto** como volumen apilado con las plantas separadas en franjas coloreadas y una
  tarjeta por planta (reemplaza las 5 plantas diminutas en diagonal). Encuadre calculado con el tamaño real
  del área (nada recortado), rótulos de zona más grandes con nombre corto y sin encimarse, más contraste en
  losas, muros y estado de las zonas (oscuro y claro), mobiliario atenuado a escala pequeña, leyenda y
  brújula compactas que no tapan la planta.

## 1.3.0

Edificio nuevo de **5 plantas** (PB, P1–P4, 20 × 20 m, 2000 m²) y **26 zonas** (Z01–Z26) del modelo
OpenStudio/EnergyPlus; Z06 (cuarto de servidores) es la única zona crítica.

- Datos del edificio generados desde `config/edificio.yaml` con `tools/generar_modelo_panel.py`
  (`src/building/modelData.ts`): zonas con varias partes (sala de conferencias en L), núcleo del elevador en
  cada planta, nuevos tipos `bano` y `oficina_abierta` con su interior, envolvente nueva, horarios de E+,
  cargas fijas, tarifa y reglas del EMS. `thermal()` replica `ems/config.py::zonas` (losas entre plantas
  `ua_arriba`/`ua_abajo`, `factor_cop`) y una prueba lo compara con Python.
- Climatización: 6 unidades VRF en una franja de la azotea y 5 PTAC de pared en los baños (dibujados en la
  fachada y en el interior); el evento `falla_vrf` acepta cualquier sistema (VRF o PTAC).
- Fotovoltaica: campos FV en la azotea (opción _Fotovoltaica en la azotea_: automático/con/sin FV; en vivo
  se detecta por `p_fv_kw`), generación y red neta en el medidor y el resumen, curva FV del día, demanda y
  limitador sobre la importación neta.
- Simulador: ocupación 8–18 h, pre-enfriamiento de 60 min, ascensor y extractores, 480 V, opción
  _Control simulado_ con la línea base de E+ (22 °C 24 h, baños 24 °C).
- Límite de demanda por defecto 75 kW (rango 19–248 kW como Node-RED); `EN_UPS` en la zona `EDIF`.
- Vista explotada legible con 5 plantas (rótulos escalados y sin encimarse), plano de zonas en 3 columnas,
  selector de unidades en la pestaña Simular.

## 1.1.0

Edificio del modelo OpenStudio/EnergyPlus del proyecto: 2 plantas, 10 zonas, 3 unidades VRF en la azotea,
interiores por tipo de zona, horarios de E+ en el modo demostración, interiores animados y control del edificio.

## 1.0.0

Versión inicial: edificio de 3 niveles y 10 zonas en 3D, seis vistas, alarmas, medidor y modo demostración.
