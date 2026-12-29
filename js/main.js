import { OUT_W, PALETTES } from './config.js';
import { dom, state, ctx } from './state.js';
import {
  drawCover, applyCyanotypeGrade, renderGlitch, renderBlob,
  renderDiff, renderAscii, drawHudOverlay, drawUiOverlay
} from './effects.js';
import {
  getAudioBands, toggleCamera, switchCamera, handleVideoFile,
  toggleRecord, toggleTorch, takeSnapshot, setZoomLevel
} from './media.js';
import { initPresets, loadPreset } from './presets.js';
import { initTour } from './tour.js';

const MODE_UI = {
  blob: { thresh: 'UMBRAL', area: 'TAMAÑO' },
  glitch: { thresh: 'UMBRAL', area: 'CORTE' },
  diff: { thresh: 'SENSIB.', area: 'ESTELA' },
  ascii: { thresh: 'UMBRAL', area: 'ESCALA' }
};

let wakeLock = null;

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (!wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch {}
}

function releaseWakeLock() {
  if (wakeLock) {
    wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.isCameraRunning) {
    requestWakeLock();
  }
});

function haptic(ms = 12) {
  if (navigator.vibrate) navigator.vibrate(ms);
}

function triggerSnapFlash() {
  const flash = document.getElementById('snapFlash');
  if (!flash) return;
  flash.classList.add('is-active');
  requestAnimationFrame(() => {
    setTimeout(() => flash.classList.remove('is-active'), 40);
  });
}

function syncSliderTrack(input) {
  const min = Number(input.min || 0);
  const max = Number(input.max || 100);
  const val = Number(input.value);
  const pct = max > min ? ((val - min) / (max - min)) * 100 : 0;
  input.style.setProperty('--pct', `${pct}%`);
}

function updatePaletteUI(showToast = false) {
  const pal = PALETTES[state.paletteIndex];
  dom.paletteName.textContent = pal.name;
  dom.paletteDot.style.background = pal.fg;
  if (dom.standbyDot) dom.standbyDot.style.background = pal.fg;
  if (showToast && dom.paletteToast) {
    dom.paletteToastDot.style.background = pal.fg;
    dom.paletteToastName.textContent = pal.name;
    dom.paletteToast.classList.add('is-visible');
    clearTimeout(state.paletteToastTimer);
    state.paletteToastTimer = setTimeout(() => {
      dom.paletteToast.classList.remove('is-visible');
    }, 900);
  }
}

function setMode(nextMode) {
  state.mode = nextMode;
  state.trackedBlobs = [];
  state.prevLuma = null;
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    const active = btn.dataset.mode === nextMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });
  const cfg = MODE_UI[nextMode];
  if (cfg) {
    dom.threshLabel.textContent = cfg.thresh;
    dom.areaLabel.textContent = cfg.area;
  }
  dom.blobSubToggles.hidden = nextMode !== 'blob';
  dom.glitchSubToggles.hidden = nextMode !== 'glitch';
  dom.diffSubToggles.hidden = nextMode !== 'diff';
  dom.asciiSubToggles.hidden = nextMode !== 'ascii';
  const showBlobCount = nextMode === 'blob' && state.isCameraRunning;
  dom.telemetrySep.hidden = !showBlobCount;
  dom.blobCountEl.hidden = !showBlobCount;
}

function renderLoop(now) {
  state.rafId = requestAnimationFrame(renderLoop);
  if (!state.isCameraRunning && !state.isFileSource) return;

  state.frameCount++;
  if (now - state.lastFpsTime >= 1000) {
    state.currentFps = state.frameCount;
    dom.fpsCounter.textContent = `${String(state.currentFps).padStart(2, '0')} FPS`;
    state.frameCount = 0;
    state.lastFpsTime = now;
  }

  const shouldAnalyze = (state.frameCount % 2 === 0);
  const b = getAudioBands();
  const pal = PALETTES[state.paletteIndex];
  const baseThresh = Number(dom.thresh.value);
  const baseParam = Number(dom.minArea.value);
  const blendAlpha = Number(dom.blend.value) / 100;
  const effectiveInvert = state.invertLuma;
  const isCyan = pal.name === 'CYAN';

  if (state.mode === 'blob') {
    renderBlob(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze);
  } else if (state.mode === 'glitch') {
    renderGlitch(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan);
  } else if (state.mode === 'diff') {
    renderDiff(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan, shouldAnalyze);
  } else if (state.mode === 'ascii') {
    renderAscii(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze);
  } else {
    drawCover(ctx, OUT_W, state.OUT_H, effectiveInvert);
    if (isCyan) applyCyanotypeGrade(ctx);
  }

  if (dom.showHud.checked) drawHudOverlay(ctx, b, pal);
  if (dom.uiToggle.checked) drawUiOverlay(ctx, baseThresh, baseParam, pal);
}

function initZoomDial() {
  const zoomPills = document.getElementById('zoomPills');
  const zoomDial = document.getElementById('zoomDial');
  const zoomDialVal = document.getElementById('zoomDialVal');
  const zoomDialTrack = document.getElementById('zoomDialTrack');
  if (!zoomPills || !zoomDial || !zoomDialVal || !zoomDialTrack) return;

  let pressTimer = null;
  let dialActive = false;
  let startX = 0;
  let startZoom = 1;
  const MIN_ZOOM = 1;
  const MAX_ZOOM = 3;
  const PX_PER_ZOOM = 110;

  function updateDialUI(z) {
    zoomDialVal.textContent = `${z.toFixed(1)}x`;
    const offset = -((z - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 240;
    zoomDialTrack.style.transform = `translate(${offset}px, -50%)`;
  }

  zoomPills.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
    startZoom = state.zoomLevel || 1;
    dialActive = false;
    zoomPills.setPointerCapture(e.pointerId);
    pressTimer = setTimeout(() => {
      dialActive = true;
      zoomDial.hidden = false;
      updateDialUI(startZoom);
      haptic(14);
    }, 180);
  });

  zoomPills.addEventListener('pointermove', (e) => {
    if (!dialActive) return;
    const dx = startX - e.clientX;
    const next = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, startZoom + dx / PX_PER_ZOOM));
    const rounded = Math.round(next * 10) / 10;
    if (rounded !== state.zoomLevel) {
      setZoomLevel(rounded);
      updateDialUI(rounded);
    }
  });

  function endGesture() {
    clearTimeout(pressTimer);
    pressTimer = null;
    if (dialActive) {
      dialActive = false;
      setTimeout(() => { zoomDial.hidden = true; }, 160);
    }
  }

  zoomPills.addEventListener('pointerup', endGesture);
  zoomPills.addEventListener('pointercancel', endGesture);
}

function bindEvents() {
  document.querySelectorAll('.mode-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(8);
      setMode(btn.dataset.mode);
    });
  });

  [dom.thresh, dom.minArea, dom.blend].forEach((input) => {
    syncSliderTrack(input);
    input.addEventListener('input', () => {
      dom[`${input.id}Val`].textContent = input.value;
      syncSliderTrack(input);
    });
  });

  [
    [dom.threshLabelWrap, dom.thresh],
    [dom.areaLabelWrap, dom.minArea],
    [dom.blendLabelWrap, dom.blend]
  ].forEach(([wrap, input]) => {
    if (!wrap) return;
    wrap.addEventListener('dblclick', () => {
      input.value = input.dataset.default;
      dom[`${input.id}Val`].textContent = input.value;
      syncSliderTrack(input);
      haptic(10);
    });
  });

  dom.camBtn.addEventListener('click', async () => {
    haptic(12);
    await toggleCamera();
    if (state.isCameraRunning) requestWakeLock();
    else releaseWakeLock();
  });

  dom.switchBtn.addEventListener('click', () => {
    haptic(12);
    state.trackedBlobs = [];
    switchCamera();
  });

  dom.videoInput.addEventListener('change', (e) => handleVideoFile(e));
  dom.recBtn.addEventListener('click', () => { haptic(18); toggleRecord(); });
  dom.floatingRecBtn.addEventListener('click', () => { haptic(18); toggleRecord(); });
  dom.torchBtn.addEventListener('click', () => { haptic(10); toggleTorch(); });
  dom.floatingTorchBtn.addEventListener('click', () => { haptic(10); toggleTorch(); });

  dom.snapBtn.addEventListener('click', () => {
    triggerSnapFlash();
    haptic(24);
    takeSnapshot();
  });

  dom.invBtn.addEventListener('click', () => {
    haptic(10);
    state.invertLuma = !state.invertLuma;
    state.trackedBlobs = [];
    dom.invBtn.classList.toggle('is-active', state.invertLuma);
    dom.invBtn.setAttribute('aria-pressed', String(state.invertLuma));
  });

  dom.paletteBtn.addEventListener('click', () => {
    haptic(8);
    state.paletteIndex = (state.paletteIndex + 1) % PALETTES.length;
    updatePaletteUI(true);
  });

  dom.collapseBtn.addEventListener('click', () => {
    haptic(8);
    const collapsed = dom.controlPanel.classList.toggle('is-collapsed');
    dom.collapseBtn.textContent = collapsed ? 'SHOW' : 'HIDE';
    dom.collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    dom.floatingControls.hidden = !collapsed || !state.isCameraRunning;
    dom.zoomWrap.classList.toggle('is-lifted', collapsed);
  });

  let touchStartX = 0;
  dom.canvasFrame.addEventListener('touchstart', (e) => {
    if (e.touches.length === 1) touchStartX = e.touches[0].clientX;
  }, { passive: true });

  dom.canvasFrame.addEventListener('touchend', (e) => {
    if (e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(dx) > 48) {
      haptic(8);
      state.paletteIndex = (state.paletteIndex + (dx < 0 ? 1 : -1) + PALETTES.length) % PALETTES.length;
      updatePaletteUI(true);
    }
  }, { passive: true });

  initZoomDial();
}

updatePaletteUI(false);
setMode('blob');
initPresets(loadPreset);
initTour();
bindEvents();
state.lastFpsTime = performance.now();
renderLoop(state.lastFpsTime);
