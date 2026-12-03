###

<h1 align="center"><img src="./assets/retro/favicon-32.png"> NIGHTCORE MAKER \(^o^)/</img></h1>

Web retro estilo **Windows 2000 / YouTube 2008** para acelerar tus canciones en modo **Nightcore** y armarles video rápido desde el navegador sin programas pesados :D

<div align="center">
  <img src="https://img.shields.io/badge/HTML5-E34F26.svg?style=for-the-badge&logo=HTML5&logoColor=white"></img>
  <img src="https://img.shields.io/badge/Wallhaven-351A57.svg?style=for-the-badge&logo=freelancermap&logoColor=white"></img>
</div>

---

## Qué trae ;)

- **`Nightcore.exe` (Audio):**

  - Sube canciones en `MP3`, `WAV` u `OGG`.
  - Sube la velocidad y el tono en vivo (`1.00x` a `1.50x`) con presets o sliders modo **Pasos / Precisión**.
  - Reverberación suave opcional en controles avanzados :3
  - Descarga directa en **`.wav`** lista para guardar en tu PC.

- **`Video.exe` (Experimental):**

  - Buscador de fondos animé/retro con **Wallhaven**, botón sorpresa **`SHINE!!!!`** :P o subida de imagen desde tu PC.
  - Reutiliza el audio de `Nightcore.exe` (o sube otro aparte).
  - Recomienda `480p`, `720p` o `1080p` automáticamente para que no explote tu PC XDDD
  - Vista previa en vivo con barras al ritmo, ajustes de brillo/contraste/viñeta y grabación directa en `.webm` / `.mp4`.

- **Escritorio W2K + Chibi:**

  - Ventanas flotantes que puedes arrastrar, minimizar (`_`), expandir o acomodar con `Ordenar ventanas`.
  - Mascota Chibi con globo pixelado que reacciona a cada acción <3

---

## Con qué está hecho :D

- **HTML5 + CSS3 puro** (ventanas estilo Windows 2000 y sliders tipo VLC, cero frameworks).

- **JavaScript Vanilla** (`Web Audio API`, `Canvas 2D` y `MediaRecorder`, sin `npm` ni librerías pesadas).

- **PHP (`proxy.php` con `cURL`)** solo como puente ligero para pedir fondos a Wallhaven sin bloqueos del navegador x_x

---

## Cómo usarlo en tu PC \(^o^)/

1. Con **WAMP / XAMPP**: pon la carpeta en `www/` o `htdocs/` y abre `http://localhost/nightcoreMaker/`.

2. O rápido por terminal con **PHP**:
   ```bash
   php -S 127.0.0.1:8080
   ```
   y entra a http://127.0.0.1:8080 ;)

*(Si abres `index.html` directo sin PHP, todo el audio `.wav` y el video con imágenes de tu PC funcionan igual de bien :D)*
