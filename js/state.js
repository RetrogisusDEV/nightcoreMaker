/* Contenedor global único del prototipo y estado compartido */
window.NC = window.NC || {};

window.NC.state = {
  activeTab: 'audio',
  focusedWindow: 'audio',
  zCounter: 20,
  windows: {
    audio: { minimized: false, expanded: false, x: 18, y: 16, width: 720, savedBounds: null },
    video: { minimized: true, expanded: false, x: 64, y: 52, width: 740, savedBounds: null }
  },
  audioCtx: null,
  audioBuffer: null,
  audioFileName: '',
  playbackRate: 1.0,
  rateMode: 'steps',
  volume: 100,
  volumeMode: 'steps',
  isMuted: false,
  isPlaying: false,
  isPaused: false,
  bufferOffset: 0,
  lastStartContextTime: 0,
  wavNameEdited: false,
  reverbMix: 0,
  reverbMode: 'steps',
  whQuery: 'retro',
  whCategories: '010',
  whPurity: '100',
  whSorting: 'relevance',
  whSeed: '',
  whUiPage: 1,
  whTotalItems: 0,
  whApiCache: new Map(),
  selectedImage: null,
  selectedImageLabel: 'Ninguna',
  canvasTainted: false,
  localImageUrl: null,
  videoAudioMode: 'reuse',
  videoUseTab1Rate: true,
  videoCustomBuffer: null,
  videoCustomName: '',
  videoQuality: '720p',
  videoNameEdited: false,
  videoBarCount: 32,
  videoBarCountMode: 'steps',
  videoTitleFont: 'trebuchet',
  videoTitleColor: '#ffffff',
  videoVizStyle: 'bars',
  videoBeatPulse: true,
  videoRetroScanlines: false,
  videoRetroGlow: false,
  videoFxIntensity: 100,
  videoFxMode: 'steps',
  videoBrightness: 100,
  videoBrightnessMode: 'steps',
  videoContrast: 100,
  videoContrastMode: 'steps',
  videoVignette: 0,
  videoVignetteMode: 'steps',
  videoPreferredMime: 'auto',
  isVideoPreviewing: false,
  isRecordingVideo: false
};

/* Conjunto de URLs temporales activas para limpieza controlada */
const trackedObjectUrls = new Set();

/* Revoca un ObjectURL de forma segura y lo saca del registro */
function revokeUrlSafe(url) {
  if (!url) {
    return;
  }
  trackedObjectUrls.delete(url);
  try {
    URL.revokeObjectURL(url);
  } catch (err) {
    console.warn('No se pudo liberar ObjectURL:', err);
  }
}

/* Registra un ObjectURL temporal y opcionalmente programa su liberación diferida */
function registerTempObjectUrl(url, revokeDelayMs) {
  if (!url) {
    return;
  }
  trackedObjectUrls.add(url);
  if (typeof revokeDelayMs === 'number' && revokeDelayMs > 0) {
    window.setTimeout(function () {
      revokeUrlSafe(url);
    }, revokeDelayMs);
  }
}

/* Limpia todas las URLs temporales, reproducción y streams al salir de la página */
function cleanupAllResources() {
  if (window.NC.audio && typeof window.NC.audio.stop === 'function') {
    window.NC.audio.stop(true);
  }
  if (window.NC.video && typeof window.NC.video.stopPreview === 'function') {
    window.NC.video.stopPreview();
  }
  const urls = Array.from(trackedObjectUrls);
  for (let i = 0; i < urls.length; i += 1) {
    revokeUrlSafe(urls[i]);
  }
  if (window.NC.state.localImageUrl) {
    revokeUrlSafe(window.NC.state.localImageUrl);
    window.NC.state.localImageUrl = null;
  }
}

window.NC.resources = {
  revokeUrlSafe: revokeUrlSafe,
  registerTempObjectUrl: registerTempObjectUrl,
  cleanupAllResources: cleanupAllResources
};

window.addEventListener('beforeunload', cleanupAllResources);
