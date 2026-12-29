import { OUT_W, ANALYZE_EVERY, MODE_CONFIG, PALETTE_KEYS, PALETTES, rebuildPaletteLut } from './config.js';
import {
  dom, state, ctx, recCanvas, recCtx, fxCanvas, procCanvas, procCtx,
  haptic, showToast, updateSliderFill, updateTelemetryVisibility, syncMicroUI
} from './state.js';
import {
  drawCover, applyCyanotypeGrade, renderGlitch, renderBlob,
  renderDiff, renderAscii, drawHudOverlay, drawUiOverlay
} from './effects.js';
import {
  updateAudioBands, enableAudio, disableAudio, stopStream,
  toggleTorch, startCamera, takeSnap, toggleRecording
} from './media.js';
import { initPresets } from './presets.js';
import { initTour } from './tour.js';

let fpsLastTime = performance.now();
let fpsFrames = 0;

function triggerSnapFlash() {
  const flash = document.getElementById('snapFlash');
  if (!flash) return;
  flash.classList.add('is-active');
  requestAnimationFrame(() => {
    setTimeout(() => flash.classList.remove('is-active'), 40);
  });
}

function resizeBuffers() {
  const is3x4 = state.aspectMode === '3:4';
  state.OUT_H = is3x4 ? 1440 : 1920;
  state.PROC_W = 96;
  state.PROC_H = is3x4 ? 128 : 170;

  dom.canvas.width = recCanvas.width = fxCanvas.width = OUT_W;
  dom.canvas.height = recCanvas.height = fxCanvas.height = state.OUT_H;
  procCanvas.width = state.PROC_W;
  procCanvas.height = state.PROC_H;

  const len = state.PROC_W * state.PROC_H;
  state.trailBuffer = new Float32Array(len);
  state.diffImgData = procCtx.createImageData(state.PROC_W, state.PROC_H);
  state.blobMask = new Uint8Array(len);
  state.blobVisited = new Uint8Array(len);
  state.prevLuma = null;
  state.trackedBlobs = [];
}

function applyModeConfig(nextMode) {
  state.mode = nextMode;
  state.trackedBlobs = [];
  state.prevLuma = null;

  dom.modeBtns.forEach((btn) => {
    const active = btn.dataset.mode === nextMode;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
  });

  const cfg = MODE_CONFIG[nextMode] || MODE_CONFIG.blob;
  dom.threshLabel.textContent = cfg.p1;
  dom.areaLabel.textContent = cfg.p2;
  dom.blobSubToggles.hidden = !cfg.usesBlobToggles;
  dom.glitchSubToggles.hidden = nextMode !== 'glitch';
  dom.diffSubToggles.hidden = nextMode !== 'diff';
  dom.asciiSubToggles.hidden = nextMode !== 'ascii';
  updateTelemetryVisibility();
}

function setPalette(nextIdx, withToast = true) {
  state.paletteIdx = (nextIdx + PALETTE_KEYS.length) % PALETTE_KEYS.length;
  state.paletteKey = PALETTE_KEYS[state.paletteIdx];
  const pal = PALETTES[state.paletteKey];
  dom.paletteName.textContent = pal.name;
  dom.paletteDot.style.background = dom.standbyDot.style.background = pal.fg;
  rebuildPaletteLut(pal);
  if (withToast) showToast(pal.name, pal.fg);
}

function renderLoop() {
  state.animationId = requestAnimationFrame(renderLoop);
  if (dom.video.readyState < 2 || !dom.video.videoWidth) return;

  const now = performance.now();
  fpsFrames++;
  if (now - fpsLastTime >= 1000) {
    state.currentFps = fpsFrames;
    dom.fpsCounter.textContent = `${String(state.currentFps).padStart(2, '0')} FPS`;
    fpsFrames = 0;
    fpsLastTime = now;
  }

  state.frameCounter++;
  const shouldAnalyze = state.frameCounter % ANALYZE_EVERY === 0;
  const b = updateAudioBands();
  const pal = PALETTES[state.paletteKey];
  const baseThresh = parseInt(dom.threshInput.value, 10);
  const baseParam = parseInt(dom.minAreaInput.value, 10);
  const blendAlpha = parseInt(dom.blendInput.value, 10) / 100;
  const effectiveInvert = state.invertLuma;
  const isCyan = state.paletteKey === 'cyan';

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

  if (state.isRecording) {
    recCtx.drawImage(dom.canvas, 0, 0, OUT_W, state.OUT_H);
    if (dom.uiToggle.checked) drawUiOverlay(recCtx, baseThresh, baseParam, pal);
  }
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

  const updatePillsUI = (z) => {
    const label = Number.isInteger(z) ? `${z}x` : `${z.toFixed(1)}x`;
    const isOne = z < 2;
    dom.zoom1Btn.classList.toggle('is-active', isOne);
    dom.zoom2Btn.classList.toggle('is-active', !isOne);
    dom.zoom1Btn.textContent = isOne ? label : '1x';
    dom.zoom2Btn.textContent = !isOne ? label : '2x';
  };

  const updateDialUI = (z) => {
    zoomDialVal.textContent = `${z.toFixed(1)}x`;
    const offset = -((z - MIN_ZOOM) / (MAX_ZOOM - MIN_ZOOM)) * 240;
    zoomDialTrack.style.transform = `translate(${offset}px, -50%)`;
  };

  [dom.zoom1Btn, dom.zoom2Btn].forEach((btn) => {
    btn.addEventListener('click', () => {
      if (dialActive) return;
      state.usingWideLens = false;
      state.zoomLevel = Number(btn.dataset.zoom);
      updatePillsUI(state.zoomLevel);
      haptic(8);
    });
  });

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
      state.zoomLevel = rounded;
      updateDialUI(rounded);
      updatePillsUI(rounded);
    }
  });

  const endGesture = () => {
    clearTimeout(pressTimer);
    pressTimer = null;
    if (dialActive) {
      setTimeout(() => {
        dialActive = false;
        zoomDial.hidden = true;
      }, 160);
    }
  };

  zoomPills.addEventListener('pointerup', endGesture);
  zoomPills.addEventListener('pointercancel', endGesture);
}

function bindEvents() {
  dom.modeBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      haptic(8);
      applyModeConfig(btn.dataset.mode);
    });
  });

  const sliders = [
    [dom.threshInput, dom.threshVal],
    [dom.minAreaInput, dom.areaVal],
    [dom.blendInput, dom.blendVal]
  ];
  sliders.forEach(([input, valEl]) => {
    updateSliderFill(input);
    input.addEventListener('input', () => {
      valEl.textContent = input.value;
      updateSliderFill(input);
    });
  });

  [
    [dom.threshLabelWrap, dom.threshInput, dom.threshVal],
    [dom.areaLabelWrap, dom.minAreaInput, dom.areaVal],
    [dom.blendLabelWrap, dom.blendInput, dom.blendVal]
  ].forEach(([wrap, input, valEl]) => {
    if (!wrap) return;
    wrap.addEventListener('dblclick', () => {
      input.value = input.dataset.default;
      valEl.textContent = input.value;
      updateSliderFill(input);
      haptic(10);
    });
  });

  dom.showMicro.addEventListener('change', () => {
    syncMicroUI();
    state.trackedBlobs = [];
  });

  dom.audioToggle.addEventListener('change', () => {
    if (dom.audioToggle.checked) enableAudio();
    else disableAudio();
  });

  dom.aspectBtn.addEventListener('click', () => {
    if (state.isRecording) return;
    state.aspectMode = state.aspectMode === '9:16' ? '3:4' : '9:16';
    dom.aspectBtn.textContent = state.aspectMode;
    dom.canvasFrame.classList.toggle('is-3x4', state.aspectMode === '3:4');
    resizeBuffers();
    haptic(10);
  });

  dom.camBtn.addEventListener('click', () => {
    haptic(12);
    if (state.currentStream) {
      stopStream();
      dom.camBtn.classList.add('is-standby');
      dom.standbyHint.hidden = false;
      dom.zoomWrap.hidden = true;
      dom.recBtn.disabled = dom.floatingRecBtn.disabled = dom.snapBtn.disabled = true;
    } else {
      startCamera(renderLoop);
    }
  });

  dom.switchBtn.addEventListener('click', () => {
    haptic(12);
    state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
    state.usingWideLens = false;
    state.trackedBlobs = [];
    if (state.currentStream) startCamera(renderLoop);
  });

  dom.videoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    stopStream();
    if (state.currentFileUrl) URL.revokeObjectURL(state.currentFileUrl);
    state.currentFileUrl = URL.createObjectURL(file);
    state.isFileSource = true;
    dom.video.srcObject = null;
    dom.video.src = state.currentFileUrl;
    dom.video.play().catch(() => {});
    dom.standbyHint.hidden = true;
    dom.zoomWrap.hidden = true;
    dom.playPauseBtn.hidden = false;
    dom.playPauseBtn.textContent = 'PAUSE';
    dom.recBtn.disabled = dom.floatingRecBtn.disabled = dom.snapBtn.disabled = false;
    renderLoop();
  });

  dom.playPauseBtn.addEventListener('click', () => {
    if (dom.video.paused) {
      dom.video.play().catch(() => {});
      dom.playPauseBtn.textContent = 'PAUSE';
    } else {
      dom.video.pause();
      dom.playPauseBtn.textContent = 'PLAY';
    }
  });

  dom.recBtn.addEventListener('click', toggleRecording);
  dom.floatingRecBtn.addEventListener('click', toggleRecording);
  dom.torchBtn.addEventListener('click', () => { haptic(10); toggleTorch(); });
  dom.floatingTorchBtn.addEventListener('click', () => { haptic(10); toggleTorch(); });

  dom.snapBtn.addEventListener('click', () => {
    triggerSnapFlash();
    takeSnap();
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
    setPalette(state.paletteIdx + 1, true);
  });

  dom.collapseBtn.addEventListener('click', () => {
    haptic(8);
    const collapsed = dom.controlPanel.classList.toggle('is-collapsed');
    dom.collapseBtn.textContent = collapsed ? 'SHOW' : 'HIDE';
    dom.collapseBtn.setAttribute('aria-expanded', String(!collapsed));
    dom.floatingControls.hidden = !collapsed || (!state.currentStream && !state.isFileSource);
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
      setPalette(state.paletteIdx + (dx < 0 ? 1 : -1), true);
    }
  }, { passive: true });

  initZoomDial();
}

resizeBuffers();
setPalette(0, false);
applyModeConfig('blob');
syncMicroUI();
initPresets(applyModeConfig);
initTour();
bindEvents();
startCamera(renderLoop);
