const video = document.getElementById('video');
const canvas = document.getElementById('output');
const ctx = canvas.getContext('2d');
const canvasFrame = document.getElementById('canvasFrame');

// Salida en Full HD vertical 9:16
const OUT_W = 1080;
const OUT_H = 1920;
canvas.width = OUT_W;
canvas.height = OUT_H;

// Canvas oculto solo para exportación (REC y SNAP)
const recCanvas = document.createElement('canvas');
recCanvas.width = OUT_W;
recCanvas.height = OUT_H;
const recCtx = recCanvas.getContext('2d');

// Canvas oculto solo para análisis
const PROC_W = 96;
const PROC_H = 170;
const procCanvas = document.createElement('canvas');
procCanvas.width = PROC_W;
procCanvas.height = PROC_H;
const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

// Buffer auxiliar para GLITCH y captura limpia de ECHO
const fxCanvas = document.createElement('canvas');
fxCanvas.width = OUT_W;
fxCanvas.height = OUT_H;
const fxCtx = fxCanvas.getContext('2d');

// Textura pre-renderizada de cianotipia (azul prusia + viñeta + grano analógico)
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

// UI
const statusText = document.getElementById('statusText');
const recDot = document.getElementById('recDot');
const recTimerEl = document.getElementById('recTimer');
const fpsCounter = document.getElementById('fpsCounter');
const blobCountEl = document.getElementById('blobCount');
const errorMsg = document.getElementById('errorMsg');
const playPauseBtn = document.getElementById('playPauseBtn');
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

// Zoom UI
const zoomWrap = document.getElementById('zoomWrap');
const zoomWheel = document.getElementById('zoomWheel');
const zoomWheelVal = document.getElementById('zoomWheelVal');
const zoomRange = document.getElementById('zoomRange');
const zoom05Btn = document.getElementById('zoom05Btn');
const zoom1Btn = document.getElementById('zoom1Btn');
const zoom2Btn = document.getElementById('zoom2Btn');

// Tour UI
const tourOverlay = document.getElementById('tourOverlay');
const tourBubble = document.getElementById('tourBubble');
const tourStepEl = document.getElementById('tourStep');
const tourTitleEl = document.getElementById('tourTitle');
const tourTextEl = document.getElementById('tourText');
const tourDontShow = document.getElementById('tourDontShow');
const tourSkipBtn = document.getElementById('tourSkipBtn');
const tourNextBtn = document.getElementById('tourNextBtn');

const modeBtns = document.querySelectorAll('.mode-btn');
const slidersWrap = document.getElementById('slidersWrap');
const blobSubToggles = document.getElementById('blobSubToggles');
const threshInput = document.getElementById('thresh');
const minAreaInput = document.getElementById('minArea');
const threshLabel = document.getElementById('threshLabel');
const areaLabel = document.getElementById('areaLabel');
const threshVal = document.getElementById('threshVal');
const areaVal = document.getElementById('areaVal');

const showLines = document.getElementById('showLines');
const showHud = document.getElementById('showHud');
const showEcho = document.getElementById('showEcho');
const audioToggle = document.getElementById('audioToggle');
const uiToggle = document.getElementById('uiToggle');
const torchBtn = document.getElementById('torchBtn');
const paletteBtn = document.getElementById('paletteBtn');
const paletteDot = document.getElementById('paletteDot');
const paletteName = document.getElementById('paletteName');

const camBtn = document.getElementById('camBtn');
const switchBtn = document.getElementById('switchBtn');
const snapBtn = document.getElementById('snapBtn');
const recBtn = document.getElementById('recBtn');
const videoInput = document.getElementById('videoInput');

// Configuración central por modo
const MODE_CONFIG = {
  clean: { p1: 'THRESH', p2: 'MIN AREA', usesBlobToggles: false },
  blob: { p1: 'THRESH', p2: 'MIN AREA', usesBlobToggles: true },
  glitch: { p1: 'FREQ', p2: 'SHIFT', usesBlobToggles: false },
  diff: { p1: 'SENS', p2: 'DECAY', usesBlobToggles: false },
  ascii: { p1: 'CUTOFF', p2: 'SCALE', usesBlobToggles: false }
};

// Paletas de color
const PALETTE_KEYS = ['mono', 'term', 'heat', 'red', 'cyan'];
const PALETTES = {
  mono: {
    name: 'MONO',
    fg: '#ffffff',
    line: 'rgba(255, 255, 255, 0.55)',
    hud: 'rgba(255, 255, 255, 0.42)',
    grid: 'rgba(255, 255, 255, 0.09)',
    trailRgb: '255, 255, 255',
    rgb: (v) => [v, v, v]
  },
  term: {
    name: 'TERM',
    fg: '#4dff88',
    line: 'rgba(77, 255, 136, 0.55)',
    hud: 'rgba(77, 255, 136, 0.48)',
    grid: 'rgba(77, 255, 136, 0.12)',
    trailRgb: '77, 255, 136',
    rgb: (v) => [v * 0.15, v, v * 0.48]
  },
  heat: {
    name: 'HEAT',
    fg: '#ffb347',
    line: 'rgba(255, 179, 71, 0.6)',
    hud: 'rgba(255, 120, 60, 0.52)',
    grid: 'rgba(255, 90, 50, 0.12)',
    trailRgb: '255, 179, 71',
    rgb: (v) => {
      const t = v / 255;
      if (t < 0.33) return [t * 3 * 120, 0, t * 3 * 180];
      if (t < 0.66) {
        const k = (t - 0.33) * 3;
        return [120 + k * 135, k * 110, 180 - k * 160];
      }
      const k = (t - 0.66) * 3;
      return [255, 110 + k * 145, 20 + k * 140];
    }
  },
  red: {
    name: 'RED',
    fg: '#ff3b3b',
    line: 'rgba(255, 59, 59, 0.58)',
    hud: 'rgba(255, 59, 59, 0.52)',
    grid: 'rgba(255, 59, 59, 0.12)',
    trailRgb: '255, 59, 59',
    rgb: (v) => [v, v * 0.12, v * 0.12]
  },
  cyan: {
    name: 'CYAN',
    fg: '#5bb5ff',
    line: 'rgba(166, 216, 255, 0.55)',
    hud: 'rgba(170, 220, 255, 0.62)',
    grid: 'rgba(130, 195, 255, 0.16)',
    trailRgb: '166, 216, 255',
    rgb: (v) => {
      const t = v / 255;
      if (t < 0.5) {
        const k = t * 2;
        return [9 + k * 19, 28 + k * 70, 66 + k * 112];
      }
      const k = (t - 0.5) * 2;
      return [28 + k * 188, 98 + k * 143, 178 + k * 77];
    }
  }
};

// LUT precalculada de 256 colores para DIFF
const paletteLutR = new Uint8Array(256);
const paletteLutG = new Uint8Array(256);
const paletteLutB = new Uint8Array(256);

function rebuildPaletteLut(pal) {
  paletteLutR[0] = 0;
  paletteLutG[0] = 0;
  paletteLutB[0] = 0;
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
paletteDot.style.background = PALETTES[paletteKey].fg;
standbyDot.style.background = PALETTES[paletteKey].fg;

let mode = 'blob';
let facingMode = 'environment';
let currentStream = null;
let torchOn = false;
let isFileSource = false;
let animationId = null;

// Zoom + detección de lentes traseros (para 0.5x cuando el navegador lo expone)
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

  zoom1Btn.textContent = isOneActive ? exactLabel : '1';
  zoom2Btn.textContent = isTwoActive ? exactLabel : '2';
}

function showZoomWheel() {
  zoomWheel.hidden = false;
  clearTimeout(zoomWheelHideTimer);
}

function scheduleHideZoomWheel() {
  clearTimeout(zoomWheelHideTimer);
  zoomWheelHideTimer = setTimeout(() => {
    zoomWheel.hidden = true;
  }, 1600);
}

async function detectBackCameras() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const videos = devices.filter(d => d.kind === 'videoinput');
    const backs = videos.filter(d => /back|rear|environment/i.test(d.label));
    backCameraIds = backs.length >= 2 ? backs.map(d => d.deviceId) : [];
    zoom05Btn.hidden = backCameraIds.length < 2;
  } catch (e) {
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

zoom1Btn.addEventListener('click', () => {
  const needRestart = usingWideLens;
  usingWideLens = false;
  activeBackCamIdx = 0;
  zoomLevel = 1;
  updateZoomButtonsUI();
  if (needRestart && backCameraIds.length > 0) {
    startCamera(backCameraIds[0]);
  }
});

zoom2Btn.addEventListener('click', () => {
  const needRestart = usingWideLens;
  usingWideLens = false;
  activeBackCamIdx = 0;
  zoomLevel = 2;
  updateZoomButtonsUI();
  if (needRestart && backCameraIds.length > 0) {
    startCamera(backCameraIds[0]);
  }
});

[zoom05Btn, zoom1Btn, zoom2Btn].forEach(btn => {
  btn.addEventListener('pointerdown', () => {
    zoomHoldTimer = setTimeout(() => {
      showZoomWheel();
    }, 320);
  });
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

// Control de tasa de análisis
let frameCounter = 0;
const ANALYZE_EVERY = 3;

// Tracking optimizado + Estelas sutiles + ECHO
const MAX_TRAIL = 4;
const MAX_BLOBS = 8;
const MAX_PLEXUS_DIST = 0.42;
const MAX_BLOB_AREA = Math.floor(PROC_W * PROC_H * 0.22);
const ECHO_MAX_DIM = 260;
const ECHO_MAX_VIEW_AREA = 0.35;
let nextId = 1;
let trackedBlobs = [];

function setPaletteByStep(step) {
  const total = PALETTE_KEYS.length;
  paletteIdx = (paletteIdx + step + total) % total;
  paletteKey = PALETTE_KEYS[paletteIdx];
  const pal = PALETTES[paletteKey];
  paletteName.textContent = pal.name;
  paletteDot.style.background = pal.fg;
  standbyDot.style.background = pal.fg;
  rebuildPaletteLut(pal);

  for (const tb of trackedBlobs) {
    tb.snap = null;
  }

  paletteToastName.textContent = pal.name;
  paletteToastDot.style.background = pal.fg;
  paletteToast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    paletteToast.classList.remove('is-visible');
  }, 850);
}

// Swipe horizontal en el visor
let touchStartX = null;
let touchStartY = null;
const SWIPE_THRESHOLD = 48;

canvasFrame.addEventListener('touchstart', (e) => {
  if (
    e.touches.length !== 1 ||
    e.target.closest('#floatingControls') ||
    e.target.closest('#playPauseBtn') ||
    e.target.closest('#zoomWrap')
  ) {
    touchStartX = null;
    touchStartY = null;
    return;
  }
  const t = e.touches[0];
  touchStartX = t.clientX;
  touchStartY = t.clientY;
}, { passive: true });

canvasFrame.addEventListener('touchend', (e) => {
  if (touchStartX === null || touchStartY === null) return;
  const t = e.changedTouches[0];
  const dx = t.clientX - touchStartX;
  const dy = t.clientY - touchStartY;
  touchStartX = null;
  touchStartY = null;

  if (Math.abs(dx) >= SWIPE_THRESHOLD && Math.abs(dx) > Math.abs(dy) * 1.3) {
    setPaletteByStep(dx < 0 ? 1 : -1);
  }
}, { passive: true });

// ===================================================
// TOUR / INSTRUCTIVO (3D Tilt + Depth of Field leve)
// ===================================================
const TOUR_KEY = 'dd_filter_tour_skip_v2';
const TOUR_STEPS = [
  {
    title: 'Paletas por swipe',
    text: 'Deslizá horizontalmente sobre el visor para cambiar de color al instante (MONO, TERM, HEAT, RED, CYAN).'
  },
  {
    title: 'Filtros y sliders',
    text: 'Elegí BLOB, GLITCH, DIFF o ASCII. Los dos sliders cambian de función según el modo activo.'
  },
  {
    title: 'Zoom en el visor',
    text: 'Con la cámara activa podés tocar 1x / 2x (o 0.5 si tu celu lo soporta) y mantener apretado para abrir la rueda fina.'
  },
  {
    title: 'Modo limpio y captura',
    text: 'Tocá HIDE para ocultar el panel y grabar con flash a mano, o usá el ícono de obturador para guardar un PNG.'
  }
];
let tourIdx = 0;

let tiltActive = false;
let tiltRaf = null;
let targetRx = 0, targetRy = 0;
let currRx = 0, currRy = 0;
let targetDofX = 50, targetDofY = 50, targetDofOp = 0;
let currDofX = 50, currDofY = 50, currDofOp = 0;
const MAX_TILT = 7;

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function updateTargetsFromNorm(normX, normY) {
  targetRy = normX * MAX_TILT;
  targetRx = -normY * MAX_TILT;
  // El desenfoque apunta al borde/esquina que se aleja (opuesto al que se inclina hacia vos)
  targetDofX = 50 - normX * 50;
  targetDofY = 50 - normY * 50;
  const mag = Math.min(1, Math.hypot(normX, normY));
  targetDofOp = mag > 0.08 ? mag : 0;
}

function handleDeviceOrientation(e) {
  if (!tiltActive || e.gamma === null || e.beta === null) return;
  const normX = clamp(e.gamma / 30, -1, 1);
  const normY = clamp((e.beta - 45) / 30, -1, 1);
  updateTargetsFromNorm(normX, normY);
}

function handleTourPointerMove(e) {
  if (!tiltActive || !tourBubble) return;
  const rect = tourBubble.getBoundingClientRect();
  const nx = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1);
  const ny = clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1);
  updateTargetsFromNorm(nx, ny);
}

function handleTourPointerLeave() {
  targetRx = 0;
  targetRy = 0;
  targetDofX = 50;
  targetDofY = 50;
  targetDofOp = 0;
}

function tiltLoop() {
  if (!tiltActive || !tourBubble) return;
  currRx += (targetRx - currRx) * 0.12;
  currRy += (targetRy - currRy) * 0.12;
  currDofX += (targetDofX - currDofX) * 0.12;
  currDofY += (targetDofY - currDofY) * 0.12;
  currDofOp += (targetDofOp - currDofOp) * 0.12;

  tourBubble.style.setProperty('--rx', `${currRx.toFixed(2)}deg`);
  tourBubble.style.setProperty('--ry', `${currRy.toFixed(2)}deg`);
  tourBubble.style.setProperty('--dof-x', `${currDofX.toFixed(1)}%`);
  tourBubble.style.setProperty('--dof-y', `${currDofY.toFixed(1)}%`);
  tourBubble.style.setProperty('--dof-opacity', currDofOp.toFixed(2));

  tiltRaf = requestAnimationFrame(tiltLoop);
}

function startTourTilt() {
  if (tiltActive) return;
  tiltActive = true;
  window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
  if (tourOverlay) {
    tourOverlay.addEventListener('pointermove', handleTourPointerMove);
    tourOverlay.addEventListener('pointerleave', handleTourPointerLeave);
  }
  tiltLoop();
}

function stopTourTilt() {
  tiltActive = false;
  if (tiltRaf) {
    cancelAnimationFrame(tiltRaf);
    tiltRaf = null;
  }
  window.removeEventListener('deviceorientation', handleDeviceOrientation);
  if (tourOverlay) {
    tourOverlay.removeEventListener('pointermove', handleTourPointerMove);
    tourOverlay.removeEventListener('pointerleave', handleTourPointerLeave);
  }
}

function renderTourStep() {
  const s = TOUR_STEPS[tourIdx];
  if (!s) return;
  if (tourStepEl) tourStepEl.textContent = `0${tourIdx + 1} / 0${TOUR_STEPS.length}`;
  if (tourTitleEl) tourTitleEl.textContent = s.title;
  if (tourTextEl) tourTextEl.textContent = s.text;
  if (tourNextBtn) {
    tourNextBtn.textContent = tourIdx === TOUR_STEPS.length - 1 ? 'LISTO' : 'SIGUIENTE';
  }
}

function closeTour() {
  stopTourTilt();
  if (tourDontShow && tourDontShow.checked) {
    try {
      localStorage.setItem(TOUR_KEY, '1');
    } catch (e) {}
  }
  if (tourOverlay) {
    tourOverlay.hidden = true;
    tourOverlay.style.display = 'none';
  }
}

function openTour() {
  if (!tourOverlay) return;
  tourIdx = 0;
  if (tourDontShow) tourDontShow.checked = false;
  renderTourStep();
  tourOverlay.hidden = false;
  tourOverlay.style.display = 'flex';
  startTourTilt();
}

function shouldSkipTour() {
  try {
    return localStorage.getItem(TOUR_KEY) === '1';
  } catch (e) {
    return false;
  }
}

if (tourSkipBtn) {
  tourSkipBtn.addEventListener('click', closeTour);
}

if (tourNextBtn) {
  tourNextBtn.addEventListener('click', () => {
    if (tourIdx < TOUR_STEPS.length - 1) {
      tourIdx++;
      renderTourStep();
    } else {
      closeTour();
    }
  });
}

try {
  localStorage.removeItem('dd_filter_tour_done');
} catch (e) {}

if (!shouldSkipTour()) {
  openTour();
}

// Frame diff
let prevLuma = null;
let trailBuffer = new Float32Array(PROC_W * PROC_H);
let diffImgData = procCtx.createImageData(PROC_W, PROC_H);

// Audio reactivo por 3 bandas (LOW / MID / HIGH)
let audioCtx = null;
let analyser = null;
let audioData = null;
let audioStream = null;
let bands = { low: 0, mid: 0, high: 0 };

// Grabación y cronómetro
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;
let recStartTime = 0;
let recTimerInterval = null;

// FPS
let lastTime = performance.now();
let frames = 0;
let currentFps = 0;

camBtn.classList.add('is-standby');

function updateSliderFill(el) {
  const min = parseFloat(el.min);
  const max = parseFloat(el.max);
  const val = parseFloat(el.value);
  const pct = ((val - min) / (max - min)) * 100;
  el.style.setProperty('--pct', `${pct}%`);
}

function drawRoundedRect(targetCtx, x, y, w, h, r) {
  if (typeof targetCtx.roundRect === 'function') {
    targetCtx.beginPath();
    targetCtx.roundRect(x, y, w, h, r);
  } else {
    targetCtx.beginPath();
    targetCtx.rect(x, y, w, h);
  }
}

function drawImageCover(targetCtx, img, dx, dy, dw, dh) {
  const iw = img.width;
  const ih = img.height;
  if (!iw || !ih || dw <= 0 || dh <= 0) return;
  const imgRatio = iw / ih;
  const dstRatio = dw / dh;
  let sx = 0, sy = 0, sw = iw, sh = ih;

  if (imgRatio > dstRatio) {
    sw = ih * dstRatio;
    sx = (iw - sw) / 2;
  } else {
    sh = iw / dstRatio;
    sy = (ih - sh) / 2;
  }
  targetCtx.drawImage(img, sx, sy, sw, sh, dx, dy, dw, dh);
}

function syncTorchUI() {
  torchBtn.classList.toggle('is-active', torchOn);
  floatingTorchBtn.classList.toggle('is-active', torchOn);
}

// Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

// Colapsar / expandir panel inferior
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
  slidersWrap.classList.toggle('is-inactive', nextMode === null);
}

paletteBtn.addEventListener('click', () => {
  setPaletteByStep(1);
});

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const mins = String(Math.floor(totalSec / 60)).padStart(2, '0');
  const secs = String(totalSec % 60).padStart(2, '0');
  return `${mins}:${secs}`;
}

function startRecTimer() {
  recStartTime = performance.now();
  recTimerEl.textContent = '00:00';
  recTimerEl.hidden = false;
  recDot.hidden = false;
  clearInterval(recTimerInterval);
  recTimerInterval = setInterval(() => {
    recTimerEl.textContent = formatTime(performance.now() - recStartTime);
  }, 250);
}

function stopRecTimer() {
  clearInterval(recTimerInterval);
  recTimerInterval = null;
  recTimerEl.hidden = true;
  recDot.hidden = true;
}

modeBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const target = btn.dataset.mode;
    if (mode === target) {
      mode = null;
      modeBtns.forEach(b => {
        b.classList.remove('is-active');
        b.setAttribute('aria-selected', 'false');
      });
    } else {
      mode = target;
      modeBtns.forEach(b => {
        const active = b.dataset.mode === target;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', String(active));
      });
    }
    applyModeConfig(mode);
    if (mode === 'diff') {
      trailBuffer.fill(0);
      prevLuma = null;
    }
  });
});

threshInput.oninput = () => {
  threshVal.textContent = threshInput.value;
  updateSliderFill(threshInput);
};
minAreaInput.oninput = () => {
  areaVal.textContent = minAreaInput.value;
  updateSliderFill(minAreaInput);
};

updateSliderFill(threshInput);
updateSliderFill(minAreaInput);
applyModeConfig(mode);

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.hidden = false;
}

function hideError() {
  errorMsg.hidden = true;
}

async function enableAudio() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError('Este entorno no permite micrófono.');
    audioToggle.checked = false;
    return;
  }
  try {
    audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    audioCtx = new AudioContextClass();
    const source = audioCtx.createMediaStreamSource(audioStream);
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    source.connect(analyser);
    audioData = new Uint8Array(analyser.frequencyBinCount);
    hideError();
  } catch (err) {
    showError('Error de micrófono: ' + err.message);
    audioToggle.checked = false;
  }
}

function disableAudio() {
  if (audioStream) {
    audioStream.getTracks().forEach(t => t.stop());
    audioStream = null;
  }
  if (audioCtx) {
    audioCtx.close().catch(() => {});
    audioCtx = null;
  }
  analyser = null;
  audioData = null;
  bands.low = 0;
  bands.mid = 0;
  bands.high = 0;
}

audioToggle.addEventListener('change', () => {
  if (audioToggle.checked) {
    enableAudio();
  } else {
    disableAudio();
  }
});

function updateAudioBands() {
  if (!analyser || !audioData) {
    bands.low *= 0.85;
    bands.mid *= 0.85;
    bands.high *= 0.85;
    return bands;
  }
  analyser.getByteFrequencyData(audioData);
  const len = audioData.length;
  const lowEnd = 10;
  const midEnd = 48;

  let lSum = 0, mSum = 0, hSum = 0;
  for (let i = 0; i < lowEnd; i++) lSum += audioData[i];
  for (let i = lowEnd; i < midEnd; i++) mSum += audioData[i];
  for (let i = midEnd; i < len; i++) hSum += audioData[i];

  const lRaw = Math.min(1, (lSum / lowEnd / 255) * 1.6);
  const mRaw = Math.min(1, (mSum / (midEnd - lowEnd) / 255) * 2.2);
  const hRaw = Math.min(1, (hSum / (len - midEnd) / 255) * 3.0);

  bands.low = bands.low * 0.62 + lRaw * 0.38;
  bands.mid = bands.mid * 0.65 + mRaw * 0.35;
  bands.high = bands.high * 0.6 + hRaw * 0.4;
  return bands;
}

function stopStream() {
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }
  torchOn = false;
  syncTorchUI();
  torchBtn.disabled = true;
  floatingTorchBtn.disabled = true;
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
}

function checkTorchSupport(stream) {
  const track = stream.getVideoTracks()[0];
  if (!track || typeof track.getCapabilities !== 'function') {
    torchBtn.disabled = true;
    floatingTorchBtn.disabled = true;
    return;
  }
  const caps = track.getCapabilities();
  const unsupported = !caps.torch;
  torchBtn.disabled = unsupported;
  floatingTorchBtn.disabled = unsupported;
}

async function toggleTorch() {
  if (!currentStream) return;
  const track = currentStream.getVideoTracks()[0];
  if (!track) return;
  const nextState = !torchOn;
  try {
    await track.applyConstraints({ advanced: [{ torch: nextState }] });
    torchOn = nextState;
    syncTorchUI();
  } catch (err) {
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

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    showError('Este entorno no permite cámara. Abrí la app desde HTTPS (GitHub Pages).');
    return;
  }

  const videoConstraints = deviceId
    ? { deviceId: { exact: deviceId }, width: { ideal: 1080 }, height: { ideal: 1920 } }
    : { facingMode: { ideal: facingMode }, width: { ideal: 1080 }, height: { ideal: 1920 } };

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false
    });
    currentStream = stream;
    video.srcObject = stream;
    await video.play();
    checkTorchSupport(stream);
    if (facingMode === 'environment') {
      detectBackCameras();
    } else {
      zoom05Btn.hidden = true;
    }
    standbyHint.hidden = true;
    zoomWrap.hidden = false;
    statusText.textContent = 'LIVE';
    camBtn.classList.remove('is-standby');
    recBtn.disabled = false;
    floatingRecBtn.disabled = false;
    snapBtn.disabled = false;
    loop();
  } catch (err) {
    showError('Error de cámara: ' + err.message);
  }
}

camBtn.addEventListener('click', () => {
  usingWideLens = false;
  startCamera();
});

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
  isFileSource = true;
  trackedBlobs = [];
  prevLuma = null;
  trailBuffer.fill(0);

  video.srcObject = null;
  video.src = URL.createObjectURL(file);
  video.onloadedmetadata = () => {
    video.play();
    standbyHint.hidden = true;
    zoomWrap.hidden = true;
    statusText.textContent = 'FILE';
    camBtn.classList.remove('is-standby');
    recBtn.disabled = false;
    floatingRecBtn.disabled = false;
    snapBtn.disabled = false;
    playPauseBtn.textContent = 'PAUSE';
    playPauseBtn.hidden = false;
    loop();
  };
});

playPauseBtn.addEventListener('click', () => {
  if (!isFileSource) return;
  if (video.paused) {
    video.play();
    playPauseBtn.textContent = 'PAUSE';
  } else {
    video.pause();
    playPauseBtn.textContent = 'PLAY';
  }
});

// Captura instantánea en PNG
snapBtn.addEventListener('click', () => {
  if (video.readyState < 2) return;
  recCtx.drawImage(canvas, 0, 0, OUT_W, OUT_H);
  if (uiToggle.checked) {
    drawUiOverlay(
      recCtx,
      parseInt(threshInput.value, 10),
      parseInt(minAreaInput.value, 10),
      PALETTES[paletteKey]
    );
  }
  const link = document.createElement('a');
  link.download = `dd-filter-${Date.now()}.png`;
  link.href = recCanvas.toDataURL('image/png');
  link.click();
});

function pickMimeType() {
  const candidates = [
    'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp9',
    'video/webm'
  ];
  return candidates.find(m => MediaRecorder.isTypeSupported(m)) || '';
}

function toggleRecording() {
  if (recBtn.disabled) return;
  if (!isRecording) {
    const canvasStream = recCanvas.captureStream(30);
    const tracks = [...canvasStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    const mixedStream = new MediaStream(tracks);
    const mime = pickMimeType();
    const isMp4 = mime.startsWith('video/mp4');

    recordedChunks = [];
    mediaRecorder = mime
      ? new MediaRecorder(mixedStream, { mimeType: mime })
      : new MediaRecorder(mixedStream);

    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const ext = isMp4 ? 'mp4' : 'webm';
      const blob = new Blob(recordedChunks, { type: mime || 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dd-filter-${Date.now()}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    mediaRecorder.start();
    isRecording = true;
    recBtn.textContent = 'STOP';
    recBtn.classList.add('is-recording');
    floatingRecBtn.classList.add('is-recording');
    statusText.textContent = 'REC';
    startRecTimer();
  } else {
    mediaRecorder.stop();
    isRecording = false;
    recBtn.textContent = 'REC';
    recBtn.classList.remove('is-recording');
    floatingRecBtn.classList.remove('is-recording');
    stopRecTimer();
    statusText.textContent = currentStream ? 'LIVE' : 'FILE';
  }
}

recBtn.addEventListener('click', toggleRecording);
floatingRecBtn.addEventListener('click', toggleRecording);

function drawCover(targetCtx, targetW, targetH) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) return;
  const videoRatio = vw / vh;
  const targetRatio = targetW / targetH;
  let sx = 0, sy = 0, sw = vw, sh = vh;

  if (videoRatio > targetRatio) {
    sw = vh * targetRatio;
    sx = (vw - sw) / 2;
  } else {
    sh = vw / targetRatio;
    sy = (vh - sh) / 2;
  }

  if (!isFileSource && zoomLevel > 1) {
    const zsw = sw / zoomLevel;
    const zsh = sh / zoomLevel;
    sx += (sw - zsw) / 2;
    sy += (sh - zsh) / 2;
    sw = zsw;
    sh = zsh;
  }

  targetCtx.save();
  if (!isFileSource && facingMode === 'user') {
    targetCtx.translate(targetW, 0);
    targetCtx.scale(-1, 1);
  }
  targetCtx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  targetCtx.restore();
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
  const sCtx = snap.getContext('2d');
  sCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, snap.width, snap.height);
  return snap;
}

function getLumaArray(imgData) {
  const d = imgData.data;
  const len = PROC_W * PROC_H;
  const luma = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    luma[i] = d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114;
  }
  return luma;
}

function findBlobs(luma, threshold, minArea) {
  const len = PROC_W * PROC_H;
  const mask = new Uint8Array(len);
  const visited = new Uint8Array(len);
  const scaledMinArea = Math.max(2, Math.round(minArea * 0.45));

  for (let i = 0; i < len; i++) {
    if (luma[i] >= threshold) {
      mask[i] = 1;
    }
  }

  const blobs = [];
  const stack = [];

  for (let y = 0; y < PROC_H; y++) {
    for (let x = 0; x < PROC_W; x++) {
      const i = y * PROC_W + x;
      if (mask[i] === 1 && !visited[i]) {
        let minX = x, maxX = x, minY = y, maxY = y;
        let sumX = 0, sumY = 0, area = 0;
        stack.push(i);
        visited[i] = 1;

        while (stack.length > 0) {
          const curr = stack.pop();
          const cx = curr % PROC_W;
          const cy = (curr - cx) / PROC_W;
          area++;
          sumX += cx;
          sumY += cy;
          if (cx < minX) minX = cx;
          if (cx > maxX) maxX = cx;
          if (cy < minY) minY = cy;
          if (cy > maxY) maxY = cy;

          if (cx > 0 && mask[curr - 1] && !visited[curr - 1]) { visited[curr - 1] = 1; stack.push(curr - 1); }
          if (cx < PROC_W - 1 && mask[curr + 1] && !visited[curr + 1]) { visited[curr + 1] = 1; stack.push(curr + 1); }
          if (cy > 0 && mask[curr - PROC_W] && !visited[curr - PROC_W]) { visited[curr - PROC_W] = 1; stack.push(curr - PROC_W); }
          if (cy < PROC_H - 1 && mask[curr + PROC_W] && !visited[curr + PROC_W]) { visited[curr + PROC_W] = 1; stack.push(curr + PROC_W); }
        }

        if (area >= scaledMinArea && area <= MAX_BLOB_AREA) {
          blobs.push({
            x: minX / PROC_W,
            y: minY / PROC_H,
            w: (maxX - minX + 1) / PROC_W,
            h: (maxY - minY + 1) / PROC_H,
            cx: (sumX / area) / PROC_W,
            cy: (sumY / area) / PROC_H,
            area
          });
        }
      }
    }
  }

  if (blobs.length > MAX_BLOBS) {
    blobs.sort((a, b) => b.area - a.area);
    blobs.length = MAX_BLOBS;
  }

  return blobs;
}

function updateTracking(detections, echoSourceCanvas) {
  const maxDist = 0.18;
  const matched = new Set();

  for (const tb of trackedBlobs) {
    let bestIdx = -1;
    let bestDist = maxDist;
    for (let i = 0; i < detections.length; i++) {
      if (matched.has(i)) continue;
      const d = Math.hypot(tb.cx - detections[i].cx, tb.cy - detections[i].cy);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = i;
      }
    }
    if (bestIdx !== -1) {
      const det = detections[bestIdx];
      tb.x = det.x; tb.y = det.y; tb.w = det.w; tb.h = det.h;
      tb.cx = det.cx; tb.cy = det.cy; tb.area = det.area;
      tb.trail.push({ x: det.cx, y: det.cy });
      if (tb.trail.length > MAX_TRAIL) tb.trail.shift();
      tb.lost = 0;
      if (echoSourceCanvas && !tb.snap) {
        tb.snap = captureBlobEcho(det, echoSourceCanvas);
      }
      matched.add(bestIdx);
    } else {
      tb.lost++;
    }
  }

  trackedBlobs = trackedBlobs.filter(tb => tb.lost <= 4);
  for (let i = 0; i < detections.length; i++) {
    if (!matched.has(i) && trackedBlobs.length < MAX_BLOBS) {
      const det = detections[i];
      trackedBlobs.push({
        id: nextId++,
        ...det,
        trail: [{ x: det.cx, y: det.cy }],
        lost: 0,
        snap: echoSourceCanvas ? captureBlobEcho(det, echoSourceCanvas) : null
      });
    }
  }
}

function drawHudOverlay(targetCtx, b, pal) {
  targetCtx.save();
  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2;

  const mx = OUT_W / 2;
  const my = OUT_H / 2;
  const crossSize = 30 + (audioToggle.checked ? b.high * 34 : 0);
  targetCtx.beginPath();
  targetCtx.moveTo(mx - crossSize, my); targetCtx.lineTo(mx + crossSize, my);
  targetCtx.moveTo(mx, my - crossSize); targetCtx.lineTo(mx, my + crossSize);
  targetCtx.stroke();

  targetCtx.strokeStyle = pal.grid;
  targetCtx.lineWidth = 1;
  for (let x = OUT_W / 4; x < OUT_W; x += OUT_W / 4) {
    targetCtx.beginPath();
    targetCtx.moveTo(x, 0); targetCtx.lineTo(x, OUT_H);
    targetCtx.stroke();
  }
  for (let y = OUT_H / 6; y < OUT_H; y += OUT_H / 6) {
    targetCtx.beginPath();
    targetCtx.moveTo(0, y); targetCtx.lineTo(OUT_W, y);
    targetCtx.stroke();
  }

  if (audioToggle.checked) {
    const baseY = OUT_H - 54;
    const baseX = OUT_W - 140;
    const barW = 24;
    const maxH = 74;
    const items = [
      ['L', b.low],
      ['M', b.mid],
      ['H', b.high]
    ];
    targetCtx.font = '14px monospace';
    targetCtx.textAlign = 'center';
    items.forEach(([lbl, val], i) => {
      const x = baseX + i * 36;
      const h = Math.round(val * maxH);
      targetCtx.fillStyle = 'rgba(255, 255, 255, 0.16)';
      targetCtx.fillRect(x, baseY - maxH, barW, maxH);
      targetCtx.fillStyle = pal.fg;
      targetCtx.fillRect(x, baseY - h, barW, h);
      targetCtx.fillText(lbl, x + barW / 2, baseY + 18);
    });
    targetCtx.textAlign = 'left';
  }
  targetCtx.restore();
}

function drawUiOverlay(targetCtx, baseThresh, baseParam, pal) {
  targetCtx.save();
  const cfg = MODE_CONFIG[mode || 'clean'];
  const topH = 98;
  const botH = 290;
  const accent = pal.fg;

  targetCtx.fillStyle = 'rgba(0, 0, 0, 0.88)';
  targetCtx.fillRect(0, 0, OUT_W, topH);
  targetCtx.strokeStyle = '#262626';
  targetCtx.lineWidth = 2;
  targetCtx.beginPath();
  targetCtx.moveTo(0, topH); targetCtx.lineTo(OUT_W, topH);
  targetCtx.stroke();

  targetCtx.fillStyle = accent;
  targetCtx.font = '600 30px Cinzel, Georgia, serif';
  targetCtx.fillText('D.D FILTER', 36, 60);

  if (isRecording) {
    const blinkOn = Math.floor(performance.now() / 500) % 2 === 0;
    targetCtx.fillStyle = blinkOn ? '#c93b3b' : 'rgba(201, 59, 59, 0.25)';
    targetCtx.beginPath();
    targetCtx.arc(286, 49, 8, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#f08a8a';
    targetCtx.font = '20px monospace';
    targetCtx.fillText(`REC ${recTimerEl.textContent}`, 304, 56);
    targetCtx.fillStyle = accent;
    targetCtx.beginPath();
    targetCtx.arc(432, 49, 6, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#b5b5b5';
    targetCtx.fillText(pal.name, 446, 56);
  } else {
    targetCtx.fillStyle = '#7a7a7a';
    targetCtx.font = '20px monospace';
    targetCtx.fillText(statusText.textContent, 280, 56);
    targetCtx.fillStyle = accent;
    targetCtx.beginPath();
    targetCtx.arc(362, 49, 6, 0, Math.PI * 2);
    targetCtx.fill();
    targetCtx.fillStyle = '#b5b5b5';
    targetCtx.fillText(pal.name, 376, 56);
  }

  targetCtx.fillStyle = '#7a7a7a';
  targetCtx.textAlign = 'right';
  const fpsStr = `${String(currentFps).padStart(2, '0')} FPS`;
  targetCtx.fillText(`${fpsStr}  |  ${blobCountEl.textContent}`, OUT_W - 36, 56);
  targetCtx.textAlign = 'left';

  const cLen = 28;
  const cTop = topH + 22;
  const cBot = OUT_H - botH - 22;
  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2.5;
  targetCtx.beginPath();
  targetCtx.moveTo(22, cTop + cLen); targetCtx.lineTo(22, cTop); targetCtx.lineTo(22 + cLen, cTop);
  targetCtx.moveTo(OUT_W - 22 - cLen, cTop); targetCtx.lineTo(OUT_W - 22, cTop); targetCtx.lineTo(OUT_W - 22, cTop + cLen);
  targetCtx.moveTo(22, cBot - cLen); targetCtx.lineTo(22, cBot); targetCtx.lineTo(22 + cLen, cBot);
  targetCtx.moveTo(OUT_W - 22 - cLen, cBot); targetCtx.lineTo(OUT_W - 22, cBot); targetCtx.lineTo(OUT_W - 22, cBot - cLen);
  targetCtx.stroke();

  const py = OUT_H - botH;
  targetCtx.fillStyle = 'rgba(10, 10, 10, 0.90)';
  targetCtx.fillRect(0, py, OUT_W, botH);
  targetCtx.strokeStyle = '#262626';
  targetCtx.lineWidth = 2;
  targetCtx.beginPath();
  targetCtx.moveTo(0, py); targetCtx.lineTo(OUT_W, py);
  targetCtx.stroke();

  const modes = ['blob', 'glitch', 'diff', 'ascii'];
  const gap = 14;
  const btnW = (OUT_W - 72 - gap * 3) / 4;
  const btnY = py + 28;
  const btnH = 52;
  targetCtx.font = '600 22px Cinzel, Georgia, serif';
  targetCtx.textAlign = 'center';
  targetCtx.textBaseline = 'middle';

  modes.forEach((m, idx) => {
    const bx = 36 + idx * (btnW + gap);
    const active = m === mode;
    drawRoundedRect(targetCtx, bx, btnY, btnW, btnH, 12);
    targetCtx.fillStyle = active ? accent : 'transparent';
    targetCtx.fill();
    targetCtx.strokeStyle = active ? accent : '#2a2a2a';
    targetCtx.lineWidth = 2;
    targetCtx.stroke();
    targetCtx.fillStyle = active ? '#000000' : '#7a7a7a';
    targetCtx.fillText(m.toUpperCase(), bx + btnW / 2, btnY + btnH / 2 + 1);
  });

  targetCtx.textAlign = 'left';
  targetCtx.textBaseline = 'alphabetic';
  const drawSliderRow = (label, value, min, max, ry) => {
    targetCtx.fillStyle = '#7a7a7a';
    targetCtx.font = '20px monospace';
    targetCtx.fillText(label, 36, ry);
    targetCtx.fillStyle = '#eaeaea';
    targetCtx.fillText(String(value), 160, ry);

    const sx = 232;
    const sw = OUT_W - sx - 36;
    const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
    targetCtx.fillStyle = '#2f2f2f';
    drawRoundedRect(targetCtx, sx, ry - 9, sw, 6, 3);
    targetCtx.fill();
    targetCtx.fillStyle = accent;
    drawRoundedRect(targetCtx, sx, ry - 9, Math.max(6, norm * sw), 6, 3);
    targetCtx.fill();
    targetCtx.beginPath();
    targetCtx.arc(sx + norm * sw, ry - 6, 12, 0, Math.PI * 2);
    targetCtx.fill();
  };

  targetCtx.globalAlpha = mode ? 1 : 0.28;
  drawSliderRow(cfg.p1, baseThresh, 15, 245, py + 132);
  drawSliderRow(cfg.p2, baseParam, 2, 80, py + 188);
  targetCtx.globalAlpha = 1;

  const tags = cfg.usesBlobToggles
    ? [
        ['PLEXUS', showLines.checked],
        ['ECHO', showEcho.checked],
        ['HUD', showHud.checked],
        ['AUDIO', audioToggle.checked]
      ]
    : [
        ['HUD', showHud.checked],
        ['AUDIO', audioToggle.checked]
      ];
  const tagW = (OUT_W - 72 - gap * (tags.length - 1)) / tags.length;
  const tagY = py + 216;
  targetCtx.font = '600 18px monospace';
  targetCtx.textAlign = 'center';
  tags.forEach(([label, on], idx) => {
    const tx = 36 + idx * (tagW + gap);
    drawRoundedRect(targetCtx, tx, tagY, tagW, 44, 22);
    targetCtx.strokeStyle = on ? accent : '#343434';
    targetCtx.lineWidth = 2;
    targetCtx.stroke();
    targetCtx.fillStyle = on ? accent : '#6e6e6e';
    targetCtx.fillText(label, tx + tagW / 2, tagY + 28);
  });

  targetCtx.restore();
}

function loop() {
  if (video.readyState >= 2) {
    const baseThresh = parseInt(threshInput.value, 10);
    const baseParam = parseInt(minAreaInput.value, 10);
    const b = audioToggle.checked ? updateAudioBands() : { low: 0, mid: 0, high: 0 };
    const pal = PALETTES[paletteKey];
    const isCyan = paletteKey === 'cyan';
    const shouldAnalyze = (frameCounter % ANALYZE_EVERY === 0);
    frameCounter++;

    if (mode === null) {
      drawCover(ctx, OUT_W, OUT_H);
      if (isCyan) applyCyanotypeGrade(ctx);
      blobCountEl.textContent = isCyan ? 'CLEAN CYAN' : 'CLEAN';
    } else if (mode === 'glitch') {
      drawCover(fxCtx, OUT_W, OUT_H);
      if (isCyan) applyCyanotypeGrade(fxCtx);
      ctx.drawImage(fxCanvas, 0, 0, OUT_W, OUT_H);

      const audioBoost = audioToggle.checked ? b.low * 100 : 0;
      const effThresh = Math.min(245, baseThresh + audioBoost);
      const shift = Math.round((baseParam / 80) * 28) + 2 + Math.round(b.mid * 48);

      if (Math.random() < (effThresh / 245) * 0.75 + 0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.28 + b.high * 0.25;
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
        const dx = (Math.random() - 0.5) * 2 * maxOffset;
        ctx.drawImage(fxCanvas, 0, sy, OUT_W, sh, dx, sy, OUT_W, sh);
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let y = 0; y < OUT_H; y += 6) {
        ctx.fillRect(0, y, OUT_W, 2);
      }

      blobCountEl.textContent = audioToggle.checked ? 'GLITCH 3B' : 'GLITCH TOP';
    } else if (mode === 'blob') {
      const useEcho = showEcho.checked;
      if (shouldAnalyze) {
        drawCover(procCtx, PROC_W, PROC_H);
        const imgData = procCtx.getImageData(0, 0, PROC_W, PROC_H);
        const luma = getLumaArray(imgData);
        const effThresh = Math.max(15, baseThresh - Math.round(b.low * 60));
        const blobs = findBlobs(luma, effThresh, baseParam);

        if (useEcho) {
          drawCover(fxCtx, OUT_W, OUT_H);
          if (isCyan) applyCyanotypeGrade(fxCtx);
        }
        updateTracking(blobs, useEcho ? fxCanvas : null);
      }

      drawCover(ctx, OUT_W, OUT_H);
      if (isCyan) applyCyanotypeGrade(ctx);

      ctx.strokeStyle = `rgba(${pal.trailRgb}, 0.22)`;
      ctx.lineWidth = 1.5 + b.mid * 2;
      for (const bl of trackedBlobs) {
        if (bl.trail.length > 1) {
          ctx.beginPath();
          ctx.moveTo(bl.trail[0].x * OUT_W, bl.trail[0].y * OUT_H);
          for (let i = 1; i < bl.trail.length; i++) {
            ctx.lineTo(bl.trail[i].x * OUT_W, bl.trail[i].y * OUT_H);
          }
          ctx.stroke();
        }
      }

      if (showLines.checked && trackedBlobs.length > 1) {
        ctx.strokeStyle = pal.line;
        ctx.lineWidth = 1.5 + b.mid * 3;
        ctx.beginPath();
        for (let i = 0; i < trackedBlobs.length; i++) {
          for (let j = i + 1; j < trackedBlobs.length; j++) {
            const dist = Math.hypot(
              trackedBlobs[i].cx - trackedBlobs[j].cx,
              trackedBlobs[i].cy - trackedBlobs[j].cy
            );
            if (dist <= MAX_PLEXUS_DIST) {
              ctx.moveTo(trackedBlobs[i].cx * OUT_W, trackedBlobs[i].cy * OUT_H);
              ctx.lineTo(trackedBlobs[j].cx * OUT_W, trackedBlobs[j].cy * OUT_H);
            }
          }
        }
        ctx.stroke();
      }

      const showCoords = trackedBlobs.length <= 4;
      const jitter = audioToggle.checked ? (b.high * 8) : 0;
      for (const bl of trackedBlobs) {
        const bx = bl.x * OUT_W;
        const by = bl.y * OUT_H;
        const bw = bl.w * OUT_W;
        const bh = bl.h * OUT_H;

        if (useEcho && bl.snap && bl.w * bl.h <= ECHO_MAX_VIEW_AREA) {
          ctx.save();
          ctx.globalAlpha = 0.88;
          drawImageCover(ctx, bl.snap, bx, by, bw, bh);
          ctx.restore();
        }

        ctx.strokeStyle = pal.fg;
        ctx.lineWidth = 2.5 + b.low * 4;
        ctx.strokeRect(bx, by, bw, bh);

        const jx = (Math.random() - 0.5) * jitter;
        const jy = (Math.random() - 0.5) * jitter;
        const label = `ID ${bl.id}`;
        ctx.font = '24px monospace';
        const tw = ctx.measureText(label).width;
        const labelTop = Math.max(118, by - 32 + jy);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.68)';
        ctx.fillRect(bx + jx - 2, labelTop, tw + 10, 28);
        ctx.fillStyle = pal.fg;
        ctx.fillText(label, bx + jx + 3, labelTop + 22);

        if (showCoords) {
          ctx.font = '18px monospace';
          ctx.fillText(`${bl.cx.toFixed(2)}, ${bl.cy.toFixed(2)}`, bx + jx, by + bh + 22 + jy);
        }
      }
      blobCountEl.textContent = `${String(trackedBlobs.length).padStart(2, '0')} BLOBS`;
    } else if (mode === 'diff') {
      if (shouldAnalyze || !prevLuma) {
        drawCover(procCtx, PROC_W, PROC_H);
        const imgData = procCtx.getImageData(0, 0, PROC_W, PROC_H);
        const luma = getLumaArray(imgData);
        const outData = diffImgData.data;
        const decay = Math.min(0.92, 0.72 + (baseParam / 420) + (b.low * 0.1));
        const sens = Math.max(8, (baseThresh * 0.25) - (b.low * 16));

        for (let i = 0; i < luma.length; i++) {
          const diff = prevLuma ? Math.abs(luma[i] - prevLuma[i]) : 0;
          let next = trailBuffer[i] * decay;
          if (diff > sens) {
            const peak = Math.min(255, 165 + diff * 0.9);
            if (peak > next) next = peak;
          }
          trailBuffer[i] = next;
          const idx = next | 0;
          const p4 = i << 2;
          outData[p4] = paletteLutR[idx];
          outData[p4 + 1] = paletteLutG[idx];
          outData[p4 + 2] = paletteLutB[idx];
          outData[p4 + 3] = 255;
        }
        prevLuma = luma;
        procCtx.putImageData(diffImgData, 0, 0);
      }
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(procCanvas, 0, 0, OUT_W, OUT_H);
      blobCountEl.textContent = audioToggle.checked ? 'DIFF 3B' : 'DIFF TOP';
    } else if (mode === 'ascii') {
      if (shouldAnalyze) {
        drawCover(procCtx, PROC_W, PROC_H);
        const imgData = procCtx.getImageData(0, 0, PROC_W, PROC_H);
        const luma = getLumaArray(imgData);

        ctx.fillStyle = isCyan ? '#07193b' : '#000000';
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        const chars = ' .:-=+*#%@';
        const step = Math.max(5, Math.min(22, Math.round(baseParam / 4) + 5 + Math.round(b.mid * 7)));
        const cellW = OUT_W / (PROC_W / (step / 2));
        const cellH = cellW * 1.15;
        ctx.fillStyle = pal.fg;
        ctx.font = `${Math.round(cellH)}px monospace`;

        for (let y = 0; y < OUT_H; y += cellH) {
          for (let x = 0; x < OUT_W; x += cellW) {
            const px = Math.min(PROC_W - 1, Math.floor((x / OUT_W) * PROC_W));
            const py = Math.min(PROC_H - 1, Math.floor((y / OUT_H) * PROC_H));
            const l = luma[py * PROC_W + px];
            if (l > baseThresh * 0.25) {
              const ci = Math.min(chars.length - 1, Math.floor((l / 255) * chars.length));
              ctx.fillText(chars[ci], x, y);
            }
          }
        }
        blobCountEl.textContent = audioToggle.checked ? 'ASCII 3B' : 'ASCII MAT';
      }
    }

    if (showHud.checked) drawHudOverlay(ctx, b, pal);

    if (isRecording) {
      recCtx.drawImage(canvas, 0, 0, OUT_W, OUT_H);
      if (uiToggle.checked) {
        drawUiOverlay(recCtx, baseThresh, baseParam, pal);
      }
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
