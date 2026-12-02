# nightcoreMaker

Aplicación web retro inspirada en el escritorio clásico de **Windows 2000** y la estética **Nightcore** de foros y YouTube de **2008–2010**. Permite acelerar canciones (`Nightcore` / `Speedup`) en tiempo real directamente desde el navegador, aplicar reverberación ligera bajo demanda, exportar el resultado en formato `.WAV` sin servidor externo y grabar videos musicales experimentales con visualizador de frecuencias y fondos anime/retro obtenidos desde **Wallhaven** o subidos desde tu PC.

---

## Tabla de contenidos

1. [Qué hace el programa](#qué-hace-el-programa)
2. [De qué está hecho (Tecnologías)](#de-qué-está-hecho-tecnologías)
3. [Cómo funciona por dentro](#cómo-funciona-por-dentro)
4. [Interfaz retro Windows 2000 y mascota Chibi](#interfaz-retro-windows-2000-y-mascota-chibi)
5. [Estructura del proyecto](#estructura-del-proyecto)
6. [Requisitos e instalación local](#requisitos-e-instalación-local)
7. [Guía rápida de uso](#guía-rápida-de-uso)

---

## Qué hace el programa

La aplicación se divide en dos ventanas flotantes independientes administradas desde una barra superior tipo barra de tareas (**Dispatcher**):

### 1. Ventana `Audio Nightcore / Speedup.exe`

- **Carga local de pistas:** Acepta archivos `MP3`, `WAV` y `OGG` validando extensión, tipo MIME, tamaño máximo seguro (`200 MB`) y duración máxima (`45 minutos`).
- **Velocidad y tono natural Nightcore:** Ajusta `playbackRate` en vivo entre `1.00x` y `1.50x` sin reiniciar la pista ni perder el punto exacto de reproducción. Incluye botones de presets rápidos (`1.05x`, `1.10x`, `1.20x`, `1.25x`, `1.30x`, `1.40x`) y botón `Reset (1.00x)`.
- **Cálculo de semitonos en tiempo real:** Muestra automáticamente cuántos semitonos sube el tono natural al acelerar la pista mediante la fórmula `12 * log2(playbackRate)`.
- **Controles de reproducción y duración:** Muestra duración original frente a duración estimada con el ajuste Nightcore, reloj en vivo, control de volumen (`0%` a `100%`) y botón `Silenciar`.
- **Sliders de modo dual estilo VLC:** Todos los deslizadores permiten alternar entre modo **Pasos** (saltos discretos rápidos con marcas graduadas) y modo **Precisión** (ajuste fino continuo) conservando el valor exacto actual sin saltos bruscos.
- **Reverberación suave bajo demanda:** Control avanzado colapsable de eco corto (`0.7s`) regulable entre `0%` y `100%`. Cuando está en `0%`, el nodo de convolución no se instancia ni consume CPU.
- **Nombre de salida inteligente:** Sugiere automáticamente `nightcore - [nombre de la cancion]` limpiando extensiones y caracteres inválidos, respeta cualquier edición manual del usuario e incluye botón para restaurar el nombre sugerido.
- **Exportación `.WAV` en el cliente:** Renderiza la pista completa con su velocidad y reverberación en segundo plano y genera un archivo `.WAV` PCM de 16 bits descargable al instante, acompañado de un modal de progreso en 3 pasos con opción de cancelar en cualquier momento.

### 2. Ventana `Video Experimental.exe`

- **Buscador integrado de Wallhaven + `SHINE!!!!`:** Permite buscar fondos por etiquetas/texto, combinar categorías (`General`, `Anime`, `Personas` con filtro `Todo público` / `purity=100`), ordenar resultados (`Relevancia`, `Más nuevos`, `Top del sitio`) o pulsar **`SHINE!!!!`** para traer fondos sorpresa aleatorios.
- **Galería paginada ligera:** Muestra resultados de **5 en 5** reutilizando en caché las páginas de 24 elementos devueltas por la API de Wallhaven para minimizar peticiones de red.
- **Subida de imagen local:** Permite cargar cualquier imagen `JPG`, `PNG` o `WEBP` desde tu PC para usarla como fondo sin depender de conexión a internet.
- **Selección flexible de audio:** Reutiliza la canción ya cargada en la Ventana 1 (con opción de mantener su velocidad y eco Nightcore) o permite subir un archivo de audio exclusivo para el video.
- **Detección automática de hardware:** Evalúa `navigator.deviceMemory` y `navigator.hardwareConcurrency` al iniciar para recomendar `480p` (`854x480`), `720p` (`1280x720`) o `1080p` (`1920x1080`), protegiendo equipos modestos contra tirones.
- **Efectos visuales reactivos en `<canvas>`:** Dibuja el fondo en proporción `cover` con pulso sutil al ritmo de los graves, barras de espectro en tiempo real, intensidad regulable (`0%` a `200%`), brillo (`50%` a `150%`), contraste (`50%` a `150%`) y viñeta radial suave (`0%` a `100%`).
- **Grabación nativa de video:** Lista únicamente los formatos y códecs soportados de serie por tu navegador (`.webm` con `VP9`/`VP8` + `Opus`, o `.mp4` si el navegador lo soporta nativamente) y graba el video sin conversiones pesadas en memoria.

---

## De qué está hecho (Tecnologías)

El proyecto está construido desde cero con tecnologías web estándar, sin frameworks de interfaz, sin empaquetadores (`Webpack`/`Vite`) y sin dependencias de `npm`:

- **HTML5 semántico (`index.html`):** Estructura accesible de escritorio, ventanas, formularios nativos, `<canvas>` de video y `<dialog>` modal de exportación.
- **CSS3 modular puro (`css/`):**
  - Variables CSS con paleta propia (morado abismo, lila pastel, violeta eléctrico y verde menta brillante).
  - Biseles clásicos 3D de dos niveles estilo Windows 2000 en ventanas, botones, selectores desplegables (`<select>`) y selectores de archivo (`<input type="file">`).
  - Deslizadores personalizados inspirados en **VLC Media Player** compatibles con motores Chromium/WebKit y Firefox.
  - Dos únicas animaciones ligeras de texto aceleradas por CSS: `fx-wave` (ola vertical letra por letra) y `fx-rainbow` (espectro arcoíris deslizante).
- **JavaScript Vanilla ES6+ (`js/`):**
  - **Web Audio API:** `AudioContext`, `OfflineAudioContext`, `AudioBufferSourceNode`, `GainNode`, `ConvolverNode`, `AnalyserNode` y `MediaStreamAudioDestinationNode`.
  - **Canvas 2D API:** Renderizado de fotogramas a 30 FPS con preprocesado offscreen para brillo/contraste y caché de gradientes para mantener fluidez en GPUs integradas.
  - **MediaStream Recording API:** `canvas.captureStream(30)` combinado con la salida de audio de Web Audio API hacia `MediaRecorder`.
  - **Pointer Events API + `requestAnimationFrame`:** Arrastre y redimensionamiento de ventanas mediante `translate3d` sobre GPU sin provocar reflujos costosos del DOM.
- **PHP 8+ con cURL (`proxy.php`):**
  - Actúa como puente local ligero hacia `wallhaven.cc` para evitar bloqueos CORS en el navegador tanto al buscar fondos (`action=search`) como al cargar la imagen elegida dentro del `<canvas>` (`action=image`).
  - Incluye validación estricta de dominios permitidos (`w.wallhaven.cc` y `th.wallhaven.cc`) contra SSRF, límite de tamaño y soporte automático de certificados nativos del sistema operativo (`CURLSSLOPT_NATIVE_CA`).

---

## Cómo funciona por dentro

### Procesamiento de audio y exportación `.WAV`

1. Al seleccionar un archivo de audio, `FileReader` lo lee como `ArrayBuffer` y `AudioContext.decodeAudioData()` lo convierte en un `AudioBuffer` en memoria.
2. Durante la reproducción en vivo, un `AudioBufferSourceNode` aplica `playbackRate` directamente sobre las muestras, pasando por una cadena `dry/wet` que solo crea el `ConvolverNode` (con un impulso sintético amortiguado de `0.7s` cacheado por frecuencia de muestreo) cuando el control de eco es mayor a `0%`. Al bajar a `0%` o detenerse, el nodo se desconecta y libera.
3. Para guardar el `.WAV`, se instancia un `OfflineAudioContext` con la duración exacta ajustada (`frames / playbackRate` más la cola de reverberación si está activa). Tras renderizar el audio acelerado, el codificador construye la cabecera binaria `RIFF/WAVE` (`PCM 16-bit`) mediante `DataView` en bloques de `262144` muestras cediendo el hilo visual (`requestAnimationFrame`) entre bloques para actualizar la barra de progreso y permitir cancelación instantánea.

### Búsqueda de fondos y grabación de video

1. `js/wallhaven.js` consulta `proxy.php?action=search` (con respaldo directo a la API pública si se abre sin PHP) y traduce las páginas remotas de 24 resultados en páginas locales de 5 tarjetas visuales.
2. Al elegir un wallpaper, el módulo intenta cargarlo con `crossOrigin = "anonymous"` (directo y luego mediante `proxy.php?action=image`) y verifica con una lectura de prueba `ctx.getImageData(0, 0, 1, 1)` que el `<canvas>` no quede marcado como restringido (`tainted`) antes de habilitar la grabación.
3. Si el usuario modifica brillo o contraste, `js/video.js` pre-renderiza la imagen ajustada una sola vez en un `<canvas>` secundario offscreen en lugar de recalcular filtros CSS en cada fotograma.
4. Al grabar, el audio pasa simultáneamente al altavoz del usuario y a un `MediaStreamAudioDestinationNode`, cuyas pistas de audio se unen con las pistas de video de `canvas.captureStream(30)` dentro de un `MediaStream` único grabado en tiempo real por `MediaRecorder`.
5. Todos los `ObjectURL` creados para imágenes locales o descargas se registran en un recolector central (`js/state.js`) que los revoca con `URL.revokeObjectURL()` tras la descarga o al cerrar la pestaña (`beforeunload`).

---

## Interfaz retro Windows 2000 y mascota Chibi

- **Gestor de ventanas y Dispatcher:** Las ventanas pueden arrastrarse desde su barra de título, expandirse a ancho completo con `[ ]` o doble clic, redimensionarse desde la esquina inferior derecha, minimizarse con `_` o reordenarse en cascada con `Ordenar ventanas`. En pantallas angostas (`<= 900px`), las ventanas pasan automáticamente a disposición vertical fluida sin perder las funciones del Dispatcher.
- **Mascota Chibi interactiva:** En la esquina inferior derecha vive la mascota del escritorio con **6 poses** en formato `.webp` transparente (`idle`, `listening`, `happy`, `thinking`, `warn` y `shy`) con cadena automática de respaldo a `.png`, `chibi-idle` y etiqueta de texto si faltara algún recurso.
- **Globo pixelado temporal:** Cada acción o aviso muestra un globo de diálogo construido con bloques pixelados en HTML/CSS orientado hacia la mascota, resalta palabras clave con `fx-wave` o `fx-rainbow`, reinicia su temporizador si ocurre un evento nuevo y se oculta automáticamente tras `4.5 segundos` devolviendo a la mascota a su pose `idle`.

---

## Estructura del proyecto

```text
nightcoreMaker/
├── index.html                  # Estructura principal, dispatcher, ventanas W2K, chibi y modal
├── proxy.php                   # Proxy local seguro (cURL) para búsqueda e imágenes de Wallhaven
├── css/
│   ├── retro-theme.css         # Tokens de color, fondo maximalista WebP, chibi, globo y fx de texto
│   ├── core-w2k.css            # Ventanas flotantes W2K, controles biselados, selects, inputs y modal
│   └── vlc-sliders.css         # Sliders input[type="range"] con estética VLC y modos Pasos/Precisión
├── js/
│   ├── state.js                # Estado compartido de la app y gestión/limpieza de ObjectURLs
│   ├── ui.js                   # Dispatcher de ventanas, sliders duales, modal, chibi y eventos DOM
│   ├── audio.js                # Reproductor Web Audio API, reverberación bajo demanda y exportador WAV
│   ├── wallhaven.js            # Cliente Wallhaven, caché de páginas de 5 en 5, SHINE!!!! e imagen local
│   └── video.js                # Detección de hardware, canvas reactivo a graves y MediaRecorder
└── assets/
    ├── bg/                     # Fondo collage maximalista comprimido en WebP
    ├── chibi/                  # Sprites transparentes de las 6 poses de la mascota (.webp y .png)
    └── retro/                  # Favicons retro generados (favicon-32.png, favicon-64.png, favicon.ico)
```

---

## Requisitos e instalación local

- **Navegador moderno:** Google Chrome, Microsoft Edge o Mozilla Firefox actualizados (con soporte para Web Audio API, `<dialog>` y `MediaRecorder`).
- **Servidor local con PHP 8.0+ y extensión `curl` habilitada** *(recomendado para usar Wallhaven y exportar videos con fondos remotos sin bloqueos CORS)*.

### Opción 1: WAMP / XAMPP / Laragon

1. Clona o copia esta carpeta dentro del directorio público de tu servidor (por ejemplo `C:\wamp64\www\nightcoreMaker` o `htdocs/nightcoreMaker`).
2. Asegúrate de tener Apache y PHP en ejecución con la extensión `php_curl` activa.
3. Abre en tu navegador:
   ```text
   http://localhost/nightcoreMaker/
   ```

### Opción 2: Servidor integrado de PHP por terminal

1. Abre una terminal dentro de la carpeta del proyecto y ejecuta:
   ```bash
   php -S 127.0.0.1:8080
   ```
2. Visita en tu navegador:
   ```text
   http://127.0.0.1:8080
   ```

> **Nota:** Si abres `index.html` directamente sin servidor PHP, todo el apartado de **Audio Nightcore / Speedup**, la exportación `.WAV` y la grabación de video con **imágenes locales de tu PC** seguirán funcionando con normalidad.

---

## Guía rápida de uso

1. **Crear un audio Nightcore:**
   - En la ventana `Audio Nightcore / Speedup.exe`, sube una pista `MP3`, `WAV` u `OGG`.
   - Ajusta la **Velocidad** (por ejemplo `1.25x` o `1.30x`) usando los presets o alternando el slider entre **Pasos** y **Precisión**.
   - *(Opcional)* Abre **Controles avanzados de audio** si deseas añadir un toque ligero de eco suave.
   - Pulsa **Reproducir** para escucharlo en tiempo real y **Exportar .WAV** para descargarlo a tu PC.

2. **Crear un video experimental:**
   - Abre `[Video Experimental]` desde la barra superior (**Dispatcher**).
   - Busca un wallpaper anime/retro en **Wallhaven**, pulsa **`SHINE!!!!`** para una selección sorpresa o sube una imagen desde tu PC.
   - Deja marcada la opción de reutilizar el audio Nightcore de la primera ventana (o sube otra pista).
   - Revisa la calidad recomendada para tu equipo (`480p`, `720p` o `1080p`), prueba con **Vista previa con audio** y pulsa **Grabar y exportar video (Experimental)**.
