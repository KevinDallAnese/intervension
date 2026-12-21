const video = document.getElementById('video');
const canvas = document.getElementById('output');
const ctx = canvas.getContext('2d', { willReadFrequently: true });

// Salida en Full HD vertical 9:16 para historias
const OUT_W = 1080;
const OUT_H = 1920;
canvas.width = OUT_W;
canvas.height = OUT_H;

// Canvas oculto de baja resolución solo para análisis (mantiene fluidez)
const PROC_W = 144;
const PROC_H = 256;
const procCanvas = document.createElement('canvas');
procCanvas.width = PROC_W;
procCanvas.height = PROC_H;
const procCtx = procCanvas.getContext('2d', { willReadFrequently: true });

// Buffer auxiliar para GLITCH (corre en GPU sin leer píxeles)
const fxCanvas = document.createElement('canvas');
fxCanvas.width = OUT_W;
fxCanvas.height = OUT_H;
const fxCtx = fxCanvas.getContext('2d');

// UI
const statusText = document.getElementById('statusText');
const recDot = document.getElementById('recDot');
const recTimerEl = document.getElementById('recTimer');
const fpsCounter = document.getElementById('fpsCounter');
const blobCountEl = document.getElementById('blobCount');
const errorMsg = document.getElementById('errorMsg');
const playPauseBtn = document.getElementById('playPauseBtn');

const modeBtns = document.querySelectorAll('.mode-btn');
const threshInput = document.getElementById('thresh');
const minAreaInput = document.getElementById('minArea');
const threshLabel = document.getElementById('threshLabel');
const areaLabel = document.getElementById('areaLabel');
const threshVal = document.getElementById('threshVal');
const areaVal = document.getElementById('areaVal');

const showLines = document.getElementById('showLines');
const showHud = document.getElementById('showHud');
const showMask = document.getElementById('showMask');
const audioToggle = document.getElementById('audioToggle');
const uiToggle = document.getElementById('uiToggle');

const toggleLines = document.getElementById('toggleLines');
const toggleMask = document.getElementById('toggleMask');

const camBtn = document.getElementById('camBtn');
const switchBtn = document.getElementById('switchBtn');
const snapBtn = document.getElementById('snapBtn');
const recBtn = document.getElementById('recBtn');
const videoInput = document.getElementById('videoInput');

// Configuración central por modo (etiquetas dinámicas + toggles aplicables)
const MODE_CONFIG = {
  blob: { p1: 'THRESH', p2: 'MIN AREA', usesBlobToggles: true },
  glitch: { p1: 'FREQ', p2: 'SHIFT', usesBlobToggles: false },
  diff: { p1: 'SENS', p2: 'DECAY', usesBlobToggles: false },
  ascii: { p1: 'CUTOFF', p2: 'SCALE', usesBlobToggles: false }
};

let mode = 'blob';
let facingMode = 'environment';
let currentStream = null;
let isFileSource = false;
let animationId = null;

// Tracking
let nextId = 1;
let trackedBlobs = [];

// Frame diff
let prevLuma = null;
let trailBuffer = new Float32Array(PROC_W * PROC_H);

// Audio reactivo (Web Audio API)
let audioCtx = null;
let analyser = null;
let audioData = null;
let audioStream = null;
let audioLevel = 0;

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

// Service Worker (Auto-update Network First)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

function applyModeConfig(nextMode) {
  const cfg = MODE_CONFIG[nextMode];
  threshLabel.textContent = cfg.p1;
  areaLabel.textContent = cfg.p2;
  toggleLines.classList.toggle('is-disabled', !cfg.usesBlobToggles);
  toggleMask.classList.toggle('is-disabled', !cfg.usesBlobToggles);
}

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
    modeBtns.forEach(b => {
      b.classList.remove('is-active');
      b.setAttribute('aria-selected', 'false');
    });
    btn.classList.add('is-active');
    btn.setAttribute('aria-selected', 'true');
    mode = btn.dataset.mode;
    applyModeConfig(mode);
    if (mode === 'diff') trailBuffer.fill(0);
  });
});

threshInput.oninput = () => threshVal.textContent = threshInput.value;
minAreaInput.oninput = () => areaVal.textContent = minAreaInput.value;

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
  audioLevel = 0;
}

audioToggle.addEventListener('change', () => {
  if (audioToggle.checked) {
    enableAudio();
  } else {
    disableAudio();
  }
});

function updateAudioLevel() {
  if (!analyser || !audioData) {
    audioLevel *= 0.85;
    return 0;
  }
  analyser.getByteFrequencyData(audioData);
  let sum = 0;
  for (let i = 0; i < audioData.length; i++) {
    sum += audioData[i];
  }
  const avg = sum / audioData.length / 255;
  const boosted = Math.min(1, avg * 2.2);
  audioLevel = audioLevel * 0.65 + boosted * 0.35;
  return audioLevel;
}

function stopStream() {
  if (currentStream) {
    currentStream.getTracks().forEach(t => t.stop());
    currentStream = null;
  }
  if (animationId) {
    cancelAnimationFrame(animationId);
    animationId = null;
  }
}

async function startCamera() {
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

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: facingMode },
        width: { ideal: 1080 },
        height: { ideal: 1920 }
      },
      audio: false
    });
    currentStream = stream;
    video.srcObject = stream;
    await video.play();
    statusText.textContent = 'LIVE';
    recBtn.disabled = false;
    snapBtn.disabled = false;
    loop();
  } catch (err) {
    showError('Error de cámara: ' + err.message);
  }
}

camBtn.addEventListener('click', startCamera);

switchBtn.addEventListener('click', () => {
  facingMode = facingMode === 'environment' ? 'user' : 'environment';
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
    statusText.textContent = 'FILE';
    recBtn.disabled = false;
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

// Captura instantánea en PNG (1080x1920)
snapBtn.addEventListener('click', () => {
  if (video.readyState < 2) return;
  const link = document.createElement('a');
  link.download = `td-cam-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
});

// Grabación directa del canvas
recBtn.addEventListener('click', () => {
  if (!isRecording) {
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    recordedChunks = [];
    mediaRecorder = new MediaRecorder(stream, { mimeType: mime });
    mediaRecorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) recordedChunks.push(e.data);
    };
    mediaRecorder.onstop = () => {
      const blob = new Blob(recordedChunks, { type: 'video/webm' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `td-cam-${Date.now()}.webm`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    };
    mediaRecorder.start();
    isRecording = true;
    recBtn.textContent = 'STOP';
    recBtn.classList.add('is-recording');
    statusText.textContent = 'REC';
    startRecTimer();
  } else {
    mediaRecorder.stop();
    isRecording = false;
    recBtn.textContent = 'REC';
    recBtn.classList.remove('is-recording');
    stopRecTimer();
    statusText.textContent = currentStream ? 'LIVE' : 'FILE';
  }
});

// Recorte centrado estilo object-fit: cover a 9:16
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
  targetCtx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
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
  for (let i = 0; i < len; i++) {
    if (luma[i] >= threshold) mask[i] = 1;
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

        if (area >= minArea) {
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
  return { blobs, mask };
}

function updateTracking(detections) {
  const maxDist = 0.16;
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
      tb.cx = det.cx; tb.cy = det.cy;
      tb.lost = 0;
      matched.add(bestIdx);
    } else {
      tb.lost++;
    }
  }

  trackedBlobs = trackedBlobs.filter(tb => tb.lost <= 5);
  for (let i = 0; i < detections.length; i++) {
    if (!matched.has(i)) {
      trackedBlobs.push({ id: nextId++, ...detections[i], lost: 0 });
    }
  }
}

function drawHudOverlay(lvl) {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;

  const mx = OUT_W / 2;
  const my = OUT_H / 2;
  const crossSize = 30 + (audioToggle.checked ? lvl * 28 : 0);
  ctx.beginPath();
  ctx.moveTo(mx - crossSize, my); ctx.lineTo(mx + crossSize, my);
  ctx.moveTo(mx, my - crossSize); ctx.lineTo(mx, my + crossSize);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 1;
  for (let x = OUT_W / 4; x < OUT_W; x += OUT_W / 4) {
    ctx.beginPath();
    ctx.moveTo(x, 0); ctx.lineTo(x, OUT_H);
    ctx.stroke();
  }
  for (let y = OUT_H / 6; y < OUT_H; y += OUT_H / 6) {
    ctx.beginPath();
    ctx.moveTo(0, y); ctx.lineTo(OUT_W, y);
    ctx.stroke();
  }

  if (audioToggle.checked) {
    const barW = Math.round(lvl * 180);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
    ctx.fillRect(OUT_W - 220, OUT_H - (uiToggle.checked ? 330 : 64), 180, 12);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(OUT_W - 220, OUT_H - (uiToggle.checked ? 330 : 64), barW, 12);
  }
  ctx.restore();
}

function drawUiOverlay(baseThresh, baseParam) {
  ctx.save();
  const cfg = MODE_CONFIG[mode];
  const topH = 98;
  const botH = 290;
  const accent = '#c9c3b8';

  ctx.fillStyle = 'rgba(0, 0, 0, 0.88)';
  ctx.fillRect(0, 0, OUT_W, topH);
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, topH); ctx.lineTo(OUT_W, topH);
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.font = '600 32px Cinzel, Georgia, serif';
  ctx.fillText('TD CAM', 36, 60);

  if (isRecording) {
    const blinkOn = Math.floor(performance.now() / 500) % 2 === 0;
    ctx.fillStyle = blinkOn ? '#a83232' : 'rgba(168, 50, 50, 0.25)';
    ctx.beginPath();
    ctx.arc(218, 49, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e28888';
    ctx.font = '20px monospace';
    ctx.fillText(`REC ${recTimerEl.textContent}`, 236, 56);
  } else {
    ctx.fillStyle = '#7a7a7a';
    ctx.font = '20px monospace';
    ctx.fillText(statusText.textContent, 212, 56);
  }

  ctx.fillStyle = '#7a7a7a';
  ctx.textAlign = 'right';
  const fpsStr = `${String(currentFps).padStart(2, '0')} FPS`;
  ctx.fillText(`${fpsStr}  |  ${blobCountEl.textContent}`, OUT_W - 36, 56);
  ctx.textAlign = 'left';

  const cLen = 28;
  const cTop = topH + 22;
  const cBot = OUT_H - botH - 22;
  ctx.strokeStyle = 'rgba(201, 195, 184, 0.65)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(22, cTop + cLen); ctx.lineTo(22, cTop); ctx.lineTo(22 + cLen, cTop);
  ctx.moveTo(OUT_W - 22 - cLen, cTop); ctx.lineTo(OUT_W - 22, cTop); ctx.lineTo(OUT_W - 22, cTop + cLen);
  ctx.moveTo(22, cBot - cLen); ctx.lineTo(22, cBot); ctx.lineTo(22 + cLen, cBot);
  ctx.moveTo(OUT_W - 22 - cLen, cBot); ctx.lineTo(OUT_W - 22, cBot); ctx.lineTo(OUT_W - 22, cBot - cLen);
  ctx.stroke();

  const py = OUT_H - botH;
  ctx.fillStyle = 'rgba(10, 10, 10, 0.90)';
  ctx.fillRect(0, py, OUT_W, botH);
  ctx.strokeStyle = '#262626';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, py); ctx.lineTo(OUT_W, py);
  ctx.stroke();

  const modes = ['blob', 'glitch', 'diff', 'ascii'];
  const gap = 14;
  const btnW = (OUT_W - 72 - gap * 3) / 4;
  const btnY = py + 28;
  const btnH = 52;
  ctx.font = '600 22px Cinzel, Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  modes.forEach((m, idx) => {
    const bx = 36 + idx * (btnW + gap);
    const active = m === mode;
    ctx.fillStyle = active ? accent : 'transparent';
    ctx.fillRect(bx, btnY, btnW, btnH);
    ctx.strokeStyle = active ? accent : '#262626';
    ctx.lineWidth = 2;
    ctx.strokeRect(bx, btnY, btnW, btnH);
    ctx.fillStyle = active ? '#000000' : '#7a7a7a';
    ctx.fillText(m.toUpperCase(), bx + btnW / 2, btnY + btnH / 2 + 1);
  });

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const drawSliderRow = (label, value, min, max, ry) => {
    ctx.fillStyle = '#7a7a7a';
    ctx.font = '20px monospace';
    ctx.fillText(label, 36, ry);
    ctx.fillStyle = '#eaeaea';
    ctx.fillText(String(value), 160, ry);

    const sx = 232;
    const sw = OUT_W - sx - 36;
    const norm = Math.max(0, Math.min(1, (value - min) / (max - min)));
    ctx.fillStyle = '#404040';
    ctx.fillRect(sx, ry - 8, sw, 4);
    ctx.fillStyle = accent;
    ctx.fillRect(sx + norm * sw - 10, ry - 18, 20, 24);
  };

  drawSliderRow(cfg.p1, baseThresh, 15, 245, py + 132);
  drawSliderRow(cfg.p2, baseParam, 2, 80, py + 188);

  const tags = [
    ['PLEXUS', showLines.checked && cfg.usesBlobToggles, !cfg.usesBlobToggles],
    ['HUD', showHud.checked, false],
    ['MASK', showMask.checked && cfg.usesBlobToggles, !cfg.usesBlobToggles],
    ['AUDIO', audioToggle.checked, false]
  ];
  const tagW = (OUT_W - 72 - gap * 3) / 4;
  const tagY = py + 220;
  ctx.font = '18px monospace';
  ctx.textAlign = 'center';
  tags.forEach(([label, on, disabled], idx) => {
    const tx = 36 + idx * (tagW + gap);
    ctx.globalAlpha = disabled ? 0.3 : 1;
    ctx.strokeStyle = on ? accent : '#262626';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(tx, tagY, tagW, 40);
    ctx.fillStyle = on ? accent : '#555555';
    ctx.fillText(label, tx + tagW / 2, tagY + 26);
  });
  ctx.globalAlpha = 1;

  ctx.restore();
}

function loop() {
  if (video.readyState >= 2) {
    const baseThresh = parseInt(threshInput.value, 10);
    const baseParam = parseInt(minAreaInput.value, 10);
    const lvl = audioToggle.checked ? updateAudioLevel() : 0;

    if (mode === 'glitch') {
      drawCover(fxCtx, OUT_W, OUT_H);
      ctx.drawImage(fxCanvas, 0, 0, OUT_W, OUT_H);

      const audioBoost = audioToggle.checked ? lvl * 90 : 0;
      const effThresh = Math.min(245, baseThresh + audioBoost);
      const shift = Math.round((baseParam / 80) * 28) + 2 + Math.round(lvl * 40);

      if (Math.random() < (effThresh / 245) * 0.75 + 0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.28 + lvl * 0.22;
        ctx.drawImage(fxCanvas, shift, 0);
        ctx.drawImage(fxCanvas, -shift, 0);
        ctx.restore();
      }

      const sliceCount = Math.max(2, Math.round((effThresh / 245) * 18) + Math.round(lvl * 10));
      const maxOffset = Math.round((baseParam / 80) * 140) + 12 + Math.round(lvl * 160);
      for (let i = 0; i < sliceCount; i++) {
        if (Math.random() > (effThresh / 245) * 0.85) continue;
        const sy = Math.random() * OUT_H;
        const sh = 6 + Math.random() * (baseParam * 2.2 + lvl * 28);
        const dx = (Math.random() - 0.5) * 2 * maxOffset;
        ctx.drawImage(fxCanvas, 0, sy, OUT_W, sh, dx, sy, OUT_W, sh);
      }

      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let y = 0; y < OUT_H; y += 6) {
        ctx.fillRect(0, y, OUT_W, 2);
      }

      blobCountEl.textContent = audioToggle.checked ? 'GLITCH AUD' : 'GLITCH TOP';
    } else {
      drawCover(procCtx, PROC_W, PROC_H);
      const imgData = procCtx.getImageData(0, 0, PROC_W, PROC_H);
      const luma = getLumaArray(imgData);

      if (mode === 'blob') {
        const effThresh = Math.max(15, baseThresh - Math.round(lvl * 55));
        const { blobs, mask } = findBlobs(luma, effThresh, baseParam);
        updateTracking(blobs);

        if (showMask.checked) {
          const out = procCtx.createImageData(PROC_W, PROC_H);
          for (let i = 0; i < mask.length; i++) {
            const v = mask[i] ? 255 : 0;
            out.data[i * 4] = v;
            out.data[i * 4 + 1] = v;
            out.data[i * 4 + 2] = v;
            out.data[i * 4 + 3] = 255;
          }
          procCtx.putImageData(out, 0, 0);
          ctx.imageSmoothingEnabled = false;
          ctx.drawImage(procCanvas, 0, 0, OUT_W, OUT_H);
        } else {
          drawCover(ctx, OUT_W, OUT_H);
        }

        if (showLines.checked && trackedBlobs.length > 1) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.6)';
          ctx.lineWidth = 2 + lvl * 4;
          ctx.beginPath();
          for (let i = 0; i < trackedBlobs.length; i++) {
            for (let j = i + 1; j < trackedBlobs.length; j++) {
              ctx.moveTo(trackedBlobs[i].cx * OUT_W, trackedBlobs[i].cy * OUT_H);
              ctx.lineTo(trackedBlobs[j].cx * OUT_W, trackedBlobs[j].cy * OUT_H);
            }
          }
          ctx.stroke();
        }

        ctx.font = '26px monospace';
        for (const b of trackedBlobs) {
          const bx = b.x * OUT_W;
          const by = b.y * OUT_H;
          const bw = b.w * OUT_W;
          const bh = b.h * OUT_H;
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 2.5 + lvl * 4.5;
          ctx.strokeRect(bx, by, bw, bh);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`ID ${b.id}`, bx, by - 10);
        }
        blobCountEl.textContent = `${String(trackedBlobs.length).padStart(2, '0')} BLOBS`;
      } else if (mode === 'diff') {
        const out = procCtx.createImageData(PROC_W, PROC_H);
        const decay = Math.min(0.97, 0.75 + (baseParam / 350) + (lvl * 0.12));
        const sens = Math.max(6, (baseThresh * 0.25) - (lvl * 18));

        for (let i = 0; i < luma.length; i++) {
          const diff = prevLuma ? Math.abs(luma[i] - prevLuma[i]) : 0;
          const val = diff > sens ? 255 : 0;
          trailBuffer[i] = Math.max(val, trailBuffer[i] * decay);
          const v = trailBuffer[i];
          out.data[i * 4] = v;
          out.data[i * 4 + 1] = v;
          out.data[i * 4 + 2] = v;
          out.data[i * 4 + 3] = 255;
        }
        prevLuma = luma;
        procCtx.putImageData(out, 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(procCanvas, 0, 0, OUT_W, OUT_H);
        blobCountEl.textContent = audioToggle.checked ? 'DIFF AUD' : 'DIFF TOP';
      } else if (mode === 'ascii') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        const chars = ' .:-=+*#%@';
        const step = Math.max(5, Math.min(22, Math.round(baseParam / 4) + 5 + Math.round(lvl * 6)));
        const cellW = OUT_W / (PROC_W / (step / 2));
        const cellH = cellW * 1.15;
        ctx.fillStyle = '#ffffff';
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
        blobCountEl.textContent = audioToggle.checked ? 'ASCII AUD' : 'ASCII MAT';
      }
    }

    if (showHud.checked) drawHudOverlay(lvl);
    if (uiToggle.checked) drawUiOverlay(baseThresh, baseParam);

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
