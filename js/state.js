import { PALETTE_KEYS, PALETTES, rebuildPaletteLut } from './config.js';

export const dom = {
  video: document.getElementById('video'),
  canvas: document.getElementById('output'),
  canvasFrame: document.getElementById('canvasFrame'),
  aspectBtn: document.getElementById('aspectBtn'),
  recStatus: document.getElementById('recStatus'),
  recTimerEl: document.getElementById('recTimer'),
  fpsCounter: document.getElementById('fpsCounter'),
  telemetrySep: document.getElementById('telemetrySep'),
  blobCountEl: document.getElementById('blobCount'),
  errorMsg: document.getElementById('errorMsg'),
  playPauseBtn: document.getElementById('playPauseBtn'),
  helpBtn: document.getElementById('helpBtn'),
  collapseBtn: document.getElementById('collapseBtn'),
  controlPanel: document.getElementById('controlPanel'),
  floatingControls: document.getElementById('floatingControls'),
  floatingRecBtn: document.getElementById('floatingRecBtn'),
  floatingTorchBtn: document.getElementById('floatingTorchBtn'),
  paletteToast: document.getElementById('paletteToast'),
  paletteToastDot: document.getElementById('paletteToastDot'),
  paletteToastName: document.getElementById('paletteToastName'),
  standbyHint: document.getElementById('standbyHint'),
  standbyDot: document.getElementById('standbyDot'),
  zoomWrap: document.getElementById('zoomWrap'),
  zoomWheel: document.getElementById('zoomWheel'),
  zoomWheelVal: document.getElementById('zoomWheelVal'),
  zoomRange: document.getElementById('zoomRange'),
  zoom05Btn: document.getElementById('zoom05Btn'),
  zoom1Btn: document.getElementById('zoom1Btn'),
  zoom2Btn: document.getElementById('zoom2Btn'),
  presetOverlay: document.getElementById('presetOverlay'),
  presetModalTitle: document.getElementById('presetModalTitle'),
  presetModalSummary: document.getElementById('presetModalSummary'),
  presetNameInput: document.getElementById('presetNameInput'),
  presetDeleteBtn: document.getElementById('presetDeleteBtn'),
  presetCancelBtn: document.getElementById('presetCancelBtn'),
  presetSaveBtn: document.getElementById('presetSaveBtn'),
  tourOverlay: document.getElementById('tourOverlay'),
  tourBubble: document.getElementById('tourBubble'),
  tourStepEl: document.getElementById('tourStep'),
  tourTitleEl: document.getElementById('tourTitle'),
  tourTextEl: document.getElementById('tourText'),
  tourDontShow: document.getElementById('tourDontShow'),
  tourSkipBtn: document.getElementById('tourSkipBtn'),
  tourInstallBtn: document.getElementById('tourInstallBtn'),
  tourNextBtn: document.getElementById('tourNextBtn'),
  modeBtns: document.querySelectorAll('.mode-btn'),
  slidersWrap: document.getElementById('slidersWrap'),
  blobSubToggles: document.getElementById('blobSubToggles'),
  glitchSubToggles: document.getElementById('glitchSubToggles'),
  diffSubToggles: document.getElementById('diffSubToggles'),
  asciiSubToggles: document.getElementById('asciiSubToggles'),
  toggleLines: document.getElementById('toggleLines'),
  toggleEcho: document.getElementById('toggleEcho'),
  threshInput: document.getElementById('thresh'),
  minAreaInput: document.getElementById('minArea'),
  blendInput: document.getElementById('blend'),
  threshLabel: document.getElementById('threshLabel'),
  areaLabel: document.getElementById('areaLabel'),
  threshVal: document.getElementById('threshVal'),
  areaVal: document.getElementById('areaVal'),
  blendVal: document.getElementById('blendVal'),
  threshLabelWrap: document.getElementById('threshLabelWrap'),
  areaLabelWrap: document.getElementById('areaLabelWrap'),
  blendLabelWrap: document.getElementById('blendLabelWrap'),
  showLines: document.getElementById('showLines'),
  showHud: document.getElementById('showHud'),
  showEcho: document.getElementById('showEcho'),
  showMicro: document.getElementById('showMicro'),
  glitchPulse: document.getElementById('glitchPulse'),
  diffHold: document.getElementById('diffHold'),
  asciiRunes: document.getElementById('asciiRunes'),
  audioToggle: document.getElementById('audioToggle'),
  uiToggle: document.getElementById('uiToggle'),
  invBtn: document.getElementById('invBtn'),
  torchBtn: document.getElementById('torchBtn'),
  paletteBtn: document.getElementById('paletteBtn'),
  paletteDot: document.getElementById('paletteDot'),
  paletteName: document.getElementById('paletteName'),
  presetBtns: document.querySelectorAll('.preset-btn'),
  camBtn: document.getElementById('camBtn'),
  switchBtn: document.getElementById('switchBtn'),
  snapBtn: document.getElementById('snapBtn'),
  recBtn: document.getElementById('recBtn'),
  videoInput: document.getElementById('videoInput')
};

export const ctx = dom.canvas.getContext('2d');
export const recCanvas = document.createElement('canvas');
export const recCtx = recCanvas.getContext('2d');
export const fxCanvas = document.createElement('canvas');
export const fxCtx = fxCanvas.getContext('2d');
export const procCanvas = document.createElement('canvas');
export const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

export const state = {
  OUT_H: 1920,
  PROC_W: 96,
  PROC_H: 170,
  aspectMode: '9:16',
  mode: 'blob',
  paletteIdx: 0,
  paletteKey: PALETTE_KEYS[0],
  invertLuma: false,
  facingMode: 'environment',
  currentStream: null,
  currentFileUrl: null,
  torchOn: false,
  isFileSource: false,
  animationId: null,
  wakeLock: null,
  zoomLevel: 1,
  usingWideLens: false,
  isRecording: false,
  currentFps: 0,
  frameCounter: 0,
  nextId: 1,
  glitchBurstFrames: 0,
  trackedBlobs: [],
  trailBuffer: new Float32Array(96 * 170),
  diffImgData: procCtx.createImageData(96, 170),
  blobMask: new Uint8Array(96 * 170),
  blobVisited: new Uint8Array(96 * 170),
  blobStack: [],
  prevLuma: null,
  audioStream: null,
  bands: { low: 0, mid: 0, high: 0 }
};

let toastTimer = null;
rebuildPaletteLut(PALETTES[state.paletteKey]);

export function haptic(ms = 14) {
  if (navigator.vibrate) {
    try { navigator.vibrate(ms); } catch {}
  }
}

export function showToast(label, color) {
  dom.paletteToastName.textContent = label;
  dom.paletteToastDot.style.background = color || PALETTES[state.paletteKey].fg;
  dom.paletteToast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.paletteToast.classList.remove('is-visible'), 900);
}

export function showError(msg) {
  dom.errorMsg.textContent = msg;
  dom.errorMsg.hidden = false;
}

export function hideError() {
  dom.errorMsg.hidden = true;
}

export function updateSliderFill(el) {
  const min = parseFloat(el.min);
  const max = parseFloat(el.max);
  el.style.setProperty('--pct', `${((parseFloat(el.value) - min) / (max - min)) * 100}%`);
}

export function syncTorchUI() {
  dom.torchBtn.classList.toggle('is-active', state.torchOn);
  dom.floatingTorchBtn.classList.toggle('is-active', state.torchOn);
}

export function updateTelemetryVisibility() {
  const showBlobs = state.mode === 'blob';
  dom.telemetrySep.hidden = !showBlobs;
  dom.blobCountEl.hidden = !showBlobs;
}

export function syncMicroUI() {
  const isMicro = dom.showMicro.checked;
  dom.toggleLines.classList.toggle('is-disabled', isMicro);
  dom.toggleEcho.classList.toggle('is-disabled', isMicro);
  dom.showLines.disabled = isMicro;
  dom.showEcho.disabled = isMicro;
  if (isMicro) {
    for (const tb of state.trackedBlobs) tb.snap = null;
  }
}