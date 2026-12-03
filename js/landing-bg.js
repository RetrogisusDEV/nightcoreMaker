/* Fondo animado ligero en canvas para la seccion de tarjetas de la portada */
(function () {
  'use strict';

  const PALETTE = ['#8c2bff', '#ae66ff', '#2ef2b8', '#8affdc'];

  /* Crea la lista reducida de destellos retro con posiciones normalizadas */
  function createSparkles(count) {
    const items = [];
    for (let i = 0; i < count; i += 1) {
      items.push({
        x: Math.random(),
        y: Math.random(),
        size: 3 + (i % 3) * 2,
        speedY: 0.00014 + (i % 4) * 0.00005,
        phase: i * 0.75,
        color: PALETTE[i % PALETTE.length]
      });
    }
    return items;
  }

  /* Inicializa el lienzo animado con pausa automatica fuera de foco o vista */
  function initLandingCanvas() {
    const canvas = document.getElementById('landingBgCanvas');
    if (!canvas || typeof canvas.getContext !== 'function') {
      return;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sparkles = createSparkles(18);
    let width = 0;
    let height = 0;
    let rafId = null;
    let isVisibleInViewport = true;
    let lastDrawTime = 0;
    let elapsed = 0;

    /* Ajusta el tamano del canvas al contenedor limitando DPR para cuidar CPU */
    function resizeCanvas() {
      const parent = canvas.parentElement;
      if (!parent) {
        return;
      }
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const nextW = Math.max(320, parent.clientWidth);
      const nextH = Math.max(320, parent.clientHeight);
      if (nextW === width && nextH === height) {
        return;
      }
      width = nextW;
      height = nextH;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    /* Dibuja ondas suaves y destellos retro con la paleta oficial */
    function drawScene(t) {
      ctx.clearRect(0, 0, width, height);

      const waveConfigs = [
        { amp: 24, freq: 0.005, speed: 0.0012, yBase: 0.28, color: 'rgba(140, 43, 255, 0.20)' },
        { amp: 18, freq: 0.007, speed: -0.0015, yBase: 0.56, color: 'rgba(46, 242, 184, 0.14)' },
        { amp: 22, freq: 0.004, speed: 0.0009, yBase: 0.80, color: 'rgba(174, 102, 255, 0.16)' }
      ];

      for (let w = 0; w < waveConfigs.length; w += 1) {
        const cfg = waveConfigs[w];
        ctx.beginPath();
        ctx.strokeStyle = cfg.color;
        ctx.lineWidth = 2;
        const baseY = height * cfg.yBase;
        for (let x = 0; x <= width; x += 28) {
          const y = baseY + Math.sin(x * cfg.freq + t * cfg.speed) * cfg.amp;
          if (x === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
        }
        ctx.stroke();
      }

      for (let i = 0; i < sparkles.length; i += 1) {
        const sp = sparkles[i];
        const yPos = ((sp.y - t * sp.speedY * 0.06) % 1 + 1) % 1;
        const px = sp.x * width;
        const py = yPos * height;
        const pulse = 0.28 + 0.45 * (0.5 + 0.5 * Math.sin(t * 0.0024 + sp.phase));
        ctx.globalAlpha = pulse;
        ctx.fillStyle = sp.color;
        ctx.fillRect(Math.round(px), Math.round(py), sp.size, sp.size);
      }
      ctx.globalAlpha = 1;
    }

    /* Bucle de animacion limitado a ~30fps y detenido si no esta visible */
    function tick(now) {
      rafId = null;
      if (document.hidden || !isVisibleInViewport) {
        return;
      }
      if (now - lastDrawTime >= 33) {
        const dt = lastDrawTime ? Math.min(80, now - lastDrawTime) : 33;
        lastDrawTime = now;
        elapsed += dt;
        drawScene(elapsed);
      }
      rafId = window.requestAnimationFrame(tick);
    }

    /* Inicia el bucle solo cuando la pestana y la seccion estan visibles */
    function startLoop() {
      if (reducedMotion || rafId !== null || document.hidden || !isVisibleInViewport) {
        return;
      }
      lastDrawTime = 0;
      rafId = window.requestAnimationFrame(tick);
    }

    /* Detiene el bucle para ahorrar bateria y CPU */
    function stopLoop() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    resizeCanvas();
    drawScene(0);

    if (reducedMotion) {
      return;
    }

    window.addEventListener('resize', resizeCanvas);
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    });

    if (typeof window.IntersectionObserver === 'function') {
      const observer = new window.IntersectionObserver(function (entries) {
        if (!entries || !entries.length) {
          return;
        }
        isVisibleInViewport = entries[0].isIntersecting;
        if (isVisibleInViewport) {
          startLoop();
        } else {
          stopLoop();
        }
      }, { threshold: 0.05 });
      observer.observe(canvas);
    }

    startLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLandingCanvas);
  } else {
    initLandingCanvas();
  }
})();
