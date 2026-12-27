const video = document.getElementById('video');
const canvas = document.getElementById('output');
const ctx = canvas.getContext('2d');
const canvasFrame = document.getElementById('canvasFrame');

const OUT_W = 1080;
let OUT_H = 1920;
let aspectMode = '9:16';

const recCanvas = document.createElement('canvas');
const recCtx = recCanvas.getContext('2d');

const fxCanvas = document.createElement('canvas');
const fxCtx = fxCanvas.getContext('2d');

let PROC_W = 96;
let PROC_H = 170;
const procCanvas = document.createElement('canvas');
const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

let trailBuffer = new Float32Array(PROC_W * PROC_H);
let diffImgData = procCtx.createImageData(PROC_W, PROC_H);
let blobMask = new Uint8Array(PROC_W * PROC_H);
let blobVisited = new Uint8Array(PROC_W * PROC_H);
const blobStack = [];
let prevLuma = null;

function applyProcDimensions() {
  const useMicroGrid = mode === 'blob' && showMicro.checked;
  const nextW = useMicroGrid ? 128 : 96;
  const nextH = aspectMode === '9:16'
    ? (useMicroGrid ? 226 : 170)
    : (useMicroGrid ? 170 : 128);

  if (nextW === PROC_W && nextH === PROC_H && procCanvas.width === nextW && procCanvas.height === nextH) return;

  PROC_W = nextW;
  PROC_H = nextH;
  procCanvas.width = PROC_W;
  procCanvas.height = PROC_H;
  const len = PROC_W * PROC_H;
  trailBuffer = new Float32Array(len);
  diffImgData = procCtx.createImageData(PROC_W, PROC_H);
  blobMask = new Uint8Array(len);
  blobVisited = new Uint8Array(len);
  prevLuma = null;
}

function applyCanvasDimensions() {
  OUT_H = aspectMode === '9:16' ? 1920 : 1440;

  canvas.width = OUT_W;
  canvas.height = OUT_H;
  recCanvas.width = OUT_W;
  recCanvas.height = OUT_H;
  fxCanvas.width = OUT_W;
  fxCanvas.height = OUT_H;

  applyProcDimensions();
  trackedBlobs = [];
  canvasFrame.classList.toggle('is-3x4', aspectMode === '3:4');
  aspectBtn.textContent = aspectMode;
}

const CYAN_TEX_SIZE = 256;
const cyanTexCanvas = document.createElement('canvas');
cyanTexCanvas.width = CYAN_TEX_SIZE;
cyanTexCanvas.height = CYAN_TEX_SIZE;
const cyanTexCtx = cyanTexCanvas.getContext('2d');
(function buildCyanotypeTexture() {
  const grad = cyanTexCtx.createRadialGradient(
    CYAN_TEX_SIZE * 0.5, CYAN_TEX_SIZE * 0.5, CYAN_TEX_SIZE * 0.14,
    CYAN_TEX_SIZE * 0.5, CYAN_TEX_SIZE * 0.5, CYAN_TEX_SIZE * 0.66
  );
  grad.addColorStop(0, '#44a4ff');
  grad.addColorStop(1, '#051636');
  cyanTexCtx.fillStyle = grad;
  cyanTexCtx.fillRect(0, 0, CYAN_TEX_SIZE, CYAN_TEX_SIZE);

  const img = cyanTexCtx.getImageData(0, 0, CYAN_TEX_SIZE, CYAN_TEX_SIZE);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const grain = (Math.random() - 0.5) * 44;
    d[i] = Math.max(0, Math.min(255, d[i] + grain * 0.35));
    d[i + 1] = Math.max(0, Math.min(255, d[i + 1] + grain * 0.7));
    d[i + 2] = Math.max(0, Math.min(255, d[i + 2] + grain));
  }
  cyanTexCtx.putImageData(img, 0, 0);
})();

const aspectBtn = document.getElementById('aspectBtn');
const recStatus = document.getElementById('recStatus');
const recTimerEl = document.getElementById('recTimer');
const fpsCounter = document.getElementById('fpsCounter');
const telemetrySep = document.getElementById('telemetrySep');
const blobCountEl = document.getElementById('blobCount');
const errorMsg = document.getElementById('errorMsg');
const playPauseBtn = document.getElementById('playPauseBtn');
const helpBtn = document.getElementById('helpBtn');
const collapseBtn = document.getElementById('collapseBtn');
const controlPanel = document.getElementById('controlPanel');
const floatingControls = document.getElementById('floatingControls');
const floatingRecBtn = document.getElementById('floatingRecBtn');
const floatingTorchBtn = document.getElementById('floatingTorchBtn');
const paletteToast = document.getElementById('paletteToast');
const paletteToastDot = document.getElementById('paletteToastDot');
const paletteToastName = document.getElementById('paletteToastName');
const standbyHint = document.getElementById('standbyHint');
const standbyDot = document.getElementById('standbyDot');

const zoomWrap = document.getElementById('zoomWrap');
const zoomWheel = document.getElementById('zoomWheel');
const zoomWheelVal = document.getElementById('zoomWheelVal');
const zoomRange = document.getElementById('zoomRange');
const zoom05Btn = document.getElementById('zoom05Btn');
const zoom1Btn = document.getElementById('zoom1Btn');
const zoom2Btn = document.getElementById('zoom2Btn');

const presetOverlay = document.getElementById('presetOverlay');
const presetModalTitle = document.getElementById('presetModalTitle');
const presetModalSummary = document.getElementById('presetModalSummary');
const presetNameInput = document.getElementById('presetNameInput');
const presetDeleteBtn = document.getElementById('presetDeleteBtn');
const presetCancelBtn = document.getElementById('presetCancelBtn');
const presetSaveBtn = document.getElementById('presetSaveBtn');

const tourOverlay = document.getElementById('tourOverlay');
const tourBubble = document.getElementById('tourBubble');
const tourStepEl = document.getElementById('tourStep');
const tourTitleEl = document.getElementById('tourTitle');
const tourTextEl = document.getElementById('tourText');
const tourDontShow = document.getElementById('tourDontShow');
const tourSkipBtn = document.getElementById('tourSkipBtn');
const tourInstallBtn = document.getElementById('tourInstallBtn');
const tourNextBtn = document.getElementById('tourNextBtn');

const modeBtns = document.querySelectorAll('.mode-btn');
const slidersWrap = document.getElementById('slidersWrap');
const blobSubToggles = document.getElementById('blobSubToggles');
const glitchSubToggles = document.getElementById('glitchSubToggles');
const diffSubToggles = document.getElementById('diffSubToggles');
const asciiSubToggles = document.getElementById('asciiSubToggles');
const toggleLines = document.getElementById('toggleLines');
const toggleEcho = document.getElementById('toggleEcho');
const threshInput = document.getElementById('thresh');
const minAreaInput = document.getElementById('minArea');
const blendInput = document.getElementById('blend');
const threshLabel = document.getElementById('threshLabel');
const areaLabel = document.getElementById('areaLabel');
const threshVal = document.getElementById('threshVal');
const areaVal = document.getElementById('areaVal');
const blendVal = document.getElementById('blendVal');
const threshLabelWrap = document.getElementById('threshLabelWrap');
const areaLabelWrap = document.getElementById('areaLabelWrap');
const blendLabelWrap = document.getElementById('blendLabelWrap');

const showLines = document.getElementById('showLines');
const showHud = document.getElementById('showHud');
const showEcho = document.getElementById('showEcho');
const showMicro = document.getElementById('showMicro');
const glitchPulse = document.getElementById('glitchPulse');
const diffHold = document.getElementById('diffHold');
const asciiRunes = document.getElementById('asciiRunes');
const audioToggle = document.getElementById('audioToggle');
const uiToggle = document.getElementById('uiToggle');
const invBtn = document.getElementById('invBtn');
const torchBtn = document.getElementById('torchBtn');
const paletteBtn = document.getElementById('paletteBtn');
const paletteDot = document.getElementById('paletteDot');
const paletteName = document.getElementById('paletteName');
const presetBtns = document.querySelectorAll('.preset-btn');

const camBtn = document.getElementById('camBtn');
const switchBtn = document.getElementById('switchBtn');
const snapBtn = document.getElementById('snapBtn');
const recBtn = document.getElementById('recBtn');
const videoInput = document.getElementById('videoInput');

const MODE_CONFIG = {
  clean: { p1: 'UMBRAL', p2: 'TAMAÑO', usesBlobToggles: false },
  blob: { p1: 'UMBRAL', p2: 'TAMAÑO', usesBlobToggles: true },
  glitch: { p1: 'INTENS', p2: 'DESFASE', usesBlobToggles: false },
  diff: { p1: 'SENS', p2: 'ESTELA', usesBlobToggles: false },
  ascii: { p1: 'LUZ', p2: 'ESCALA', usesBlobToggles: false }
};

const PALETTE_KEYS = ['mono', 'term', 'heat', 'red', 'cyan'];
const PALETTES = {
  mono: {
    name: 'MONO', fg: '#ffffff', line: 'rgba(255, 255, 255, 0.55)',
    hud: 'rgba(255, 255, 255, 0.42)', grid: 'rgba(255, 255, 255, 0.09)', trailRgb: '255, 255, 255',
    rgb: (v) => [v, v, v]
  },
  term: {
    name: 'TERM', fg: '#4dff88', line: 'rgba(77, 255, 136, 0.55)',
    hud: 'rgba(77, 255, 136, 0.48)', grid: 'rgba(77, 255, 136, 0.12)', trailRgb: '77, 255, 136',
    rgb: (v) => [v * 0.15, v, v * 0.48]
  },
  heat: {
    name: 'HEAT', fg: '#ffb347', line: 'rgba(255, 179, 71, 0.6)',
    hud: 'rgba(255, 120, 60, 0.52)', grid: 'rgba(255, 90, 50, 0.12)', trailRgb: '255, 179, 71',
    rgb: (v) => {
      const t = v / 255;
      if (t < 0.33) return [t * 3 * 120, 0, t * 3 * 180];
      if (t < 0.66) { const k = (t - 0.33) * 3; return [120 + k * 135, k * 110, 180 - k * 160]; }
      const k = (t - 0.66) * 3;
      return [255, 110 + k * 145, 20 + k * 140];
    }
  },
  red: {
    name: 'RED', fg: '#ff3b3b', line: 'rgba(255, 59, 59, 0.58)',
    hud: 'rgba(255, 59, 59, 0.52)', grid: 'rgba(255, 59, 59, 0.12)', trailRgb: '255, 59, 59',
    rgb: (v) => [v, v * 0.12, v * 0.12]
  },
  cyan: {
    name: 'CYAN', fg: '#5bb5ff', line: 'rgba(166, 216, 255, 0.55)',
    hud: 'rgba(170, 220, 255, 0.62)', grid: 'rgba(130, 195, 255, 0.16)', trailRgb: '166, 216, 255',
    rgb: (v) => {
      const t = v / 255;
      if (t < 0.5) { const k = t * 2; return [9 + k * 19, 28 + k * 70, 66 + k * 112]; }
      const k = (t - 0.5) * 2;
      return [28 + k * 188, 98 + k * 143, 178 + k * 77];
    }
  }
};

const paletteLutR = new Uint8Array(256);
const paletteLutG = new Uint8Array(256);
const paletteLutB = new Uint8Array(256);

function rebuildPaletteLut(pal) {
  paletteLutR[0] = paletteLutG[0] = paletteLutB[0] = 0;
  for (let v = 1; v < 256; v++) {
    const [r, g, b] = pal.rgb(v);
    paletteLutR[v] = r;
    paletteLutG[v] = g;
    paletteLutB[v] = b;
  }
}

let paletteIdx = 0;
let paletteKey = PALETTE_KEYS[paletteIdx];
let toastTimer = null;
rebuildPaletteLut(PALETTES[paletteKey]);
paletteDot.style.background = standbyDot.style.background = PALETTES[paletteKey].fg;

function showToast(label, color) {
  paletteToastName.textContent = label;
  paletteToastDot.style.background = color || PALETTES[paletteKey].fg;
  paletteToast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => paletteToast.classList.remove('is-visible'), 900);
}

function haptic(ms = 14) {
  if (navigator.vibrate) {
    try { navigator.vibrate(ms); } catch {}
  }
}

let mode = 'blob';
let invertLuma = false;
let facingMode = 'environment';
let currentStream = null;
let currentFileUrl = null;
let torchOn = false;
let isFileSource = false;
let animationId = null;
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

async function releaseWakeLock() {
  if (!wakeLock) return;
  try { await wakeLock.release(); } catch {}
  wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentStream) requestWakeLock();
});

let frameCounter = 0;
const ANALYZE_EVERY = 3;
const MAX_TRAIL = 4;
const MAX_BLOBS = 8;
const MAX_MICRO_BLOBS = 45;
const MAX_MICRO_LABELS = 20;
const MICRO_MIN_BOX_PX = 16;
const MAX_PLEXUS_DIST = 0.42;
const ECHO_MAX_DIM = 260;
const ECHO_MAX_VIEW_AREA = 0.35;
let nextId = 1;
let trackedBlobs = [];
let glitchBurstFrames = 0;

function updateTelemetryVisibility() {
  const showBlobs = mode === 'blob';
  telemetrySep.hidden = !showBlobs;
  blobCountEl.hidden = !showBlobs;
}

function syncMicroUI() {
  const isMicro = showMicro.checked;
  toggleLines.classList.toggle('is-disabled', isMicro);
  toggleEcho.classList.toggle('is-disabled', isMicro);
  showLines.disabled = isMicro;
  showEcho.disabled = isMicro;
  if (isMicro) {
    for (const tb of trackedBlobs) tb.snap = null;
  }
}

showMicro.addEventListener('change', () => {
  syncMicroUI();
  applyProcDimensions();
  trackedBlobs = [];
});

applyCanvasDimensions();
syncMicroUI();

aspectBtn.addEventListener('click', () => {
  if (isRecording) return;
  aspectMode = aspectMode === '9:16' ? '3:4' : '9:16';
  haptic(10);
  applyCanvasDimensions();
});

invBtn.addEventListener('click', () => {
  invertLuma = !invertLuma;
  prevLuma = null;
  haptic(10);
  invBtn.classList.toggle('is-active', invertLuma);
  invBtn.setAttribute('aria-pressed', String(invertLuma));
});

// Presets en localStorage con modal de edición, nombre (máx. 10) y borrado
const PRESETS_KEY = 'dd_filter_presets_v1';
let savedPresets = [null, null, null];
let editingPresetSlot = null;

try {
  const raw = JSON.parse(localStorage.getItem(PRESETS_KEY));
  if (Array.isArray(raw)) savedPresets = raw.slice(0, 3);
} catch {}

function persistPresets() {
  try { localStorage.setItem(PRESETS_KEY, JSON.stringify(savedPresets)); } catch {}
}

function getCurrentStateSummary() {
  const pal = PALETTES[paletteKey].name;
  if (mode === null) return `RAW · ${pal}`;
  if (mode === 'blob') {
    const extra = showMicro.checked ? 'MICRO' : (showLines.checked ? 'PLEXUS' : 'STD');
    return `BLOB · ${extra} · ${pal}`;
  }
  if (mode === 'glitch') return `GLITCH${glitchPulse.checked ? ' · PULSE' : ''} · ${pal}`;
  if (mode === 'diff') return `DIFF${diffHold.checked ? ' · HOLD' : ''} · ${pal}`;
  if (mode === 'ascii') return `ASCII${asciiRunes.checked ? ' · RUNES' : ''} · ${pal}`;
  return `${mode.toUpperCase()} · ${pal}`;
}

function syncPresetButtonsUI() {
  presetBtns.forEach((btn, i) => {
    const p = savedPresets[i];
    btn.classList.toggle('is-saved', Boolean(p));
    btn.textContent = p ? (p.name || `P${i + 1}`) : `P${i + 1}`;
  });
}

function openPresetModal(slot) {
  editingPresetSlot = slot;
  const existing = savedPresets[slot];
  presetModalTitle.textContent = existing ? `EDITAR P${slot + 1}` : `GUARDAR P${slot + 1}`;
  presetModalSummary.textContent = getCurrentStateSummary();
  presetNameInput.value = existing?.name || '';
  presetNameInput.placeholder = `P${slot + 1}`;
  presetDeleteBtn.hidden = !existing;
  presetSaveBtn.textContent = existing ? 'SOBRESCRIBIR' : 'GUARDAR';
  presetOverlay.hidden = false;
  haptic(18);
  setTimeout(() => presetNameInput.focus(), 60);
}

function closePresetModal() {
  presetOverlay.hidden = true;
  editingPresetSlot = null;
}

function savePreset(slot, rawName) {
  const cleanName = (rawName || '').trim().toUpperCase().slice(0, 10) || `P${slot + 1}`;
  savedPresets[slot] = {
    name: cleanName,
    mode,
    paletteIdx,
    thresh: threshInput.value,
    minArea: minAreaInput.value,
    blend: blendInput.value,
    showLines: showLines.checked,
    showEcho: showEcho.checked,
    showMicro: showMicro.checked,
    glitchPulse: glitchPulse.checked,
    diffHold: diffHold.checked,
    asciiRunes: asciiRunes.checked,
    invertLuma
  };
  persistPresets();
  syncPresetButtonsUI();
  haptic(22);
  showToast(`${cleanName} GUARDADO`);
}

function deletePreset(slot) {
  savedPresets[slot] = null;
  persistPresets();
  syncPresetButtonsUI();
  haptic(14);
  showToast(`P${slot + 1} BORRADO`);
}

function loadPreset(slot) {
  const p = savedPresets[slot];
  if (!p) {
    openPresetModal(slot);
    return;
  }
  mode = p.mode;
  modeBtns.forEach(b => {
    const active = b.dataset.mode === mode;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
  paletteIdx = p.paletteIdx ?? 0;
  paletteKey = PALETTE_KEYS[paletteIdx];
  const pal = PALETTES[paletteKey];
  paletteName.textContent = pal.name;
  paletteDot.style.background = standbyDot.style.background = pal.fg;
  rebuildPaletteLut(pal);

  threshInput.value = p.thresh;
  minAreaInput.value = p.minArea;
  blendInput.value = p.blend;
  threshVal.textContent = p.thresh;
  areaVal.textContent = p.minArea;
  blendVal.textContent = p.blend;
  updateSliderFill(threshInput);
  updateSliderFill(minAreaInput);
  updateSliderFill(blendInput);

  showLines.checked = Boolean(p.showLines);
  showEcho.checked = Boolean(p.showEcho);
  showMicro.checked = Boolean(p.showMicro);
  glitchPulse.checked = Boolean(p.glitchPulse);
  diffHold.checked = Boolean(p.diffHold);
  asciiRunes.checked = p.asciiRunes !== false;
  invertLuma = Boolean(p.invertLuma);
  invBtn.classList.toggle('is-active', invertLuma);
  invBtn.setAttribute('aria-pressed', String(invertLuma));

  syncMicroUI();
  applyModeConfig(mode);
  trackedBlobs = [];
  prevLuma = null;
  haptic(14);
  showToast(`${p.name || `P${slot + 1}`} · ${pal.name}`, pal.fg);
}

presetSaveBtn.addEventListener('click', () => {
  if (editingPresetSlot === null) return;
  savePreset(editingPresetSlot, presetNameInput.value);
  closePresetModal();
});

presetDeleteBtn.addEventListener('click', () => {
  if (editingPresetSlot === null) return;
  deletePreset(editingPresetSlot);
  closePresetModal();
});

presetCancelBtn.addEventListener('click', closePresetModal);

presetNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && editingPresetSlot !== null) {
    savePreset(editingPresetSlot, presetNameInput.value);
    closePresetModal();
  } else if (e.key === 'Escape') {
    closePresetModal();
  }
});

presetBtns.forEach(btn => {
  const slot = Number(btn.dataset.slot);
  let holdTimer = null;
  let didOpenModal = false;
  btn.addEventListener('pointerdown', () => {
    didOpenModal = false;
    holdTimer = setTimeout(() => {
      didOpenModal = true;
      openPresetModal(slot);
    }, 550);
  });
  btn.addEventListener('pointerup', () => {
    clearTimeout(holdTimer);
    if (!didOpenModal) loadPreset(slot);
  });
  btn.addEventListener('pointercancel', () => clearTimeout(holdTimer));
});
syncPresetButtonsUI();

// Doble tap en etiquetas para resetear slider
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
bindSliderReset(threshLabelWrap, threshInput, threshVal);
bindSliderReset(areaLabelWrap, minAreaInput, areaVal);
bindSliderReset(blendLabelWrap, blendInput, blendVal);

// Zoom
let zoomLevel = 1;
let backCameraIds = [];
let activeBackCamIdx = 0;
let usingWideLens = false;
let zoomHoldTimer = null;
let zoomWheelHideTimer = null;

function formatZoomLabel(val) {
  return Number.isInteger(val) ? `${val}x` : `${val.toFixed(1)}x`;
}

function updateZoomButtonsUI() {
  const exactLabel = formatZoomLabel(zoomLevel);
  zoomWheelVal.textContent = `${zoomLevel.toFixed(1)}x`;
  zoomRange.value = String(zoomLevel);
  updateSliderFill(zoomRange);

  const isOneActive = !usingWideLens && zoomLevel < 2;
  const isTwoActive = !usingWideLens && zoomLevel >= 2;
  zoom05Btn.classList.toggle('is-active', usingWideLens);
  zoom1Btn.classList.toggle('is-active', isOneActive);
  zoom2Btn.classList.toggle('is-active', isTwoActive);
  zoom1Btn.textContent = isOneActive ? exactLabel : '1x';
  zoom2Btn.textContent = isTwoActive ? exactLabel : '2x';
}

function showZoomWheel() {
  zoomWheel.hidden = false;
  clearTimeout(zoomWheelHideTimer);
}

function scheduleHideZoomWheel() {
  clearTimeout(zoomWheelHideTimer);
  zoomWheelHideTimer = setTimeout(() => { zoomWheel.hidden = true; }, 1600);
}

async function detectBackCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const backs = devices.filter(d => d.kind === 'videoinput' && /back|rear|environment/i.test(d.label));
    backCameraIds = backs.length >= 2 ? backs.map(d => d.deviceId) : [];
    zoom05Btn.hidden = backCameraIds.length < 2;
  } catch {
    zoom05Btn.hidden = true;
  }
}

zoom05Btn.addEventListener('click', () => {
  if (backCameraIds.length < 2) return;
  usingWideLens = true;
  activeBackCamIdx = Math.min(1, backCameraIds.length - 1);
  zoomLevel = 1;
  updateZoomButtonsUI();
  startCamera(backCameraIds[activeBackCamIdx]);
});

[zoom1Btn, zoom2Btn].forEach(btn => {
  btn.addEventListener('click', () => {
    const needRestart = usingWideLens;
    usingWideLens = false;
    activeBackCamIdx = 0;
    zoomLevel = Number(btn.dataset.zoom);
    updateZoomButtonsUI();
    if (needRestart && backCameraIds.length > 0) startCamera(backCameraIds[0]);
  });
});

[zoom05Btn, zoom1Btn, zoom2Btn].forEach(btn => {
  btn.addEventListener('pointerdown', () => { zoomHoldTimer = setTimeout(showZoomWheel, 320); });
  btn.addEventListener('pointerup', () => {
    clearTimeout(zoomHoldTimer);
    if (!zoomWheel.hidden) scheduleHideZoomWheel();
  });
  btn.addEventListener('pointercancel', () => clearTimeout(zoomHoldTimer));
});

zoomRange.addEventListener('input', () => {
  usingWideLens = false;
  zoomLevel = parseFloat(zoomRange.value);
  updateZoomButtonsUI();
  showZoomWheel();
});
zoomRange.addEventListener('change', scheduleHideZoomWheel);
updateZoomButtonsUI();

function setPaletteByStep(step) {
  const total = PALETTE_KEYS.length;
  paletteIdx = (paletteIdx + step + total) % total;
  paletteKey = PALETTE_KEYS[paletteIdx];
  const pal = PALETTES[paletteKey];
  paletteName.textContent = pal.name;
  paletteDot.style.background = standbyDot.style.background = pal.fg;
  rebuildPaletteLut(pal);
  for (const tb of trackedBlobs) tb.snap = null;
  haptic(12);
  showToast(pal.name, pal.fg);
}

let touchStartX = null;
let touchStartY = null;
canvasFrame.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1 || e.target.closest('#floatingControls, #playPauseBtn, #zoomWrap')) {
    touchStartX = touchStartY = null;
    return;
  }
  touchStartX = e.touches[0].clientX;
  touchStartY = e.touches[0].clientY;
}, { passive: true });

canvasFrame.addEventListener('touchend', (e) => {
  if (touchStartX === null || touchStartY === null) return;
  const dx = e.changedTouches[0].clientX - touchStartX;
  const dy = e.changedTouches[0].clientY - touchStartY;
  touchStartX = touchStartY = null;

  if (Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.3) {
    setPaletteByStep(dx < 0 ? 1 : -1);
  }
}, { passive: true });

let deferredInstallPrompt = null;
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIosSafari = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream && !isStandalone();

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  if (!tourOverlay.hidden) renderTourStep();
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  if (!tourOverlay.hidden) closeTour();
});

const TOUR_KEY = 'dd_filter_tour_skip_v3';
const BASE_TOUR_STEPS = [
  { title: 'Paletas por swipe', text: 'Deslizá horizontalmente sobre el visor para cambiar de color al instante (MONO, TERM, HEAT, RED, CYAN).' },
  { title: 'Runas y presets', text: 'Probá RUNES en ASCII, PULSE en GLITCH o HOLD TRAIL en DIFF. Tocá P1/P2/P3 para cargar un preset o mantené apretado para editarlo, nombrarlo o borrarlo.' },
  { title: 'Doble tap y 3:4', text: 'Hacé doble tap en UMBRAL, TAMAÑO o BLEND para resetear. Tocá 9:16 arriba para cambiar a 3:4.' },
  { title: 'Modo limpio y captura', text: 'Tocá HIDE para grabar en vivo con la pantalla libre, o usá el ícono de obturador para guardar un PNG.' }
];

function getTourSteps() {
  const steps = [...BASE_TOUR_STEPS];
  if (!isStandalone() && deferredInstallPrompt) {
    steps.push({
      title: 'Instalar como app',
      text: 'Agregá D.D Filter a tu pantalla de inicio para abrirla en pantalla completa y usarla como app.',
      isInstall: true
    });
  } else if (isIosSafari()) {
    steps.push({
      title: 'Instalar en iPhone',
      text: 'Tocá el botón Compartir de Safari y elegí "Agregar a inicio" para usarla en pantalla completa.',
      isIosHint: true
    });
  }
  return steps;
}

let tourIdx = 0;
let tiltActive = false;
let tiltRaf = null;
const MAX_TILT = 14;
const tiltTarget = { rx: 0, ry: 0 };
const tiltCurr = { rx: 0, ry: 0 };

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;

function handleDeviceOrientation(e) {
  if (!tiltActive || e.gamma === null || e.beta === null) return;
  const nx = clamp(e.gamma / 22, -1, 1);
  const ny = clamp((e.beta - 45) / 22, -1, 1);
  tiltTarget.ry = nx * MAX_TILT;
  tiltTarget.rx = -ny * MAX_TILT;
}

function handleTourPointerMove(e) {
  if (!tiltActive) return;
  const rect = tourBubble.getBoundingClientRect();
  const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
  const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  tiltTarget.ry = nx * MAX_TILT;
  tiltTarget.rx = -ny * MAX_TILT;
}

function handleTourPointerLeave() {
  tiltTarget.rx = 0;
  tiltTarget.ry = 0;
}

function tiltLoop() {
  if (!tiltActive) return;
  tiltCurr.rx = lerp(tiltCurr.rx, tiltTarget.rx, 0.14);
  tiltCurr.ry = lerp(tiltCurr.ry, tiltTarget.ry, 0.14);
  tourBubble.style.setProperty('--rx', `${tiltCurr.rx.toFixed(2)}deg`);
  tourBubble.style.setProperty('--ry', `${tiltCurr.ry.toFixed(2)}deg`);
  tiltRaf = requestAnimationFrame(tiltLoop);
}

function stopTourTilt() {
  tiltActive = false;
  if (tiltRaf) { cancelAnimationFrame(tiltRaf); tiltRaf = null; }
  window.removeEventListener('deviceorientation', handleDeviceOrientation);
  tourOverlay.removeEventListener('pointermove', handleTourPointerMove);
  tourOverlay.removeEventListener('pointerleave', handleTourPointerLeave);
}

function renderTourStep() {
  const steps = getTourSteps();
  if (tourIdx >= steps.length) tourIdx = steps.length - 1;
  const s = steps[tourIdx];
  const isLast = tourIdx === steps.length - 1;
  const showInstall = Boolean(s.isInstall && deferredInstallPrompt);

  tourStepEl.textContent = `0${tourIdx + 1} / 0${steps.length}`;
  tourTitleEl.textContent = s.title;
  tourTextEl.textContent = s.text;
  tourInstallBtn.hidden = !showInstall;
  tourNextBtn.classList.toggle('is-ghost', showInstall);
  tourNextBtn.textContent = isLast ? 'LISTO' : 'SIGUIENTE';
}

function closeTour() {
  stopTourTilt();
  if (tourDontShow.checked) {
    try { localStorage.setItem(TOUR_KEY, '1'); } catch {}
  }
  tourOverlay.hidden = true;
}

function openTour() {
  tourIdx = 0;
  tourDontShow.checked = false;
  renderTourStep();
  tourOverlay.hidden = false;
  if (tiltActive) return;
  tiltActive = true;
  window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
  tourOverlay.addEventListener('pointermove', handleTourPointerMove);
  tourOverlay.addEventListener('pointerleave', handleTourPointerLeave);
  tiltLoop();
}

helpBtn.addEventListener('click', openTour);

tourInstallBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) return;
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  closeTour();
});

tourSkipBtn.addEventListener('click', closeTour);
tourNextBtn.addEventListener('click', () => {
  const steps = getTourSteps();
  if (tourIdx < steps.length - 1) {
    tourIdx++;
    renderTourStep();
  } else {
    closeTour();
  }
});

try {
  if (localStorage.getItem(TOUR_KEY) !== '1') openTour();
} catch {
  openTour();
}

let audioCtx = null;
let analyser = null;
let audioData = null;
let audioStream = null;
const bands = { low: 0, mid: 0, high: 0 };

let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let recStartTime = 0;
let recTimerInterval = null;

let lastTime = performance.now();
let frames = 0;
let currentFps = 0;

camBtn.classList.add('is-standby');

function updateSliderFill(el) {
  const min = parseFloat(el.min);
  const max = parseFloat(el.max);
  el.style.setProperty('--pct', `${((parseFloat(el.value) - min) / (max - min)) * 100}%`);
}

function drawRoundedRect(targetCtx, x, y, w, h, r) {
  targetCtx.beginPath();
  if (typeof targetCtx.roundRect === 'function') targetCtx.roundRect(x, y, w, h, r);
  else targetCtx.rect(x, y, w, h);
}

function drawImageCover(targetCtx, img, dx, dy, dw, dh) {
  const iw = img.width;
  const ih = img.height;
  if (!iw || !ih || dw <= 0 || dh <= 0) return;
  const imgRatio = iw / ih;
  const dstRatio = dw / dh;
  let sx = 0, sy = 0, sw = iw, sh = ih;
  if (imgRatio > dstRatio) { sw = ih * dstRatio; sx = (iw - sw) / 2; }
  else { sh = iw / dstRatio; sy = (ih - sh) / 2; }
  targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

const syncTorchUI = () => {
  torchBtn.classList.toggle('is-active', torchOn);
  floatingTorchBtn.classList.toggle('is-active', torchOn);
};
const showError = (msg) => { errorMsg.textContent = msg; errorMsg.hidden = false; };
const hideError = () => { errorMsg.hidden = true; };

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}

if (navigator.permissions?.query) {
  navigator.permissions.query({ name: 'camera' }).then(res => {
    if (res.state === 'granted' && !currentStream && !isFileSource) {
      startCamera();
    }
  }).catch(() => {});
}

collapseBtn.addEventListener('click', () => {
  const collapsed = controlPanel.classList.toggle('is-collapsed');
  collapseBtn.textContent = collapsed ? 'SHOW' : 'HIDE';
  collapseBtn.setAttribute('aria-expanded', String(!collapsed));
  floatingControls.hidden = !collapsed;
  zoomWrap.classList.toggle('is-lifted', collapsed);
  floatingRecBtn.disabled = recBtn.disabled;
  floatingTorchBtn.disabled = torchBtn.disabled;
});

function applyModeConfig(nextMode) {
  const cfg = MODE_CONFIG[nextMode || 'clean'];
  threshLabel.textContent = cfg.p1;
  areaLabel.textContent = cfg.p2;
  blobSubToggles.hidden = !cfg.usesBlobToggles;
  glitchSubToggles.hidden = nextMode !== 'glitch';
  diffSubToggles.hidden = nextMode !== 'diff';
  asciiSubToggles.hidden = nextMode !== 'ascii';
  slidersWrap.classList.toggle('is-inactive', nextMode === null);
  applyProcDimensions();
  updateTelemetryVisibility();
}

paletteBtn.addEventListener('click', () => setPaletteByStep(1));

function startRecTimer() {
  recStartTime = performance.now();
  recTimerEl.textContent = '00:00';
  recStatus.hidden = false;
  clearInterval(recTimerInterval);
  recTimerInterval = setInterval(() => {
    const s = Math.floor((performance.now() - recStartTime) / 1000);
    recTimerEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
}

function stopRecTimer() {
  clearInterval(recTimerInterval);
  recTimerInterval = null;
  recStatus.hidden = true;
}

modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.mode;
    mode = mode === target ? null : target;
    modeBtns.forEach(b => {
      const active = b.dataset.mode === mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    haptic(10);
    applyModeConfig(mode);
    if (mode === 'diff') { trailBuffer.fill(0); prevLuma = null; }
  });
});

threshInput.oninput = () => { threshVal.textContent = threshInput.value; updateSliderFill(threshInput); };
minAreaInput.oninput = () => { areaVal.textContent = minAreaInput.value; updateSliderFill(minAreaInput); };
blendInput.oninput = () => { blendVal.textContent = blendInput.value; updateSliderFill(blendInput); };
updateSliderFill(threshInput);
updateSliderFill(minAreaInput);
updateSliderFill(blendInput);
applyModeConfig(mode);

async function enableAudio() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showError('Este entorno no permite micrófono.');
    audioToggle.checked = false;
    return;
  }
  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    audioCtx.createMediaStreamSource(audioStream).connect(analyser);
    audioData = new Uint8Array(analyser.frequencyBinCount);
    hideError();
  } catch (err) {
    showError('Error de micrófono: ' + err.message);
    audioToggle.checked = false;
  }
}

function disableAudio() {
  if (audioStream) { audioStream.getTracks().forEach(t => t.stop()); audioStream = null; }
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  analyser = audioData = null;
  bands.low = bands.mid = bands.high = 0;
}

audioToggle.addEventListener('change', () => audioToggle.checked ? enableAudio() : disableAudio());

function updateAudioBands() {
  if (!analyser || !audioData) {
    bands.low *= 0.85; bands.mid *= 0.85; bands.high *= 0.85;
    return bands;
  }
  analyser.getByteFrequencyData(audioData);
  const len = audioData.length;
  let lSum = 0, mSum = 0, hSum = 0;
  for (let i = 0; i < 10; i++) lSum += audioData[i];
  for (let i = 10; i < 48; i++) mSum += audioData[i];
  for (let i = 48; i < len; i++) hSum += audioData[i];
  bands.low = bands.low * 0.62 + Math.min(1, (lSum / 10 / 255) * 1.6) * 0.38;
  bands.mid = bands.mid * 0.65 + Math.min(1, (mSum / 38 / 255) * 2.2) * 0.35;
  bands.high = bands.high * 0.6 + Math.min(1, (hSum / (len - 48) / 255) * 3.0) * 0.4;
  return bands;
}

function stopStream() {
  if (currentStream) { currentStream.getTracks().forEach(t => t.stop()); currentStream = null; }
  torchOn = false;
  syncTorchUI();
  torchBtn.disabled = floatingTorchBtn.disabled = true;
  releaseWakeLock();
  if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
}

async function toggleTorch() {
  const track = currentStream?.getVideoTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !torchOn }] });
    torchOn = !torchOn;
    syncTorchUI();
  } catch {
    showError('No se pudo activar la linterna.');
  }
}

torchBtn.addEventListener('click', toggleTorch);
floatingTorchBtn.addEventListener('click', toggleTorch);

async function startCamera(deviceId) {
  hideError();
  stopStream();
  isFileSource = false;
  playPauseBtn.hidden = true;
  trackedBlobs = [];
  prevLuma = null;
  trailBuffer.fill(0);

  if (!navigator.mediaDevices?.getUserMedia) {
    showError('Este entorno no permite cámara. Abrí la app desde HTTPS (GitHub Pages).');
    return;
  }

  const videoConstraints = deviceId
    ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    : { facingMode: { ideal: facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } };

  try {
    currentStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    video.srcObject = currentStream;
    await video.play();
    const track = currentStream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      torchBtn.disabled = floatingTorchBtn.disabled = !track.getCapabilities().torch;
    }
    if (facingMode === 'environment') detectBackCameras();
    else zoom05Btn.hidden = true;
    standbyHint.hidden = true;
    zoomWrap.hidden = false;
    camBtn.classList.remove('is-standby');
    recBtn.disabled = floatingRecBtn.disabled = snapBtn.disabled = false;
    requestWakeLock();
    loop();
  } catch (err) {
    if (err.name !== 'AbortError') {
      showError('Error de cámara: ' + err.message);
    }
  }
}

camBtn.addEventListener('click', () => { usingWideLens = false; startCamera(); });
switchBtn.addEventListener('click', () => {
  facingMode = facingMode === 'environment' ? 'user' : 'environment';
  usingWideLens = false;
  zoomLevel = 1;
  updateZoomButtonsUI();
  startCamera();
});

videoInput.addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  hideError();
  stopStream();
  if (currentFileUrl) {
    URL.revokeObjectURL(currentFileUrl);
    currentFileUrl = null;
  }
  isFileSource = true;
  trackedBlobs = [];
  prevLuma = null;
  trailBuffer.fill(0);
  video.srcObject = null;
  currentFileUrl = URL.createObjectURL(file);
  video.src = currentFileUrl;
  video.onloadedmetadata = () => {
    video.play();
    standbyHint.hidden = true;
    zoomWrap.hidden = true;
    camBtn.classList.remove('is-standby');
    recBtn.disabled = floatingRecBtn.disabled = snapBtn.disabled = false;
    playPauseBtn.textContent = 'PAUSE';
    playPauseBtn.hidden = false;
    loop();
  };
});

playPauseBtn.addEventListener('click', () => {
  if (!isFileSource) return;
  if (video.paused) { video.play(); playPauseBtn.textContent = 'PAUSE'; }
  else { video.pause(); playPauseBtn.textContent = 'PLAY'; }
});

snapBtn.addEventListener('click', () => {
  if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) return;
  recCtx.drawImage(canvas, 0, 0, OUT_W, OUT_H);
  if (uiToggle.checked) {
    drawUiOverlay(recCtx, parseInt(threshInput.value, 10), parseInt(minAreaInput.value, 10), PALETTES[paletteKey]);
  }
  haptic(18);
  const a = document.createElement('a');
  a.download = `dd-filter-${Date.now()}.png`;
  a.href = recCanvas.toDataURL('image/png');
  a.click();
});

function pickMimeType() {
  return [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp9',
    'video/webm'
  ].find(m => MediaRecorder.isTypeSupported(m)) || '';
}

function toggleRecording() {
  if (recBtn.disabled) return;
  if (!isRecording) {
    const tracks = [...recCanvas.captureStream(30).getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const mime = pickMimeType();
    const recOpts = mime
      ? { mimeType: mime, videoBitsPerSecond: 8_000_000 }
      : { videoBitsPerSecond: 8_000_000 };
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(new MediaStream(tracks), recOpts);
    mediaRecorder.ondataavailable = (e) => { if (e.data?.size > 0) recordedChunks.push(e.data); };
    mediaRecorder.onstop = () => {
      const ext = mime.startsWith('video/mp4') ? 'mp4' : 'webm';
      const url = URL.createObjectURL(new Blob(recordedChunks, { type: mime || 'video/webm' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `dd-filter-${Date.now()}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    mediaRecorder.start();
    isRecording = true;
    aspectBtn.disabled = true;
    haptic(22);
    recBtn.textContent = 'STOP';
    recBtn.classList.add('is-recording');
    floatingRecBtn.classList.add('is-recording');
    startRecTimer();
  } else {
    mediaRecorder.stop();
    isRecording = false;
    aspectBtn.disabled = false;
    haptic(14);
    recBtn.textContent = 'REC';
    recBtn.classList.remove('is-recording');
    floatingRecBtn.classList.remove('is-recording');
    stopRecTimer();
  }
}

recBtn.addEventListener('click', toggleRecording);
floatingRecBtn.addEventListener('click', toggleRecording);

function drawCover(targetCtx, targetW, targetH, forceInvert) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const videoRatio = vw / vh;
  const targetRatio = targetW / targetH;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (videoRatio > targetRatio) { sw = vh * targetRatio; sx = (vw - sw) / 2; }
  else { sh = vw / targetRatio; sy = (vh - sh) / 2; }
  if (!isFileSource && zoomLevel > 1) {
    const zsw = sw / zoomLevel;
    const zsh = sh / zoomLevel;
    sx += (sw - zsw) / 2; sy += (sh - zsh) / 2; sw = zsw; sh = zsh;
  }
  targetCtx.save();
  if (!isFileSource && facingMode === 'user') { targetCtx.translate(targetW, 0); targetCtx.scale(-1, 1); }
  targetCtx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  targetCtx.restore();

  if (forceInvert && targetCtx !== procCtx) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'difference';
    targetCtx.fillStyle = '#ffffff';
    targetCtx.fillRect(0, 0, targetW, targetH);
    targetCtx.restore();
  }
}

function applyCyanotypeGrade(targetCtx) {
  targetCtx.save();
  targetCtx.globalCompositeOperation = 'multiply';
  const ox = Math.floor(Math.random() * 24);
  const oy = Math.floor(Math.random() * 24);
  targetCtx.drawImage(cyanTexCanvas, -ox, -oy, OUT_W + ox, OUT_H + oy);
  targetCtx.restore();
}

function captureBlobEcho(det, sourceCanvas) {
  const sx = Math.max(0, Math.floor(det.x * OUT_W));
  const sy = Math.max(0, Math.floor(det.y * OUT_H));
  const sw = Math.max(8, Math.min(OUT_W - sx, Math.floor(det.w * OUT_W)));
  const sh = Math.max(8, Math.min(OUT_H - sy, Math.floor(det.h * OUT_H)));
  const scale = Math.min(1, ECHO_MAX_DIM / Math.max(sw, sh));
  const snap = document.createElement('canvas');
  snap.width = Math.max(4, Math.round(sw * scale));
  snap.height = Math.max(4, Math.round(sh * scale));
  snap.getContext('2d').drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, snap.width, snap.height);
  return snap;
}

function getLumaArray(imgData, effectiveInvert) {
  const d = imgData.data;
  const len = PROC_W * PROC_H;
  const luma = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    const v = d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114;
    luma[i] = effectiveInvert ? 255 - v : v;
  }
  return luma;
}

function findBlobs(luma, threshold, minArea, isMicro) {
  const len = PROC_W * PROC_H;
  const maxBlobArea = isMicro ? Math.floor(len * 0.015) : Math.floor(len * 0.22);
  const limit = isMicro ? MAX_MICRO_BLOBS : MAX_BLOBS;
  const scaledMinArea = isMicro
    ? Math.max(2, Math.round(minArea * 0.25))
    : Math.max(2, Math.round(minArea * 0.45));

  blobMask.fill(0);
  blobVisited.fill(0);
  for (let i = 0; i < len; i++) if (luma[i] >= threshold) blobMask[i] = 1;

  const blobs = [];
  for (let y = 0; y < PROC_H; y++) {
    for (let x = 0; x < PROC_W; x++) {
      const i = y * PROC_W + x;
      if (blobMask[i] && !blobVisited[i]) {
        let minX = x, maxX = x, minY = y, maxY = y, sumX = 0, sumY = 0, area = 0;
        blobStack.length = 0;
        blobStack.push(i);
        blobVisited[i] = 1;
        while (blobStack.length > 0) {
          const curr = blobStack.pop();
          const cx = curr % PROC_W;
          const cy = (curr - cx) / PROC_W;
          area++; sumX += cx; sumY += cy;
          if (cx < minX) minX = cx; if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy; if (cy > maxY) maxY = cy;
          if (cx > 0 && blobMask[curr - 1] && !blobVisited[curr - 1]) { blobVisited[curr - 1] = 1; blobStack.push(curr - 1); }
          if (cx < PROC_W - 1 && blobMask[curr + 1] && !blobVisited[curr + 1]) { blobVisited[curr + 1] = 1; blobStack.push(curr + 1); }
          if (cy > 0 && blobMask[curr - PROC_W] && !blobVisited[curr - PROC_W]) { blobVisited[curr - PROC_W] = 1; blobStack.push(curr - PROC_W); }
          if (cy < PROC_H - 1 && blobMask[curr + PROC_W] && !blobVisited[curr + PROC_W]) { blobVisited[curr + PROC_W] = 1; blobStack.push(curr + PROC_W); }
        }
        if (area >= scaledMinArea && area <= maxBlobArea) {
          blobs.push({
            x: minX / PROC_W, y: minY / PROC_H,
            w: (maxX - minX + 1) / PROC_W, h: (maxY - minY + 1) / PROC_H,
            cx: (sumX / area) / PROC_W, cy: (sumY / area) / PROC_H, area
          });
        }
      }
    }
  }
  if (blobs.length > limit) {
    blobs.sort((a, b) => b.area - a.area);
    blobs.length = limit;
  }
  return blobs;
}

function updateTracking(detections, echoSourceCanvas, isMicro) {
  const limit = isMicro ? MAX_MICRO_BLOBS : MAX_BLOBS;
  const maxDist = isMicro ? 0.14 : 0.18;
  const matched = new Set();
  for (const tb of trackedBlobs) {
    let bestIdx = -1, bestDist = maxDist;
    for (let i = 0; i < detections.length; i++) {
      if (matched.has(i)) continue;
      const d = Math.hypot(tb.cx - detections[i].cx, tb.cy - detections[i].cy);
      if (d < bestDist) { bestDist = d; bestIdx = i; }
    }
    if (bestIdx !== -1) {
      const det = detections[bestIdx];
      Object.assign(tb, det, { lost: 0 });
      if (!isMicro) {
        tb.trail.push({ x: det.cx, y: det.cy });
        if (tb.trail.length > MAX_TRAIL) tb.trail.shift();
      }
      if (echoSourceCanvas && !tb.snap) tb.snap = captureBlobEcho(det, echoSourceCanvas);
      matched.add(bestIdx);
    } else tb.lost++;
  }
  trackedBlobs = trackedBlobs.filter(tb => tb.lost <= (isMicro ? 3 : 4));
  for (let i = 0; i < detections.length; i++) {
    if (!matched.has(i) && trackedBlobs.length < limit) {
      const det = detections[i];
      trackedBlobs.push({
        id: nextId++, ...det, trail: isMicro ? [] : [{ x: det.cx, y: det.cy }], lost: 0,
        snap: echoSourceCanvas ? captureBlobEcho(det, echoSourceCanvas) : null
      });
    }
  }
}

function drawHudOverlay(targetCtx, b, pal) {
  targetCtx.save();
  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2;
  const mx = OUT_W / 2, my = OUT_H / 2;
  const crossSize = 30 + (audioToggle.checked ? b.high * 34 : 0);
  targetCtx.beginPath();
  targetCtx.moveTo(mx - crossSize, my); targetCtx.lineTo(mx + crossSize, my);
  targetCtx.moveTo(mx, my - crossSize); targetCtx.lineTo(mx, my + crossSize);
  targetCtx.stroke();

  targetCtx.strokeStyle = pal.grid;
  targetCtx.lineWidth = 1;
  for (let x = OUT_W / 4; x < OUT_W; x += OUT_W / 4) {
    targetCtx.beginPath(); targetCtx.moveTo(x, 0); targetCtx.lineTo(x, OUT_H); targetCtx.stroke();
  }
  for (let y = OUT_H / 6; y < OUT_H; y += OUT_H / 6) {
    targetCtx.beginPath(); targetCtx.moveTo(0, y); targetCtx.lineTo(OUT_W, y); targetCtx.stroke();
  }

  if (audioToggle.checked) {
    const baseY = OUT_H - 72, baseX = OUT_W - 156;
    targetCtx.font = '14px monospace';
    targetCtx.textAlign = 'center';
    [['L', b.low], ['M', b.mid], ['H', b.high]].forEach(([lbl, val], i) => {
      const x = baseX + i * 36, h = Math.round(val * 74);
      targetCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      targetCtx.fillRect(x, baseY - 74, 24, 74);
      targetCtx.fillStyle = pal.fg;
      targetCtx.fillRect(x, baseY - h, 24, h);
      targetCtx.fillText(lbl, x + 12, baseY + 18);
    });
    targetCtx.textAlign = 'left';
  }
  targetCtx.restore();
}

function drawUiOverlay(targetCtx, baseThresh, baseParam, pal) {
  targetCtx.save();
  const accent = pal.fg;
  const pad = 42;
  const cLen = 30;

  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2;
  targetCtx.beginPath();
  targetCtx.moveTo(pad, pad + cLen); targetCtx.lineTo(pad, pad); targetCtx.lineTo(pad + cLen, pad);
  targetCtx.moveTo(OUT_W - pad - cLen, pad); targetCtx.lineTo(OUT_W - pad, pad); targetCtx.lineTo(OUT_W - pad, pad + cLen);
  targetCtx.moveTo(pad, OUT_H - pad - cLen); targetCtx.lineTo(pad, OUT_H - pad); targetCtx.lineTo(pad + cLen, OUT_H - pad);
  targetCtx.moveTo(OUT_W - pad - cLen, OUT_H - pad); targetCtx.lineTo(OUT_W - pad, OUT_H - pad); targetCtx.lineTo(OUT_W - pad, OUT_H - pad - cLen);
  targetCtx.stroke();

  targetCtx.shadowColor = 'rgba(0, 0, 0, 0.78)';
  targetCtx.shadowBlur = 8;

  targetCtx.fillStyle = accent;
  targetCtx.font = '600 28px Cinzel, Georgia, serif';
  targetCtx.fillText('D.D FILTER', pad + 18, pad + 42);

  targetCtx.font = '18px monospace';
  targetCtx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  targetCtx.textAlign = 'right';
  const modeLabel = mode ? mode.toUpperCase() : 'RAW';
  const rightTelemetry = mode === 'blob'
    ? `${modeLabel} · ${blobCountEl.textContent}`
    : `${modeLabel} · ${pal.name}`;
  targetCtx.fillText(rightTelemetry, OUT_W - pad - 18, pad + 38);

  targetCtx.textAlign = 'left';
  targetCtx.font = '16px monospace';
  targetCtx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  targetCtx.fillText(`${aspectMode} · ${String(currentFps).padStart(2, '0')} FPS`, pad + 18, OUT_H - pad - 20);

  targetCtx.textAlign = 'right';
  targetCtx.fillText(`T${baseThresh} · P${baseParam}`, OUT_W - pad - 18, OUT_H - pad - 20);
  targetCtx.restore();
}

const ASCII_CLASSIC = ' .:-=+*#%@';
const ASCII_RUNES = ' .·ᛁᛚᛏᛃᚲᚾᛉᚱᚦᛒᚺᛗᛞᛟ';

function loop() {
  if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0) {
    const baseThresh = parseInt(threshInput.value, 10);
    const baseParam = parseInt(minAreaInput.value, 10);
    const blendAlpha = parseInt(blendInput.value, 10) / 100;
    const b = audioToggle.checked ? updateAudioBands() : { low: 0, mid: 0, high: 0 };
    const pal = PALETTES[paletteKey];
    const isCyan = paletteKey === 'cyan';
    const shouldAnalyze = (frameCounter % ANALYZE_EVERY === 0);
    frameCounter++;

    const bassInvertPulse = audioToggle.checked && b.low > 0.78;
    const effectiveInvert = bassInvertPulse ? !invertLuma : invertLuma;

    if (mode === null) {
      drawCover(ctx, OUT_W, OUT_H, effectiveInvert);
      if (isCyan) applyCyanotypeGrade(ctx);
    } else if (mode === 'glitch') {
      drawCover(fxCtx, OUT_W, OUT_H, effectiveInvert);
      if (isCyan) applyCyanotypeGrade(fxCtx);
      drawCover(ctx, OUT_W, OUT_H, effectiveInvert);
      if (isCyan) applyCyanotypeGrade(ctx);

      const isPulse = glitchPulse.checked;
      let activeGlitch = !isPulse;
      if (isPulse) {
        if (glitchBurstFrames > 0) {
          glitchBurstFrames--;
          activeGlitch = true;
        } else if ((audioToggle.checked && b.low > 0.62) || Math.random() < 0.025) {
          glitchBurstFrames = 4 + Math.floor(Math.random() * 5);
          activeGlitch = true;
        }
      }

      if (activeGlitch) {
        ctx.save();
        ctx.globalAlpha = blendAlpha;
        ctx.drawImage(fxCanvas, 0, 0, OUT_W, OUT_H);

        const effThresh = Math.min(245, baseThresh + (audioToggle.checked ? b.low * 100 : 0));
        const shift = Math.round((baseParam / 80) * 28) + 2 + Math.round(b.mid * 48);
        if (Math.random() < (effThresh / 245) * 0.75 + 0.15) {
          ctx.save();
          ctx.globalCompositeOperation = 'screen';
          ctx.globalAlpha = (0.28 + b.high * 0.25) * blendAlpha;
          ctx.drawImage(fxCanvas, shift, 0);
          ctx.drawImage(fxCanvas, -shift, 0);
          ctx.restore();
        }
        const sliceCount = Math.max(2, Math.round((effThresh / 245) * 18) + Math.round(b.low * 12));
        const maxOffset = Math.round((baseParam / 80) * 140) + 12 + Math.round(b.low * 180);
        for (let i = 0; i < sliceCount; i++) {
          if (Math.random() > (effThresh / 245) * 0.85) continue;
          const sy = Math.random() * OUT_H;
          const sh = 6 + Math.random() * (baseParam * 2.2 + b.mid * 30);
          ctx.drawImage(fxCanvas, 0, sy, OUT_W, sh, (Math.random() - 0.5) * 2 * maxOffset, sy, OUT_W, sh);
        }
        ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        for (let y = 0; y < OUT_H; y += 6) ctx.fillRect(0, y, OUT_W, 2);
        ctx.restore();
      }
    } else if (mode === 'blob') {
      const isMicro = showMicro.checked;
      const useEcho = !isMicro && showEcho.checked;
      if (shouldAnalyze) {
        drawCover(procCtx, PROC_W, PROC_H, false);
        const luma = getLumaArray(procCtx.getImageData(0, 0, PROC_W, PROC_H), effectiveInvert);
        const blobs = findBlobs(luma, Math.max(15, baseThresh - Math.round(b.low * 60)), baseParam, isMicro);
        if (useEcho) { drawCover(fxCtx, OUT_W, OUT_H, effectiveInvert); if (isCyan) applyCyanotypeGrade(fxCtx); }
        updateTracking(blobs, useEcho ? fxCanvas : null, isMicro);
      }
      drawCover(ctx, OUT_W, OUT_H, effectiveInvert);
      if (isCyan) applyCyanotypeGrade(ctx);

      ctx.save();
      ctx.globalAlpha = blendAlpha;

      if (isMicro) {
        ctx.strokeStyle = pal.fg;
        ctx.fillStyle = pal.fg;
        ctx.lineWidth = 2;
        ctx.font = '13px monospace';
        for (let i = 0; i < trackedBlobs.length; i++) {
          const bl = trackedBlobs[i];
          const bw = Math.max(MICRO_MIN_BOX_PX, bl.w * OUT_W);
          const bh = Math.max(MICRO_MIN_BOX_PX, bl.h * OUT_H);
          const bx = bl.cx * OUT_W - bw * 0.5;
          const by = bl.cy * OUT_H - bh * 0.5;
          ctx.strokeRect(bx, by, bw, bh);
          if (i < MAX_MICRO_LABELS) {
            ctx.fillText(String(bl.id), bx + 1, Math.max(14, by - 4));
          }
        }
      } else {
        ctx.strokeStyle = `rgba(${pal.trailRgb}, 0.22)`;
        ctx.lineWidth = 1.5 + b.mid * 2;
        for (const bl of trackedBlobs) {
          if (bl.trail.length > 1) {
            ctx.beginPath();
            ctx.moveTo(bl.trail[0].x * OUT_W, bl.trail[0].y * OUT_H);
            for (let i = 1; i < bl.trail.length; i++) ctx.lineTo(bl.trail[i].x * OUT_W, bl.trail[i].y * OUT_H);
            ctx.stroke();
          }
        }
        if (showLines.checked && trackedBlobs.length > 1) {
          ctx.strokeStyle = pal.line;
          ctx.lineWidth = 1.5 + b.mid * 3;
          ctx.beginPath();
          for (let i = 0; i < trackedBlobs.length; i++) {
            for (let j = i + 1; j < trackedBlobs.length; j++) {
              if (Math.hypot(trackedBlobs[i].cx - trackedBlobs[j].cx, trackedBlobs[i].cy - trackedBlobs[j].cy) <= MAX_PLEXUS_DIST) {
                ctx.moveTo(trackedBlobs[i].cx * OUT_W, trackedBlobs[i].cy * OUT_H);
                ctx.lineTo(trackedBlobs[j].cx * OUT_W, trackedBlobs[j].cy * OUT_H);
              }
            }
          }
          ctx.stroke();
        }
        const showCoords = trackedBlobs.length <= 4;
        const jitter = audioToggle.checked ? b.high * 8 : 0;
        for (const bl of trackedBlobs) {
          const bx = bl.x * OUT_W, by = bl.y * OUT_H, bw = bl.w * OUT_W, bh = bl.h * OUT_H;
          if (useEcho && bl.snap && bl.w * bl.h <= ECHO_MAX_VIEW_AREA) {
            ctx.save(); ctx.globalAlpha = 0.88 * blendAlpha; drawImageCover(ctx, bl.snap, bx, by, bw, bh); ctx.restore();
          }
          ctx.strokeStyle = pal.fg;
          ctx.lineWidth = 2.5 + b.low * 4;
          ctx.strokeRect(bx, by, bw, bh);
          const jx = (Math.random() - 0.5) * jitter, jy = (Math.random() - 0.5) * jitter;
          const label = `ID ${bl.id}`;
          ctx.font = '24px monospace';
          const labelTop = Math.max(118, by - 32 + jy);
          ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
          ctx.fillRect(bx + jx - 2, labelTop, ctx.measureText(label).width + 10, 28);
          ctx.fillStyle = pal.fg;
          ctx.fillText(label, bx + jx + 3, labelTop + 22);
          if (showCoords) {
            ctx.font = '18px monospace';
            ctx.fillText(`${bl.cx.toFixed(2)}, ${bl.cy.toFixed(2)}`, bx + jx, by + bh + 22 + jy);
          }
        }
      }
      ctx.restore();
      blobCountEl.textContent = `${String(trackedBlobs.length).padStart(2, '0')} BLOBS`;
    } else if (mode === 'diff') {
      if (shouldAnalyze || !prevLuma) {
        drawCover(procCtx, PROC_W, PROC_H, false);
        const luma = getLumaArray(procCtx.getImageData(0, 0, PROC_W, PROC_H), effectiveInvert);
        const outData = diffImgData.data;
        const decay = diffHold.checked
          ? 0.985
          : Math.min(0.92, 0.72 + (baseParam / 420) + (b.low * 0.1));
        const sens = Math.max(8, (baseThresh * 0.25) - (b.low * 16));
        for (let i = 0; i < luma.length; i++) {
          const diff = prevLuma ? Math.abs(luma[i] - prevLuma[i]) : 0;
          let next = trailBuffer[i] * decay;
          if (diff > sens) { const peak = Math.min(255, 165 + diff * 0.9); if (peak > next) next = peak; }
          trailBuffer[i] = next;
          const rawIdx = next | 0;
          const idx = effectiveInvert ? 255 - rawIdx : rawIdx;
          const p4 = i << 2;
          outData[p4] = paletteLutR[idx]; outData[p4 + 1] = paletteLutG[idx]; outData[p4 + 2] = paletteLutB[idx]; outData[p4 + 3] = 255;
        }
        prevLuma = luma;
        procCtx.putImageData(diffImgData, 0, 0);
      }
      if (blendAlpha < 1) {
        drawCover(ctx, OUT_W, OUT_H, effectiveInvert);
        if (isCyan) applyCyanotypeGrade(ctx);
      }
      ctx.save();
      ctx.globalAlpha = blendAlpha;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(procCanvas, 0, 0, OUT_W, OUT_H);
      ctx.restore();
    } else if (mode === 'ascii') {
      if (shouldAnalyze) {
        drawCover(procCtx, PROC_W, PROC_H, false);
        const luma = getLumaArray(procCtx.getImageData(0, 0, PROC_W, PROC_H), effectiveInvert);
        fxCtx.fillStyle = isCyan ? '#07193b' : '#000000';
        fxCtx.fillRect(0, 0, OUT_W, OUT_H);
        const useRunes = asciiRunes.checked;
        const chars = useRunes ? ASCII_RUNES : ASCII_CLASSIC;
        const step = Math.max(5, Math.min(22, Math.round(baseParam / 4) + 5 + Math.round(b.mid * 7)));
        const cellW = OUT_W / (PROC_W / (step / 2));
        const cellH = cellW * 1.15;
        fxCtx.fillStyle = pal.fg;
        fxCtx.font = useRunes
          ? `${Math.round(cellH)}px "Noto Sans Runic", monospace`
          : `${Math.round(cellH)}px monospace`;

        const minLuma = baseThresh * 0.22;
        for (let y = 0; y < OUT_H; y += cellH) {
          for (let x = 0; x < OUT_W; x += cellW) {
            const l = luma[Math.min(PROC_H - 1, Math.floor((y / OUT_H) * PROC_H)) * PROC_W + Math.min(PROC_W - 1, Math.floor((x / OUT_W) * PROC_W))];
            if (l > minLuma) {
              const norm = l / 255;
              if (useRunes) fxCtx.globalAlpha = 0.22 + norm * 0.78;
              fxCtx.fillText(chars[Math.min(chars.length - 1, Math.floor(norm * chars.length))], x, y);
            }
          }
        }
        fxCtx.globalAlpha = 1;
      }
      if (blendAlpha < 1) {
        drawCover(ctx, OUT_W, OUT_H, effectiveInvert);
        if (isCyan) applyCyanotypeGrade(ctx);
      }
      ctx.save();
      ctx.globalAlpha = blendAlpha;
      ctx.drawImage(fxCanvas, 0, 0, OUT_W, OUT_H);
      ctx.restore();
    }

    if (showHud.checked) drawHudOverlay(ctx, b, pal);
    if (isRecording) {
      recCtx.drawImage(canvas, 0, 0, OUT_W, OUT_H);
      if (uiToggle.checked) drawUiOverlay(recCtx, baseThresh, baseParam, pal);
    }

    frames++;
    const now = performance.now();
    if (now - lastTime >= 500) {
      currentFps = Math.round((frames * 1000) / (now - lastTime));
      fpsCounter.textContent = `${String(currentFps).padStart(2, '0')} FPS`;
      frames = 0;
      lastTime = now;
    }
  }
  animationId = requestAnimationFrame(loop);
}
