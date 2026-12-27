import { OUT_W, ANALYZE_EVERY, MODE_CONFIG, PALETTE_KEYS, PALETTES, rebuildPaletteLut } from './config.js';
import {
  dom, state, ctx, recCanvas, recCtx, fxCanvas, procCanvas, procCtx,
  haptic, showToast, hideError, updateSliderFill, updateTelemetryVisibility, syncMicroUI
} from './state.js';
import {
  drawCover, applyCyanotypeGrade, renderGlitch, renderBlob,
  renderDiff, renderAscii, drawHudOverlay, drawUiOverlay
} from './effects.js';
import {
  updateAudioBands, enableAudio, disableAudio, stopStream,
  toggleTorch, startCamera, bindZoomControls, takeSnap, toggleRecording
} from './media.js';
import { initPresets } from './presets.js';
import { initTour } from './tour.js';

let lastTime = performance.now();
let frames = 0;

function applyProcDimensions() {
  const useMicroGrid = state.mode === 'blob' && dom.showMicro.checked;
  const nextW = useMicroGrid ? 128 : 96;
  const nextH = state.aspectMode === '9:16'
    ? (useMicroGrid ? 226 : 170)
    : (useMicroGrid ? 170 : 128);
  if (nextW === state.PROC_W && nextH === state.PROC_H && procCanvas.width === nextW && procCanvas.height === nextH) return;

  state.PROC_W = nextW;
  state.PROC_H = nextH;
  procCanvas.width = nextW;
  procCanvas.height = nextH;
  const len = nextW * nextH;
  state.trailBuffer = new Float32Array(len);
  state.diffImgData = procCtx.createImageData(nextW, nextH);
  state.blobMask = new Uint8Array(len);
  state.blobVisited = new Uint8Array(len);
  state.prevLuma = null;
}

function applyCanvasDimensions() {
  state.OUT_H = state.aspectMode === '9:16' ? 1920 : 1440;
  dom.canvas.width = OUT_W; dom.canvas.height = state.OUT_H;
  recCanvas.width = OUT_W; recCanvas.height = state.OUT_H;
  fxCanvas.width = OUT_W; fxCanvas.height = state.OUT_H;
  applyProcDimensions();
  state.trackedBlobs = [];
  dom.canvasFrame.classList.toggle('is-3x4', state.aspectMode === '3:4');
  dom.aspectBtn.textContent = state.aspectMode;
}

function applyModeConfig(nextMode) {
  const cfg = MODE_CONFIG[nextMode || 'clean'];
  dom.threshLabel.textContent = cfg.p1;
  dom.areaLabel.textContent = cfg.p2;
  dom.blobSubToggles.hidden = !cfg.usesBlobToggles;
  dom.glitchSubToggles.hidden = nextMode !== 'glitch';
  dom.diffSubToggles.hidden = nextMode !== 'diff';
  dom.asciiSubToggles.hidden = nextMode !== 'ascii';
  dom.slidersWrap.classList.toggle('is-inactive', nextMode === null);
  applyProcDimensions();
  updateTelemetryVisibility();
}

function setPaletteByStep(step) {
  const total = PALETTE_KEYS.length;
  state.paletteIdx = (state.paletteIdx + step + total) % total;
  state.paletteKey = PALETTE_KEYS[state.paletteIdx];
  const pal = PALETTES[state.paletteKey];
  dom.paletteName.textContent = pal.name;
  dom.paletteDot.style.background = dom.standbyDot.style.background = pal.fg;
  rebuildPaletteLut(pal);
  for (const tb of state.trackedBlobs) tb.snap = null;
  haptic(12);
  showToast(pal.name, pal.fg);
}

function loop() {
  if (dom.video.readyState >= 2 && dom.video.videoWidth > 0 && dom.video.videoHeight > 0) {
    const baseThresh = parseInt(dom.threshInput.value, 10);
    const baseParam = parseInt(dom.minAreaInput.value, 10);
    const blendAlpha = parseInt(dom.blendInput.value, 10) / 100;
    const b = dom.audioToggle.checked ? updateAudioBands() : { low: 0, mid: 0, high: 0 };
    const pal = PALETTES[state.paletteKey];
    const isCyan = state.paletteKey === 'cyan';
    const shouldAnalyze = (state.frameCounter % ANALYZE_EVERY === 0);
    state.frameCounter++;

    const bassInvertPulse = dom.audioToggle.checked && b.low > 0.78;
    const effectiveInvert = bassInvertPulse ? !state.invertLuma : state.invertLuma;

    if (state.mode === null) {
      drawCover(ctx, OUT_W, state.OUT_H, effectiveInvert);
      if (isCyan) applyCyanotypeGrade(ctx);
    } else if (state.mode === 'glitch') {
      renderGlitch(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan);
    } else if (state.mode === 'blob') {
      renderBlob(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze);
    } else if (state.mode === 'diff') {
      renderDiff(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan, shouldAnalyze);
    } else if (state.mode === 'ascii') {
      renderAscii(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze);
    }

    if (dom.showHud.checked) drawHudOverlay(ctx, b, pal);
    if (state.isRecording) {
      recCtx.drawImage(dom.canvas, 0, 0, OUT_W, state.OUT_H);
      if (dom.uiToggle.checked) drawUiOverlay(recCtx, baseThresh, baseParam, pal);
    }

    frames++;
    const now = performance.now();
    if (now - lastTime >= 500) {
      state.currentFps = Math.round((frames * 1000) / (now - lastTime));
      dom.fpsCounter.textContent = `${String(state.currentFps).padStart(2, '0')} FPS`;
      frames = 0;
      lastTime = now;
    }
  }
  state.animationId = requestAnimationFrame(loop);
}

// Eventos
dom.paletteDot.style.background = dom.standbyDot.style.background = PALETTES[state.paletteKey].fg;
dom.camBtn.classList.add('is-standby');
applyCanvasDimensions();
syncMicroUI();
applyModeConfig(state.mode);
const updateZoomButtonsUI = bindZoomControls(loop);
initPresets(applyModeConfig);
initTour();

dom.showMicro.addEventListener('change', () => {
  syncMicroUI();
  applyProcDimensions();
  state.trackedBlobs = [];
});

dom.aspectBtn.addEventListener('click', () => {
  if (state.isRecording) return;
  state.aspectMode = state.aspectMode === '9:16' ? '3:4' : '9:16';
  haptic(10);
  applyCanvasDimensions();
});

dom.invBtn.addEventListener('click', () => {
  state.invertLuma = !state.invertLuma;
  state.prevLuma = null;
  haptic(10);
  dom.invBtn.classList.toggle('is-active', state.invertLuma);
  dom.invBtn.setAttribute('aria-pressed', String(state.invertLuma));
});

dom.collapseBtn.addEventListener('click', () => {
  const collapsed = dom.controlPanel.classList.toggle('is-collapsed');
  dom.collapseBtn.textContent = collapsed ? 'SHOW' : 'HIDE';
  dom.collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  dom.floatingControls.hidden = !collapsed;
  dom.zoomWrap.classList.toggle('is-lifted', collapsed);
  dom.floatingRecBtn.disabled = dom.recBtn.disabled;
  dom.floatingTorchBtn.disabled = dom.torchBtn.disabled;
});

dom.modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.mode;
    state.mode = state.mode === target ? null : target;
    dom.modeBtns.forEach(b => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    haptic(10);
    applyModeConfig(state.mode);
    if (state.mode === 'diff') { state.trailBuffer.fill(0); state.prevLuma = null; }
  });
});

dom.threshInput.oninput = () => { dom.threshVal.textContent = dom.threshInput.value; updateSliderFill(dom.threshInput); };
dom.minAreaInput.oninput = () => { dom.areaVal.textContent = dom.minAreaInput.value; updateSliderFill(dom.minAreaInput); };
dom.blendInput.oninput = () => { dom.blendVal.textContent = dom.blendInput.value; updateSliderFill(dom.blendInput); };
updateSliderFill(dom.threshInput);
updateSliderFill(dom.minAreaInput);
updateSliderFill(dom.blendInput);

function bindSliderReset(labelEl, inputEl, valEl) {
  let lastTap = 0;
  labelEl.addEventListener('click', () => {
    const now = performance.now();
    if (now - lastTap < 320) {
      inputEl.value = inputEl.dataset.default;
      valEl.textContent = inputEl.value;
      updateSliderFill(inputEl);
      haptic(10);
    }
    lastTap = now;
  });
}
bindSliderReset(dom.threshLabelWrap, dom.threshInput, dom.threshVal);
bindSliderReset(dom.areaLabelWrap, dom.minAreaInput, dom.areaVal);
bindSliderReset(dom.blendLabelWrap, dom.blendInput, dom.blendVal);

dom.paletteBtn.addEventListener('click', () => setPaletteByStep(1));
dom.audioToggle.addEventListener('change', () => (dom.audioToggle.checked ? enableAudio() : disableAudio()));
dom.torchBtn.addEventListener('click', toggleTorch);
dom.floatingTorchBtn.addEventListener('click', toggleTorch);
dom.camBtn.addEventListener('click', () => { state.usingWideLens = false; startCamera(loop); });
dom.switchBtn.addEventListener('click', () => {
  state.facingMode = state.facingMode === 'environment' ? 'user' : 'environment';
  state.usingWideLens = false;
  state.zoomLevel = 1;
  updateZoomButtonsUI();
  startCamera(loop);
});
dom.snapBtn.addEventListener('click', takeSnap);
dom.recBtn.addEventListener('click', toggleRecording);
dom.floatingRecBtn.addEventListener('click', toggleRecording);

dom.videoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  hideError();
  stopStream();
  if (state.currentFileUrl) { URL.revokeObjectURL(state.currentFileUrl); state.currentFileUrl = null; }
  state.isFileSource = true;
  state.trackedBlobs = [];
  state.prevLuma = null;
  state.trailBuffer.fill(0);
  dom.video.srcObject = null;
  state.currentFileUrl = URL.createObjectURL(file);
  dom.video.src = state.currentFileUrl;
  dom.video.onloadedmetadata = () => {
    dom.video.play();
    dom.standbyHint.hidden = true;
    dom.zoomWrap.hidden = true;
    dom.camBtn.classList.remove('is-standby');
    dom.recBtn.disabled = dom.floatingRecBtn.disabled = dom.snapBtn.disabled = false;
    dom.playPauseBtn.textContent = 'PAUSE';
    dom.playPauseBtn.hidden = false;
    loop();
  };
});

dom.playPauseBtn.addEventListener('click', () => {
  if (!state.isFileSource) return;
  if (dom.video.paused) { dom.video.play(); dom.playPauseBtn.textContent = 'PAUSE'; }
  else { dom.video.pause(); dom.playPauseBtn.textContent = 'PLAY'; }
});

let touchStartX = null;
let touchStartY = null;
dom.canvasFrame.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1 || e.target.closest('#floatingControls, #playPauseBtn, #zoomWrap, .visor-quick-actions')) {
    touchStartX = touchStartY = null;
    return;
  }
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
}, { passive: true });

dom.canvasFrame.addEventListener('touchend', (e) => {
  if (touchStartX === null || touchStartY === null) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  touchStartX = touchStartY = null;
  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) setPaletteByStep(dx < 0 ? 1 : -1);
}, { passive: true });

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

if (navigator.permissions?.query) {
  navigator.permissions.query({ name: 'camera' }).then(res => {
    if (res.state === 'granted' && !state.currentStream && !state.isFileSource) startCamera(loop);
  }).catch(() => {});
}