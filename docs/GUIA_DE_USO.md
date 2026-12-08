# Guía de uso del simulador del EMS

**Edificio de oficinas de 5 plantas · Ciudad de Panamá**

Esta guía explica, paso a paso, cómo **usar** el simulador: abrirlo, moverse por el gemelo digital 3D, elegir el día
y la hora, controlar el edificio, provocar fallas y accidentes, y leer los dashboards de Grafana. No explica cómo
está construido por dentro; para eso está el documento *Funcionamiento de la simulación del EMS*
(`funcionamiento-simulacion-ems.pdf`).

En los comandos, `<usuario>` y `<servidor>` son marcadores: sustitúyelos por los tuyos.

---

## 1. Qué es y qué se ve

El simulador reproduce un edificio de oficinas de **5 plantas** (PB y P1 a P4) más la **azotea**, dividido en
**26 zonas** (Z01 a Z26). Cada planta tiene oficinas, una oficina abierta, pasillo y baños; la planta baja tiene
además recepción, cubículos, sala de conferencias y el **cuarto de servidores (Z06)**, que es **carga crítica**.
En la azotea están las unidades exteriores **VRF** y los **paneles fotovoltaicos (FV)**. Junto al edificio está la
**planta eléctrica de respaldo** (150 kVA) con su tanque de diésel, y los servidores tienen **UPS**.

Todo se maneja desde Grafana, en la carpeta **EMS Edificio**, que tiene **4 dashboards**:

| Dashboard | Para qué sirve |
|---|---|
| **Edificio 3D** | El gemelo digital: aquí se elige el día y la hora, se controla el edificio y se simulan fallas. |
| **Tiempo real** | Gráficas del día que se está simulando en el Edificio 3D: consumo, costo, temperatura, equipos, alarmas. |
| **Reglas** | Catálogo de las 19 reglas del EMS con sus parámetros actuales. |
| **Resultados** | Comparación de todo el año 2026: edificio sin EMS (línea base) frente a edificio con EMS. |

La regla de oro: **lo que eliges en el Edificio 3D (día, hora, velocidad, fallas, controles) es lo que muestran
Tiempo real y los demás dashboards**. El Edificio 3D manda; los demás lo siguen.

---

## 2. Entrar al simulador

1. Abre en el navegador la dirección de Grafana del servidor (por ejemplo `https://<servidor>/`) e inicia sesión.
2. Ve a **Dashboards → EMS Edificio → EMS · Edificio 3D (en vivo)**.
3. Para **controlar** el edificio o lanzar simulaciones necesitas rol **Editor** o **Admin** en Grafana. Con rol
   *Viewer* puedes mirar todo, pero los botones de control aparecen desactivados con el aviso «Se requiere rol
   Editor o Admin para controlar el edificio».

Arriba del gemelo, junto al nombre del edificio, una etiqueta indica dónde corre la simulación:

- **Simulación guardada**: el estado se guarda en el servidor y Tiempo real muestra lo mismo que ves. Es lo normal.
- **Simulado · sin guardar**: no se pudo guardar en el servidor; los cambios sólo se ven en tu navegador y los
  dashboards no los recibirán. Revisa el servicio `ems-demo` (sección 10).

### Comprobar que el servidor está listo (administrador)

Desde PowerShell, por ssh:

```bash
ssh <usuario>@<servidor>
systemctl status grafana influxdb mosquitto node-red-ems ems-demo --no-pager
systemctl is-active ems-simulador      # debe responder «inactive»
```

`ems-demo` es la fuente de los datos en vivo; `ems-simulador` (el gemelo en Python) debe quedar **apagado**. Nunca
deben correr los dos a la vez.

---

## 3. El Edificio 3D de un vistazo

![Vista general del Edificio 3D](img/guia/edificio.jpg)

La pantalla tiene cinco partes:

1. **Encabezado** (arriba): nombre del edificio, indicadores grandes (potencia tomada de la red frente al límite de
   170 kW, fotovoltaica, respuesta a la demanda, personas, alarmas) y, a la derecha, el **selector de capa**:
   *Estado · Temperatura · Ocupación · Potencia · Iluminación · HVAC*.
2. **Barra de tiempo**: reloj simulado, velocidad, fecha, día de la semana, hora del día y botón *Ahora*
   (sección 4).
3. **Columna de plantas** (izquierda): *Edificio* (vista de conjunto), *Azotea*, *P4* … *PB*. Cada tarjeta muestra la
   temperatura media, las personas y los kW de esa planta, con una franja de color según su estado.
4. **Escena 3D** (centro), con su barra de herramientas y la leyenda abajo.
5. **Panel lateral** (derecha), con 5 pestañas: **Resumen · Alarmas · Control · Controladores · Simular**.

Si pulsas el botón **?** de la barra de herramientas aparece una ayuda rápida dentro del propio panel.

---

## 4. Elegir el día, la hora y la velocidad

La barra de tiempo controla el reloj de la simulación (siempre en hora de Panamá).

| Control | Qué hace |
|---|---|
| ▶ / ⏸ | Reanuda o pausa el tiempo simulado. |
| **Real · 1 min/s · 10 min/s · 1 h/s** | Velocidad. *Real* avanza como el reloj; *1 h/s* recorre un día en 24 segundos. |
| **Fecha** (calendario) | Cualquier día entre el **01/01/2011** y el **31/12/2027**. La simulación usa el clima, el día de la semana, los horarios y la tarifa de esa fecha. Se puede elegir mes y año desde las listas, escribir la fecha y pulsar *Ir*, o volver con *Hoy*. |
| **Lu Ma Mi Ju Vi Sá Do** | Salta al día de la semana indicado dentro de la misma semana. |
| **Barra de horas** (0–24) | Arrastra para ir a cualquier hora del día. Los colores marcan noche, pre‑apertura, jornada y punta tarifaria. |
| **Periodo** (texto a la derecha) | Indica el momento del día: *Noche · edificio cerrado*, *Pre‑apertura*, *Jornada (mañana)*, *Almuerzo*, *Jornada (tarde) · punta tarifaria*, *Cierre*, *Sábado (media jornada)* o *Fin de semana*. |
| **Ahora** | Vuelve a la fecha y hora reales de Panamá. |

![Selector de fecha de la barra de tiempo](img/guia/fecha.jpg)

**Consejo para una demostración:** elige un día laborable, pon la hora en las 7:00 y la velocidad en *10 min/s*. Verás
el arranque escalonado del aire acondicionado (planta por planta), la llegada de las personas y la subida del
consumo hasta el mediodía. Los lunes el arranque empieza más temprano (desde las 3:00, una planta por hora) porque el
edificio viene caliente del fin de semana.

Los cambios no son instantáneos: el consumo, el enfriamiento, las fallas y su recuperación avanzan de forma gradual,
como en un edificio real. A velocidades bajas conviene esperar unos minutos simulados para ver el efecto.

---

## 5. Moverse por el edificio

### Plantas y vistas

- Pulsa **Edificio** en la columna izquierda para ver el conjunto, o una planta (**PB**, **P1**…**P4**) para verla
  por dentro. **Azotea** muestra las unidades VRF y los paneles solares.
- También puedes hacer clic directamente sobre una planta en la escena.

![Planta 4 vista por dentro](img/guia/planta.jpg)

### Barra de herramientas de la escena

| Botón | Qué hace |
|---|---|
| ⤢ | Pantalla completa (sal con *Esc*). |
| ↺ / ↻ | Gira el edificio 90° a la izquierda o a la derecha. |
| Capas | En *Edificio*: separa las plantas o las une. En una planta: alterna entre vista interior y exterior. |
| ⏸ / ▶ | Pausa o reanuda las animaciones (no el tiempo simulado). |
| ? | Ayuda rápida. |

### Capas de color (selector de la derecha del encabezado)

| Capa | Qué colorea |
|---|---|
| **Estado** | Normal (verde), Alerta (naranja), Crítico (rojo), Sin datos (gris). |
| **Temperatura** | Temperatura de cada zona (azul frío → rojo caliente). |
| **Ocupación** | Personas en cada zona respecto a su aforo. |
| **Potencia** | kW que consume cada zona. |
| **Iluminación** | Nivel de las luces. |
| **HVAC** | Estado del aire: *Enfriando*, *En espera (termostato)*, *Bloqueado por DR*, *Apagado*. |

La leyenda de abajo explica los colores de la capa activa y cuenta cuántas zonas hay en cada estado.

### Detalle de una zona

- **Pasa el ratón** sobre una zona o sobre una unidad VRF para ver una ficha rápida.
- **Haz clic** en una zona para abrir su detalle en el panel lateral: temperatura, potencia (con la parte de
  HVAC), ocupantes, estado del aire, iluminación (%, kW y lux), enchufes y sus alarmas. Debajo están sus controles
  manuales (sección 7). Vuelve a hacer clic o pulsa ✕ para cerrarlo.

---

## 6. Leer el panel lateral: Resumen y Alarmas

### Resumen

- **Estado general** (*Operación normal* o el aviso que corresponda), importación de la red, % del límite y la
  **demanda de 15 min** frente al límite (170 kW por defecto).
- **Fuentes de energía**: un diagrama con la red, la planta de respaldo, los paneles, el transferidor, el edificio y
  el UPS de servidores. Muestra en cada momento de dónde viene la energía.
- **Consumo del día**: curva de consumo hasta *ahora*, la previsión del resto del día (línea discontinua), la
  fotovoltaica y lo **pagado** (consumo − FV), con la línea del límite.
- **Las 3 líneas**: corriente y tensión por fase y el desbalance.
- Indicadores del día: *Consumo hoy*, *Pagado hoy (− FV)*, *Costo hoy*, *CO₂ hoy*, *Pico de hoy*; generación FV,
  red neta o exportación, *FV hoy* y qué % cubre; desglose de la carga (HVAC, iluminación, equipos) y el
  **medidor general** (potencias activa, reactiva y aparente, factor de potencia, precio vigente).

> El **consumo** que se paga es lo comprado a la red (carga − paneles). El 3D muestra la **carga total** del
> edificio; los paneles de cifras en dinero muestran lo pagado.

### Alarmas

Histórico de incidencias del día (al estilo de los «problemas» de Zabbix): cada alarma aparece una vez, con su nivel
(**Crítica**, **Alerta**, **Info**), su estado (**ACTIVA** o **RESUELTA**), la hora de inicio, la de recuperación y
la duración. Arriba se filtra por estado (**Todas · Activas · Resueltas**) y por gravedad. Haz clic en la zona para
ir a ella. **Reconocer** abre una nota opcional (causa, acción tomada) y la incidencia queda marcada con la hora y el
usuario; **Reconocer las activas** marca todas las activas de una vez. Los reconocimientos se guardan en el
navegador. La pestaña lleva un número con las alarmas activas y se pone roja si hay alguna crítica.

**Alertas de ocupación:** si una zona pasa de su aforo de diseño durante 15 minutos seguidos se abre
`OCUPACION_ALTA` (alerta); desde el 125 % del aforo, `OCUPACION_CRITICA` (crítica, por la evacuación). Si todo el
edificio supera su aforo se abre `OCUPACION_EDIFICIO`. Los umbrales están en `config/edificio.yaml`
(`aforo_alerta_pct`, `aforo_critico_pct`).

---

## 7. Controlar el edificio

### Pestaña Control (todo el edificio)

| Bloque | Qué permite |
|---|---|
| **Zonas** | Mapa de las zonas y si el EMS está en automático o hay zonas en manual. |
| **Parámetros del EMS** | **Límite de demanda** (42–561 kW) y **setpoint con ocupación** (20–28 °C, en pasos de 0,5). Muestra el efecto estimado en kW y en confort. Pulsa **Aplicar parámetros** y confirma. |
| **Personas en el edificio** | Fija la ocupación respecto al horario: *Vacío (0 %)*, *Media (50 %)*, *Normal (100 %)* o *Evento (130 %)*, durante 30 min, 1 h, 4 h u 8 h. |
| **Acciones rápidas** | *Pre‑enfriar* (HVAC a 23 °C), *Modo eco* (25 °C y luces al 70 %), *Deslastre* (luces 60 %, 25 °C; recorta el pico al momento) y *Cierre* (HVAC y luces apagados, sólo cargas críticas). Se eligen con una duración y se confirman. |
| **En manual** | Zonas que tienen control manual; con un botón se devuelven todas al automático. |
| **Registro** | Últimas órdenes enviadas y su resultado. |

### Control de una zona (clic en la zona)

- **Climatización**: *Auto*, *Encender* o *Apagar*; el setpoint lo decide el EMS o lo fijas tú (20–28 °C).
- **Iluminación**: *Auto* o un nivel fijo.
- **Personas**: según *Horario* o una cantidad fija (con zona vacía el EMS apaga luces y pasa el aire a vacancia).
- Elige la **duración** y pulsa **Aplicar**. La zona muestra la insignia **M** mientras esté en manual.
- **Datos del sensor**: puedes falsear lo que lee el controlador (temperatura con desfase o valor fijo, humedad,
  presencia, o congelar el sensor) para ver cómo reacciona el EMS.
- El **cuarto de servidores (Z06)** no admite control manual: aparece «Carga crítica». Su climatización y
  alimentación se mantienen siempre, y su iluminación nunca baja de un mínimo.

### Pestaña Controladores (equipos de clima)

Muestra las **11 unidades VRF/PTAC** con potencia, carga, COP y modo. En cada una puedes ajustar su controlador
local: encendida o apagada; modo *Auto* (obedece al EMS), *Frío local* (termostato propio, ignora el deslastre) o
*Ventilación*; capacidad máxima; setpoint local; y **factor de COP** (simula suciedad del condensador o falta de
refrigerante). Mientras dura el ajuste, el controlador local tiene prioridad sobre el EMS. También lista los
**sensores forzados** y permite liberarlos.

Los enchufes no se regulan: sólo se cortan en una contingencia.

---

## 8. Simular fallas, accidentes y «¿qué pasaría si…?»

Pestaña **Simular**. Tiene dos modos.

### 8.1 Alarmas y accidentes

1. **Elige qué ocurre**:

| Evento | Dónde | Qué pasa |
|---|---|---|
| **Incendio** | Una zona | Alarma, evacuación y paro de la climatización para no propagar humo. |
| **Corte de energía** | Edificio | Se pierde la red. La planta de respaldo arranca (tarda ~1 min) y alimenta VRF, ascensor, iluminación y servidores; los paneles siguen aportando. |
| **Falla de la planta de respaldo** | Edificio | La planta no arranca: si además hay corte, sólo queda el UPS de los servidores (~20 min). |
| **Falla de unidad VRF / PTAC** | Una unidad | Deja de enfriar; sus zonas se calientan. |
| **Falla de terminal (zona)** | Una zona | El terminal de esa zona deja de enfriar. |
| **Falla de sensor** | Una zona | El sensor se congela; el EMS lo detecta y pasa la zona a modo seguro. |
| **Ola de calor** | Edificio | El exterior sube entre 1 y 8 °C: más carga de frío y riesgo de pasar el límite. |
| **Sobreocupación** | Zona con personas | Entre 10 % y 150 % por encima del aforo. |
| **Pico de carga** | Zona no crítica | Entre 2 y 25 kW extra; el limitador de demanda debe responder. |

2. **Dónde y cuánto**: toca la zona en el mini‑plano (o elige la unidad), ajusta la intensidad si el evento la tiene
   y elige la **duración** en tiempo simulado: 5 min, 15 min, 30 min, 1 h, 2 h o 6 h.
3. Pulsa **Simular …**. El evento aparece en **Eventos activos** con una barra de progreso y su hora de inicio y fin.
   Se termina solo al acabar la duración, o antes con ✕ (uno) o **Terminar todos**.

Mientras hay un evento grave aparece un **aviso en rojo o naranja** sobre la escena (por ejemplo «INCENDIO en Z24 —
evacuación completa» o «CORTE DE RED — edificio alimentado por la planta de respaldo», con kW, % de carga, diésel y
autonomía). **Detalles** abre la pestaña correspondiente y **Terminar** detiene la simulación.

![Simulación de incendio con el aviso y las alarmas](img/guia/alarmas.jpg)

**Qué observar en un corte de energía:** la red cae a 0, el UPS sostiene los servidores mientras arranca la planta
(~1 min), luego la planta toma la carga con luces al 70 % y consigna 25 °C, y las cargas se reconectan por etapas. Al
terminar el corte, la vuelta a la red también es **secuencial** (espera de unos minutos y reconexión escalonada), no
de golpe.

El interruptor **Incidentes de demostración diarios** (debajo de los eventos activos) añade cada día una falla de
sensor en Z02, una falla en Z06 y una sobreocupación en Z03, útil para dejar la demo corriendo sola.

### 8.2 ¿Qué pasaría si…?

Cálculos de proyección que **no alteran** la simulación:

- **Temperatura sostenida**: una zona a X °C durante H horas. Estima fallas de equipos, vida de baterías, personas
  insatisfechas (PPD), rendimiento, energía extra o ahorrada y costo neto.
- **Sin enfriamiento**: cuánto tarda una zona en calentarse si falla su VRF (curva de temperatura con umbrales).
- **Ola de calor**: el exterior X °C más caliente durante 1 a varios días: energía y costo extra, pico y horas por
  encima del límite, con una recomendación.

---

## 9. Leer los dashboards

### Tiempo real

- Arriba está la franja **«Qué se está simulando»**, sincronizada con el Edificio 3D: muestra el día y la hora
  simulados y permite cambiar el día de la semana o la hora desde aquí. Si dice *sin conexión*, revisa `ems-demo`.
- El selector de tiempo de Grafana está **oculto** a propósito: todas las gráficas muestran **el día que simula el
  3D**, que no tiene por qué ser hoy.
- Para ver un tramo de horas (por ejemplo 08:00–12:00), **arrastra sobre una gráfica de líneas**. **Ver todo** vuelve
  al día completo. Las **barras** muestran siempre el día completo por horas.
- Contenido: indicadores del instante (Consumo, Solar, Red, Energía hoy, Costo de hoy, Alarmas), *¿En qué se usa la
  energía ahora?*, *¿De dónde viene la energía?*, *Temperatura por planta*, *¿Cuánto trabaja cada equipo de
  clima?*, *Últimas alarmas*, *Consumo del día*, costo por hora, consumo por tipo y hora, CO₂, irradiación, factor de
  potencia y kVA, y corriente y tensión de las 3 líneas.

Energía, costo y demanda se calculan con el **promedio de cada intervalo de 15 minutos**, como un medidor de la
distribuidora. La demanda máxima del mes es el intervalo de 15 min más alto.

### Reglas

Una sola pestaña, **Catálogo**, con las 19 reglas del EMS y el valor actual de sus parámetros (límite, setpoints,
horarios, etc.). Sirve para explicar *por qué* el edificio hace lo que hace.

### Resultados

Pestaña **Año 2026**: compara la **línea base** (el edificio sin EMS, con los mismos paneles solares) frente al
**edificio con EMS**: consumo del año por día (kWh), costo por mes, consumo por tipo y mes, demanda máxima de cada
mes, CO₂ por mes, irradiación solar por día, generación fotovoltaica y ahorro por mes y un resumen de los paneles. El
costo sólo cobra lo comprado a la red; el excedente solar se acredita a 0,10 USD/kWh. Las barras muestran siempre el
año 2026 por meses.

---

## 10. Problemas frecuentes

| Síntoma | Qué hacer |
|---|---|
| Etiqueta «Simulado · sin guardar» o franja «sin conexión» en Tiempo real | `systemctl status ems-demo`; si está caído, `sudo systemctl restart ems-demo`. |
| Los botones de control están grises | Tu usuario es *Viewer*: pide rol Editor o Admin. |
| Zonas «Sin datos» | Comprueba `influxdb` y `ems-demo`; recarga el dashboard. |
| Sale el aviso de versión nueva del panel | Recarga la página del navegador (Ctrl+F5). |
| Tiempo real no muestra el día que esperas | Mira la franja «Qué se está simulando»: el día lo manda el Edificio 3D. |
| Nada parece cambiar tras una orden | Los cambios son graduales: sube la velocidad a *10 min/s* y espera. |

### Actualizar el servidor tras cambios en el repositorio (administrador)

```bash
ssh <usuario>@<servidor>
cd /opt/Plugin-EMS && sudo -u ems git pull
cd grafana-ems-panel && sudo -u ems npm run build:server
sudo systemctl restart ems-demo
```

---

## 11. Recorrido sugerido para una presentación (10 minutos)

1. **Edificio 3D**, capa *Estado*, día laborable a las 7:00, velocidad *10 min/s*: arranque escalonado y llegada de
   personas.
2. Capa *Temperatura* y luego *HVAC*: ver cómo se enfría planta por planta.
3. Clic en una oficina: detalle de la zona; ponerla en manual 30 min y ver la insignia **M**.
4. Pestaña **Control → Deslastre** durante la punta tarifaria (13:00–17:00): bajada inmediata de la demanda.
5. Pestaña **Simular → Corte de energía**, 30 min: planta de respaldo, UPS y retransferencia escalonada.
6. Abrir **Tiempo real** en otra pestaña: las gráficas muestran ese mismo día y el corte.
7. Terminar en **Resultados → Año 2026**: ahorro anual del EMS frente a la línea base.
