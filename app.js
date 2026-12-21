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

// Buffer auxiliar para el modo GLITCH (evita leer píxeles de la CPU)
const glitchCanvas = document.createElement('canvas');
glitchCanvas.width = OUT_W;
glitchCanvas.height = OUT_H;
const glitchCtx = glitchCanvas.getContext('2d');

// UI
const statusText = document.getElementById('statusText');
const fpsCounter = document.getElementById('fpsCounter');
const blobCountEl = document.getElementById('blobCount');
const errorMsg = document.getElementById('errorMsg');

const modeBtns = document.querySelectorAll('.mode-btn');
const threshInput = document.getElementById('thresh');
const minAreaInput = document.getElementById('minArea');
const threshVal = document.getElementById('threshVal');
const areaVal = document.getElementById('areaVal');

const showLines = document.getElementById('showLines');
const showHud = document.getElementById('showHud');
const showMask = document.getElementById('showMask');

const camBtn = document.getElementById('camBtn');
const switchBtn = document.getElementById('switchBtn');
const recBtn = document.getElementById('recBtn');
const videoInput = document.getElementById('videoInput');

let mode = 'blob';
let facingMode = 'environment';
let currentStream = null;
let animationId = null;

// Tracking
let nextId = 1;
let trackedBlobs = [];

// Frame diff
let prevLuma = null;
let trailBuffer = new Float32Array(PROC_W * PROC_H);

// Grabación
let mediaRecorder = null;
let recordedChunks = [];
let isRecording = false;

// FPS
let lastTime = performance.now();
let frames = 0;

// Service Worker (Offline)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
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
    if (mode === 'diff') trailBuffer.fill(0);
  });
});

threshInput.oninput = () => threshVal.textContent = threshInput.value;
minAreaInput.oninput = () => areaVal.textContent = minAreaInput.value;

function showError(msg) {
  errorMsg.textContent = msg;
  errorMsg.hidden = false;
}

function hideError() {
  errorMsg.hidden = true;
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
  trackedBlobs = [];
  prevLuma = null;
  trailBuffer.fill(0);

  video.srcObject = null;
  video.src = URL.createObjectURL(file);
  video.onloadedmetadata = () => {
    video.play();
    statusText.textContent = 'FILE';
    recBtn.disabled = false;
    loop();
  };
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
  } else {
    mediaRecorder.stop();
    isRecording = false;
    recBtn.textContent = 'REC';
    recBtn.classList.remove('is-recording');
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

function drawHudOverlay() {
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 2;

  // Crosshair central
  const mx = OUT_W / 2;
  const my = OUT_H / 2;
  ctx.beginPath();
  ctx.moveTo(mx - 30, my); ctx.lineTo(mx + 30, my);
  ctx.moveTo(mx, my - 30); ctx.lineTo(mx, my + 30);
  ctx.stroke();

  // Grilla sutil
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

  // Datos técnicos
  ctx.fillStyle = '#ffffff';
  ctx.font = '26px monospace';
  const now = new Date();
  const timeStr = now.toTimeString().slice(0, 8);
  ctx.fillText(`MODE // ${mode.toUpperCase()}`, 38, 68);
  ctx.fillText(`${timeStr}`, OUT_W - 170, 68);
  ctx.fillText(`TRK ${String(trackedBlobs.length).padStart(2, '0')}`, 38, OUT_H - 48);
  ctx.restore();
}

function loop() {
  if (video.readyState >= 2 && !video.paused && !video.ended) {
    const threshold = parseInt(threshInput.value, 10);
    const param = parseInt(minAreaInput.value, 10);

    if (mode === 'glitch') {
      // Base limpia en Full HD
      drawCover(glitchCtx, OUT_W, OUT_H);
      ctx.drawImage(glitchCanvas, 0, 0, OUT_W, OUT_H);

      // Separación cromática sutil con compositing (rápido en GPU)
      const shift = Math.round((param / 80) * 28) + 2;
      if (Math.random() < (threshold / 245) * 0.75 + 0.15) {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.28;
        ctx.drawImage(glitchCanvas, shift, 0);
        ctx.drawImage(glitchCanvas, -shift, 0);
        ctx.restore();
      }

      // Cortes horizontales aleatorios
      const sliceCount = Math.max(2, Math.round((threshold / 245) * 18));
      const maxOffset = Math.round((param / 80) * 140) + 12;
      for (let i = 0; i < sliceCount; i++) {
        if (Math.random() > (threshold / 245) * 0.85) continue;
        const sy = Math.random() * OUT_H;
        const sh = 6 + Math.random() * (param * 2.2);
        const dx = (Math.random() - 0.5) * 2 * maxOffset;
        ctx.drawImage(glitchCanvas, 0, sy, OUT_W, sh, dx, sy, OUT_W, sh);
      }

      // Scanlines CRT finas
      ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
      for (let y = 0; y < OUT_H; y += 6) {
        ctx.fillRect(0, y, OUT_W, 2);
      }

      blobCountEl.textContent = 'GLITCH TOP';
    } else {
      drawCover(procCtx, PROC_W, PROC_H);
      const imgData = procCtx.getImageData(0, 0, PROC_W, PROC_H);
      const luma = getLumaArray(imgData);

      if (mode === 'blob') {
        const { blobs, mask } = findBlobs(luma, threshold, param);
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
          ctx.lineWidth = 2;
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
          ctx.lineWidth = 2.5;
          ctx.strokeRect(bx, by, bw, bh);
          ctx.fillStyle = '#ffffff';
          ctx.fillText(`ID ${b.id}`, bx, by - 10);
        }
        blobCountEl.textContent = `${String(trackedBlobs.length).padStart(2, '0')} BLOBS`;
      } else if (mode === 'grid') {
        // Fondo real oscurecido + vectores/cruces instanciados por brillo
        ctx.save();
        drawCover(ctx, OUT_W, OUT_H);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        ctx.restore();

        const cell = Math.max(24, Math.min(72, Math.round(param * 0.85) + 18));
        const cutoff = threshold * 0.35;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2;

        for (let y = cell / 2; y < OUT_H; y += cell) {
          for (let x = cell / 2; x < OUT_W; x += cell) {
            const px = Math.min(PROC_W - 1, Math.floor((x / OUT_W) * PROC_W));
            const py = Math.min(PROC_H - 1, Math.floor((y / OUT_H) * PROC_H));
            const l = luma[py * PROC_W + px];
            if (l > cutoff) {
              const norm = (l - cutoff) / Math.max(1, 255 - cutoff);
              const size = Math.max(3, norm * (cell * 0.45));
              const angle = norm * (Math.PI / 2);

              ctx.save();
              ctx.translate(x, y);
              ctx.rotate(angle);
              ctx.globalAlpha = Math.min(1, 0.25 + norm * 0.75);
              ctx.beginPath();
              ctx.moveTo(-size, 0); ctx.lineTo(size, 0);
              ctx.moveTo(0, -size); ctx.lineTo(0, size);
              ctx.stroke();
              ctx.restore();
            }
          }
        }
        blobCountEl.textContent = 'GRID INST';
      } else if (mode === 'diff') {
        const out = procCtx.createImageData(PROC_W, PROC_H);
        const decay = 0.75 + Math.min(0.22, param / 350);
        const sens = Math.max(8, threshold * 0.25);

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
        blobCountEl.textContent = 'DIFF TOP';
      } else if (mode === 'ascii') {
        ctx.fillStyle = '#000000';
        ctx.fillRect(0, 0, OUT_W, OUT_H);
        const chars = ' .:-=+*#%@';
        const step = Math.max(6, Math.min(20, Math.round(param / 4) + 5));
        const cellW = OUT_W / (PROC_W / (step / 2));
        const cellH = cellW * 1.15;
        ctx.fillStyle = '#ffffff';
        ctx.font = `${Math.round(cellH)}px monospace`;

        for (let y = 0; y < OUT_H; y += cellH) {
          for (let x = 0; x < OUT_W; x += cellW) {
            const px = Math.min(PROC_W - 1, Math.floor((x / OUT_W) * PROC_W));
            const py = Math.min(PROC_H - 1, Math.floor((y / OUT_H) * PROC_H));
            const l = luma[py * PROC_W + px];
            if (l > threshold * 0.25) {
              const ci = Math.min(chars.length - 1, Math.floor((l / 255) * chars.length));
              ctx.fillText(chars[ci], x, y);
            }
          }
        }
        blobCountEl.textContent = 'ASCII MAT';
      }
    }

    if (showHud.checked) drawHudOverlay();

    // FPS
    frames++;
    const now = performance.now();
    if (now - lastTime >= 500) {
      const fps = Math.round((frames * 1000) / (now - lastTime));
      fpsCounter.textContent = `${String(fps).padStart(2, '0')} FPS`;
      frames = 0;
      lastTime = now;
    }
  }
  animationId = requestAnimationFrame(loop);
}
