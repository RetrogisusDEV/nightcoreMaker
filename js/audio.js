/* Motor de audio Web Audio API, reverberación corta bajo demanda y exportación WAV */
(function () {
  window.NC = window.NC || {};

  let activeSourceNode = null;
  let activeGainNode = null;
  let activeEffectsChain = null;
  let playbackTimerId = null;

  const reverbImpulseCache = new Map();
  const MAX_AUDIO_FILE_BYTES = 200 * 1024 * 1024;
  const MAX_WAV_BYTES = 500 * 1024 * 1024;
  const WARN_DURATION_SECONDS = 600;
  const MAX_DURATION_SECONDS = 2700;
  const REVERB_IMPULSE_SECONDS = 0.7;

  /* Crea o reanuda el AudioContext nativo de forma segura */
  async function ensureAudioContext() {
    const state = window.NC.state;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) {
      throw new Error('Tu navegador es muy viejito para sonar aquí x_x Prueba abriéndolo en Chrome, Edge o Firefox actualizados.');
    }
    if (!state.audioCtx) {
      state.audioCtx = new AudioCtx();
    }
    if (state.audioCtx.state === 'suspended') {
      await state.audioCtx.resume();
    }
    return state.audioCtx;
  }

  /* Lee un archivo como ArrayBuffer usando FileReader con manejo de errores */
  function readFileAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      let reader;
      try {
        reader = new FileReader();
      } catch (err) {
        reject(new Error('Uy bro, el navegador no pudo abrir el archivo x_x Intenta elegir la canción otra vez.'));
        return;
      }
      reader.onload = function () {
        if (reader.result instanceof ArrayBuffer) {
          resolve(reader.result);
        } else {
          reject(new Error('Uy, no pudimos leer bien esa canción x_x Prueba subiendo otro archivo.'));
        }
      };
      reader.onerror = function () {
        reject(new Error('No pudimos abrir esa canción desde tu carpeta x_x Prueba moviéndola al Escritorio o elige otra pista.'));
      };
      reader.onabort = function () {
        reject(new Error('Se cortó la carga de la canción antes de terminar :O Intenta subirla otra vez.'));
      };
      try {
        reader.readAsArrayBuffer(file);
      } catch (err) {
        reject(new Error('Algo falló al abrir esa canción x_x Prueba con otro archivo MP3, WAV u OGG.'));
      }
    });
  }

  /* Valida formato/tamaño y decodifica un archivo MP3, WAV u OGG a AudioBuffer */
  async function validateAndDecodeAudioFile(file) {
    if (!file) {
      throw new Error('Todavía no elegiste ninguna canción, bro :P');
    }
    if (file.size <= 0) {
      throw new Error('Esa canción parece estar vacía y no trae sonido x_x Prueba con otro temazo.');
    }
    if (file.size > MAX_AUDIO_FILE_BYTES) {
      throw new Error('¡Wow bro, ese archivo es pesadísimo! XDDD Prueba con una canción suelta más ligera para que no se congele la página.');
    }

    const nameLower = (file.name || '').toLowerCase();
    const typeLower = (file.type || '').toLowerCase();
    const validExt = /\.(mp3|wav|ogg)$/.test(nameLower);
    const allowedMimes = [
      'audio/mpeg',
      'audio/mp3',
      'audio/wav',
      'audio/x-wav',
      'audio/wave',
      'audio/ogg',
      'application/ogg'
    ];
    const validMime = allowedMimes.indexOf(typeLower) !== -1;

    if (!validExt && !validMime) {
      throw new Error('Ese tipo de archivo no nos sirve todavía x_x Sube una canción en MP3, WAV u OGG.');
    }

    const arrayBuffer = await readFileAsArrayBuffer(file);
    const ctx = await ensureAudioContext();

    let decoded;
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    } catch (err) {
      throw new Error('Uy bro, no pudimos abrir esa canción (quizá está dañada o viene en un formato raro) x_x Prueba con otra canción MP3, WAV u OGG.');
    }

    if (!decoded || !Number.isFinite(decoded.duration) || decoded.duration <= 0) {
      throw new Error('Esa canción dura cero segundos, qué loco x_x Prueba subiendo otra pista.');
    }
    if (decoded.duration > MAX_DURATION_SECONDS) {
      throw new Error('¡Tremendo mix de más de 45 minutos bro! XDDD Mejor sube una canción suelta más corta para que tu PC no se ahogue al guardarla.');
    }

    return {
      buffer: decoded,
      isLongAudio: decoded.duration > WARN_DURATION_SECONDS
    };
  }

  /* Genera o reutiliza un impulso corto sintético de 0.7s suavizado para ConvolverNode */
  function getOrCreateReverbImpulse(ctx) {
    const sampleRate = ctx.sampleRate;
    if (reverbImpulseCache.has(sampleRate)) {
      return reverbImpulseCache.get(sampleRate);
    }

    const length = Math.max(1, Math.floor(sampleRate * REVERB_IMPULSE_SECONDS));
    const impulse = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch += 1) {
      const data = impulse.getChannelData(ch);
      let last = 0;
      for (let i = 0; i < length; i += 1) {
        const decay = Math.pow(1 - i / length, 2.8);
        const white = (Math.random() * 2 - 1) * decay;
        last = last * 0.72 + white * 0.28;
        data[i] = last * 0.65;
      }
    }

    reverbImpulseCache.set(sampleRate, impulse);
    return impulse;
  }

  /* Conecta reverberación suave dry/wet creando el ConvolverNode solo si mix > 0% */
  function connectAudioEffects(ctx, inputNode, options) {
    const state = window.NC.state;
    const opts = options || {};
    const initialMix = typeof opts.reverbMix === 'number' ? opts.reverbMix : state.reverbMix;

    const dryGain = ctx.createGain();
    const outBus = ctx.createGain();
    let convolver = null;
    let wetGain = null;

    inputNode.connect(dryGain);
    dryGain.connect(outBus);

    /* Desconecta y libera por completo el ConvolverNode y su ganancia húmeda */
    function releaseConvolver() {
      if (convolver) {
        try {
          inputNode.disconnect(convolver);
        } catch (err) {
          console.warn('Input ya desconectado del convolver:', err);
        }
        try {
          convolver.disconnect();
        } catch (err) {
          console.warn('Convolver ya desconectado:', err);
        }
        convolver.buffer = null;
        convolver = null;
      }
      if (wetGain) {
        try {
          wetGain.disconnect();
        } catch (err) {
          console.warn('Wet gain ya desconectado:', err);
        }
        wetGain = null;
      }
    }

    /* Ajusta mezcla dry/wet instanciando ConvolverNode solo en niveles > 0% */
    function setReverbMix(mixPercent) {
      const normalized = Math.max(0, Math.min(1, Number(mixPercent) / 100));

      if (normalized <= 0) {
        dryGain.gain.value = 1;
        releaseConvolver();
        return;
      }

      dryGain.gain.value = 1 - normalized * 0.35;

      if (!convolver) {
        try {
          convolver = ctx.createConvolver();
          convolver.buffer = getOrCreateReverbImpulse(ctx);
          wetGain = ctx.createGain();
          inputNode.connect(convolver);
          convolver.connect(wetGain);
          wetGain.connect(outBus);
        } catch (err) {
          console.warn('No se pudo inicializar ConvolverNode:', err);
          releaseConvolver();
          dryGain.gain.value = 1;
          return;
        }
      }

      if (wetGain) {
        wetGain.gain.value = normalized * 0.75;
      }
    }

    setReverbMix(initialMix);

    /* Desconecta y libera todos los nodos internos de la cadena de efectos */
    function dispose() {
      releaseConvolver();
      try {
        inputNode.disconnect(dryGain);
      } catch (err) {
        console.warn('Input ya desconectado de dryGain:', err);
      }
      try {
        dryGain.disconnect();
      } catch (err) {
        console.warn('Dry gain ya desconectado:', err);
      }
      try {
        outBus.disconnect();
      } catch (err) {
        console.warn('Out bus ya desconectado:', err);
      }
    }

    return {
      outputNode: outBus,
      setReverbMix: setReverbMix,
      dispose: dispose
    };
  }

  /* Calcula la ganancia lineal efectiva considerando volumen y mute */
  function getEffectiveGain() {
    const state = window.NC.state;
    if (state.isMuted) {
      return 0;
    }
    return Math.max(0, Math.min(1, state.volume / 100));
  }

  /* Calcula el offset actual en segundos dentro del buffer original */
  function getCurrentBufferOffset() {
    const state = window.NC.state;
    if (!state.isPlaying || !state.audioCtx) {
      return state.bufferOffset;
    }
    const elapsedCtx = Math.max(0, state.audioCtx.currentTime - state.lastStartContextTime);
    const current = state.bufferOffset + elapsedCtx * state.playbackRate;
    if (state.audioBuffer) {
      return Math.min(state.audioBuffer.duration, current);
    }
    return current;
  }

  /* Actualiza etiquetas de duración, velocidad, volumen, tono calculado y reverb */
  function updateAudioUi() {
    const state = window.NC.state;
    const ui = window.NC.ui;
    const rateValueEl = document.getElementById('rateValue');
    const volumeValueEl = document.getElementById('volumeValue');
    const muteBtnEl = document.getElementById('muteBtn');
    const origDurEl = document.getElementById('audioOrigDuration');
    const adjDurEl = document.getElementById('audioAdjDuration');
    const timeLabelEl = document.getElementById('playbackTimeLabel');
    const naturalPitchEl = document.getElementById('naturalPitchInfo');
    const reverbValEl = document.getElementById('reverbValue');

    if (rateValueEl) {
      rateValueEl.textContent = state.playbackRate.toFixed(2) + 'x';
    }
    if (volumeValueEl) {
      volumeValueEl.textContent = Math.round(state.volume) + '%';
    }
    if (muteBtnEl) {
      muteBtnEl.textContent = state.isMuted ? 'Quitar silencio' : 'Silenciar';
    }
    if (naturalPitchEl) {
      const naturalSemi = 12 * Math.log2(state.playbackRate);
      const sign = naturalSemi >= 0 ? '+' : '';
      naturalPitchEl.textContent = 'Tono natural por velocidad: ' + sign + naturalSemi.toFixed(2) + ' semitonos (' + state.playbackRate.toFixed(2) + 'x)';
    }
    if (reverbValEl) {
      reverbValEl.textContent = state.reverbMix <= 0 ? '0% (Apagada)' : Math.round(state.reverbMix) + '%';
    }

    const origDur = state.audioBuffer ? state.audioBuffer.duration : 0;
    const adjDur = origDur > 0 ? origDur / state.playbackRate : 0;
    const currentAdj = origDur > 0 ? getCurrentBufferOffset() / state.playbackRate : 0;

    if (origDurEl) {
      origDurEl.textContent = ui.formatTime(origDur);
    }
    if (adjDurEl) {
      adjDurEl.textContent = ui.formatTime(adjDur);
    }
    if (timeLabelEl) {
      timeLabelEl.textContent = ui.formatTime(currentAdj) + ' / ' + ui.formatTime(adjDur);
    }
  }

  /* Limpia nodos activos, efectos y el intervalo de actualización del reloj */
  function clearActivePlaybackNodes() {
    if (playbackTimerId !== null) {
      window.clearInterval(playbackTimerId);
      playbackTimerId = null;
    }
    if (activeSourceNode) {
      activeSourceNode.onended = null;
      try {
        activeSourceNode.stop();
      } catch (err) {
        console.warn('Source ya detenido:', err);
      }
      try {
        activeSourceNode.disconnect();
      } catch (err) {
        console.warn('Source ya desconectado:', err);
      }
      activeSourceNode = null;
    }
    if (activeEffectsChain) {
      activeEffectsChain.dispose();
      activeEffectsChain = null;
    }
    if (activeGainNode) {
      try {
        activeGainNode.disconnect();
      } catch (err) {
        console.warn('Gain ya desconectado:', err);
      }
      activeGainNode = null;
    }
  }

  /* Carga un archivo de audio en Pestaña 1, prellena "nightcore - ..." y resetea estado */
  async function loadAudioFile(file) {
    const state = window.NC.state;
    const ui = window.NC.ui;

    stop(true);
    ui.setStatus('Cargando tu temazo, aguanta un segundito... :D', false);

    try {
      const result = await validateAndDecodeAudioFile(file);
      state.audioBuffer = result.buffer;
      state.audioFileName = file.name;
      state.bufferOffset = 0;
      state.isPaused = false;
      state.wavNameEdited = false;

      const fileNameEl = document.getElementById('audioFileName');
      if (fileNameEl) {
        fileNameEl.textContent = file.name;
      }

      const wavInput = document.getElementById('wavFileNameInput');
      if (wavInput) {
        wavInput.value = ui.buildNightcoreOutputName(file.name);
      }

      updateAudioUi();
      if (window.NC.video && typeof window.NC.video.refreshAudioSummary === 'function') {
        window.NC.video.refreshAudioSummary();
      }
      if (window.NC.video && typeof window.NC.video.syncSuggestedVideoName === 'function') {
        window.NC.video.syncSuggestedVideoName(false);
      }

      if (result.isLongAudio) {
        ui.setStatus('¡Temazo cargado! :D Como dura más de 10 minutos, tenle un poquito de paciencia cuando lo vayas a guardar.', false);
      } else {
        ui.setStatus('¡Temazo listo! :D Súbele la velocidad Nightcore y dale a Reproducir.', false);
      }
    } catch (err) {
      ui.setStatus(err.message || 'No pudimos cargar esa canción x_x Prueba con otra pista.', true);
    }
  }

  /* Restaura el nombre sugerido "nightcore - [canción]" en el campo de salida WAV */
  function restoreSuggestedWavName() {
    const state = window.NC.state;
    const ui = window.NC.ui;
    const wavInput = document.getElementById('wavFileNameInput');
    state.wavNameEdited = false;
    if (wavInput) {
      wavInput.value = ui.buildNightcoreOutputName(state.audioFileName);
    }
    ui.setStatus('Listo bro, volvimos a poner el nombre sugerido de la canción :D', false);
  }

  /* Inicia o reanuda la reproducción del audio con velocidad y reverberación */
  async function play() {
    const state = window.NC.state;
    const ui = window.NC.ui;

    if (!state.audioBuffer) {
      ui.setStatus('Primero sube una canción (MP3, WAV u OGG) para darle caña, bro :P', true);
      return;
    }
    if (state.isVideoPreviewing && window.NC.video && typeof window.NC.video.stopPreview === 'function') {
      window.NC.video.stopPreview();
    }
    if (state.isPlaying) {
      return;
    }

    try {
      const ctx = await ensureAudioContext();
      clearActivePlaybackNodes();

      if (state.bufferOffset >= state.audioBuffer.duration) {
        state.bufferOffset = 0;
      }

      const source = ctx.createBufferSource();
      source.buffer = state.audioBuffer;
      source.playbackRate.value = state.playbackRate;

      const effects = connectAudioEffects(ctx, source, {
        reverbMix: state.reverbMix
      });

      const gain = ctx.createGain();
      gain.gain.value = getEffectiveGain();

      effects.outputNode.connect(gain);
      gain.connect(ctx.destination);

      const startedOffset = state.bufferOffset;
      source.onended = function () {
        if (activeSourceNode === source && state.isPlaying) {
          clearActivePlaybackNodes();
          state.isPlaying = false;
          state.isPaused = false;
          state.bufferOffset = 0;
          updateAudioUi();
          ui.setStatus('¡Temazo terminado! :D ¿Lo ponemos otra vez o lo guardamos en .WAV?', false);
        }
      };

      activeSourceNode = source;
      activeEffectsChain = effects;
      activeGainNode = gain;
      state.lastStartContextTime = ctx.currentTime;
      state.isPlaying = true;
      state.isPaused = false;

      source.start(0, startedOffset);
      playbackTimerId = window.setInterval(updateAudioUi, 200);
      updateAudioUi();
      ui.setStatus('Sonando a ' + state.playbackRate.toFixed(2) + 'x :D', false);
    } catch (err) {
      clearActivePlaybackNodes();
      state.isPlaying = false;
      ui.setStatus('Uy, no pudimos reproducir la canción ahora mismo x_x Prueba darle a Reproducir otra vez o sube otro archivo.', true);
    }
  }

  /* Pausa la reproducción conservando la posición exacta dentro del buffer */
  function pause() {
    const state = window.NC.state;
    const ui = window.NC.ui;
    if (!state.isPlaying) {
      return;
    }
    state.bufferOffset = getCurrentBufferOffset();
    state.isPlaying = false;
    state.isPaused = true;
    clearActivePlaybackNodes();
    updateAudioUi();
    ui.setStatus('Canción en pausa ;)', false);
  }

  /* Detiene la reproducción y vuelve al segundo 0 */
  function stop(silent) {
    const state = window.NC.state;
    const ui = window.NC.ui;
    clearActivePlaybackNodes();
    state.isPlaying = false;
    state.isPaused = false;
    state.bufferOffset = 0;
    updateAudioUi();
    if (!silent && state.audioBuffer) {
      ui.setStatus('Canción detenida y lista desde el principio :D', false);
    }
  }

  /* Cambia la velocidad Nightcore en vivo sin perder la posición actual */
  function setRate(newRate) {
    const state = window.NC.state;
    const clamped = Math.min(1.5, Math.max(1.0, Number(newRate)));
    if (!Number.isFinite(clamped)) {
      return;
    }

    if (state.isPlaying && activeSourceNode && state.audioCtx) {
      const elapsedCtx = Math.max(0, state.audioCtx.currentTime - state.lastStartContextTime);
      state.bufferOffset = Math.min(
        state.audioBuffer ? state.audioBuffer.duration : Infinity,
        state.bufferOffset + elapsedCtx * state.playbackRate
      );
      state.lastStartContextTime = state.audioCtx.currentTime;
      activeSourceNode.playbackRate.value = clamped;
    }

    state.playbackRate = Number(clamped.toFixed(2));
    updateAudioUi();
    if (window.NC.video && typeof window.NC.video.refreshAudioSummary === 'function') {
      window.NC.video.refreshAudioSummary();
    }
  }

  /* Cambia el volumen maestro entre 0 y 100 */
  function setVolume(newVolume) {
    const state = window.NC.state;
    const clamped = Math.min(100, Math.max(0, Number(newVolume)));
    if (!Number.isFinite(clamped)) {
      return;
    }
    state.volume = Math.round(clamped);
    if (activeGainNode) {
      activeGainNode.gain.value = getEffectiveGain();
    }
    updateAudioUi();
  }

  /* Alterna el estado de silencio manteniendo el valor del slider */
  function toggleMute() {
    const state = window.NC.state;
    state.isMuted = !state.isMuted;
    if (activeGainNode) {
      activeGainNode.gain.value = getEffectiveGain();
    }
    updateAudioUi();
  }

  /* Actualiza la mezcla dry/wet de reverberación suave en vivo */
  function setReverbMix(val) {
    const state = window.NC.state;
    const clamped = Math.min(100, Math.max(0, Number(val)));
    if (!Number.isFinite(clamped)) {
      return;
    }
    state.reverbMix = Math.round(clamped);
    if (activeEffectsChain) {
      activeEffectsChain.setReverbMix(state.reverbMix);
    }
    updateAudioUi();
  }

  /* Restaura la reverberación al valor apagado por defecto (0%) */
  function resetAdvancedControls() {
    const state = window.NC.state;
    const ui = window.NC.ui;
    state.reverbMix = 0;

    if (ui.reverbController) {
      ui.reverbController.syncValue(0);
    }
    if (activeEffectsChain) {
      activeEffectsChain.setReverbMix(0);
    }
    updateAudioUi();
    ui.setStatus('Dejamos el eco suave apagado como al principio :D', false);
  }

  /* Cede el hilo de UI para actualizar el progreso y detectar cancelación */
  function yieldToBrowser() {
    return new Promise(function (resolve) {
      if (!document.hidden && typeof window.requestAnimationFrame === 'function') {
        window.requestAnimationFrame(function () {
          resolve();
        });
      } else {
        window.setTimeout(resolve, 16);
      }
    });
  }

  /* Escribe una cadena ASCII en un DataView para construir la cabecera WAV */
  function writeAscii(view, offset, text) {
    for (let i = 0; i < text.length; i += 1) {
      view.setUint8(offset + i, text.charCodeAt(i));
    }
  }

  /* Exporta el AudioBuffer procesado (velocidad y reverb opcional) a .WAV PCM 16-bit */
  async function exportWav() {
    const state = window.NC.state;
    const ui = window.NC.ui;

    if (!state.audioBuffer) {
      ui.setStatus('Primero sube una canción para poder guardarla en .WAV, bro :P', true);
      return;
    }

    let cancelled = false;
    ui.openModal(
      'Guardando tu Nightcore (.WAV)',
      'Paso 1/3: Preparando tu canción...',
      'Alistando todo a velocidad ' + state.playbackRate.toFixed(2) + 'x :D',
      function () {
        cancelled = true;
        ui.failModal('Guardado cancelado', 'Paraste la descarga a tiempo, bro. Todo limpio y sin dramas ;)');
        ui.setStatus('Cancelaste el guardado del .WAV sin problema ;)', false);
      }
    );

    let offlineEffects = null;
    let offlineSource = null;

    try {
      const sourceBuffer = state.audioBuffer;
      const rate = state.playbackRate;
      const channels = Math.min(2, Math.max(1, sourceBuffer.numberOfChannels));
      const sampleRate = sourceBuffer.sampleRate;
      const useReverb = state.reverbMix > 0;
      const tailFrames = useReverb ? Math.ceil(sampleRate * REVERB_IMPULSE_SECONDS) : 0;
      const outFrames = Math.max(1, Math.ceil(sourceBuffer.length / rate) + tailFrames);
      const totalByteLength = 44 + outFrames * channels * 2;

      if (totalByteLength > MAX_WAV_BYTES) {
        throw new Error('¡Esa canción quedaría gigante al guardarla! XDDD Prueba con un tema más corto para que no falle la descarga.');
      }

      const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      if (!OfflineCtx) {
        throw new Error('Tu navegador no permite guardar canciones desde aquí x_x Prueba abriendo la página en Chrome, Edge o Firefox recientes.');
      }

      const offlineCtx = new OfflineCtx(channels, outFrames, sampleRate);
      offlineSource = offlineCtx.createBufferSource();
      offlineSource.buffer = sourceBuffer;
      offlineSource.playbackRate.value = rate;

      if (useReverb) {
        offlineEffects = connectAudioEffects(offlineCtx, offlineSource, {
          reverbMix: state.reverbMix
        });
        offlineEffects.outputNode.connect(offlineCtx.destination);
      } else {
        offlineSource.connect(offlineCtx.destination);
      }

      offlineSource.start(0);

      ui.updateModal(
        'Paso 2/3: Aplicando el toque Nightcore...',
        25,
        'Acelerando tu temazo a ' + rate.toFixed(2) + 'x' + (useReverb ? ' con ese toquecito de eco suave' : '') + ' :3'
      );
      await yieldToBrowser();
      if (cancelled) {
        return;
      }

      const renderedBuffer = await offlineCtx.startRendering();
      if (cancelled) {
        return;
      }

      if (offlineEffects) {
        offlineEffects.dispose();
        offlineEffects = null;
      }

      ui.updateModal('Paso 3/3: Armando tu archivo .WAV...', 50, 'Ya casi está listo para bajar a tu PC...');
      const finalFrames = renderedBuffer.length;
      const finalDataBytes = finalFrames * channels * 2;
      const wavBuffer = new ArrayBuffer(44 + finalDataBytes);
      const view = new DataView(wavBuffer);

      writeAscii(view, 0, 'RIFF');
      view.setUint32(4, 36 + finalDataBytes, true);
      writeAscii(view, 8, 'WAVE');
      writeAscii(view, 12, 'fmt ');
      view.setUint32(16, 16, true);
      view.setUint16(20, 1, true);
      view.setUint16(22, channels, true);
      view.setUint32(24, sampleRate, true);
      view.setUint32(28, sampleRate * channels * 2, true);
      view.setUint16(32, channels * 2, true);
      view.setUint16(34, 16, true);
      writeAscii(view, 36, 'data');
      view.setUint32(40, finalDataBytes, true);

      const channelData = [];
      for (let ch = 0; ch < channels; ch += 1) {
        channelData.push(renderedBuffer.getChannelData(ch));
      }

      const chunkSize = 262144;
      let byteOffset = 44;

      for (let start = 0; start < finalFrames; start += chunkSize) {
        if (cancelled) {
          return;
        }
        const end = Math.min(finalFrames, start + chunkSize);
        for (let i = start; i < end; i += 1) {
          for (let ch = 0; ch < channels; ch += 1) {
            const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
            const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
            view.setInt16(byteOffset, intSample, true);
            byteOffset += 2;
          }
        }
        const pct = 50 + Math.round((end / finalFrames) * 50);
        ui.updateModal('Paso 3/3: Armando tu archivo .WAV...', pct, 'Dejando tu canción lista (' + pct + '%)... ¡aguanta un toque!');
        await yieldToBrowser();
      }

      if (cancelled) {
        return;
      }

      const wavBlob = new Blob([wavBuffer], { type: 'audio/wav' });
      const rawName = document.getElementById('wavFileNameInput') ? document.getElementById('wavFileNameInput').value : '';
      const cleanName = ui.sanitizeFileName(rawName, 'nightcore - mi cancion') + '.wav';
      const downloadUrl = URL.createObjectURL(wavBlob);

      window.NC.resources.registerTempObjectUrl(downloadUrl, 15000);

      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = cleanName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);

      ui.finishModal('¡Listo crack! \\(^o^)/', 'Tu canción "' + cleanName + '" ya se está descargando. ¡A disfrutar ese temazo! :D');
      ui.setStatus('¡Temazo "' + cleanName + '" descargado con éxito! :D', false);
    } catch (err) {
      if (!cancelled) {
        const friendlyErr = err && err.message ? err.message : 'Algo salió mal mientras armábamos la canción. Prueba con otra pista o vuelve a intentarlo.';
        ui.failModal('Uy, no se pudo guardar x_x', friendlyErr);
        ui.setStatus('No pudimos guardar el .WAV x_x ' + friendlyErr, true);
      }
    } finally {
      if (offlineEffects) {
        offlineEffects.dispose();
        offlineEffects = null;
      }
      if (offlineSource) {
        try {
          offlineSource.disconnect();
        } catch (err) {
          console.warn('Offline source ya desconectado:', err);
        }
        offlineSource = null;
      }
    }
  }

  window.NC.audio = {
    ensureAudioContext: ensureAudioContext,
    validateAndDecodeAudioFile: validateAndDecodeAudioFile,
    connectAudioEffects: connectAudioEffects,
    loadAudioFile: loadAudioFile,
    restoreSuggestedWavName: restoreSuggestedWavName,
    play: play,
    pause: pause,
    stop: stop,
    setRate: setRate,
    setVolume: setVolume,
    toggleMute: toggleMute,
    setReverbMix: setReverbMix,
    resetAdvancedControls: resetAdvancedControls,
    exportWav: exportWav,
    updateAudioUi: updateAudioUi
  };
})();
