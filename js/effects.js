import {
  OUT_W, MAX_TRAIL, MAX_BLOBS, MAX_MICRO_BLOBS, MAX_MICRO_LABELS,
  MICRO_MIN_BOX_PX, MAX_PLEXUS_DIST, ECHO_MAX_DIM, ECHO_MAX_VIEW_AREA,
  ASCII_CLASSIC, ASCII_RUNES, paletteLutR, paletteLutG, paletteLutB
} from './config.js';
import { dom, state, ctx, fxCanvas, fxCtx, procCanvas, procCtx } from './state.js';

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

// Pool reutilizable de canvases para evitar crear/destruir elementos en cada frame
const echoPool = [];

function acquireEchoCanvas(w, h) {
  let c = echoPool.pop();
  if (!c) {
    c = document.createElement('canvas');
  }
  if (c.width !== w) c.width = w;
  if (c.height !== h) c.height = h;
  return c;
}

function releaseEchoCanvas(tb) {
  if (tb && tb.snap) {
    if (echoPool.length < MAX_MICRO_BLOBS + MAX_BLOBS + 8) {
      echoPool.push(tb.snap);
    }
    tb.snap = null;
  }
}

export function drawCover(targetCtx, targetW, targetH, forceInvert) {
  const vw = dom.video.videoWidth;
  const vh = dom.video.videoHeight;
  if (!vw || !vh) return;
  const videoRatio = vw / vh;
  const targetRatio = targetW / targetH;
  let sx = 0, sy = 0, sw = vw, sh = vh;
  if (videoRatio > targetRatio) { sw = vh * targetRatio; sx = (vw - sw) / 2; }
  else { sh = vw / targetRatio; sy = (vh - sh) / 2; }
  if (!state.isFileSource && state.zoomLevel > 1) {
    const zsw = sw / state.zoomLevel;
    const zsh = sh / state.zoomLevel;
    sx += (sw - zsw) / 2; sy += (sh - zsh) / 2; sw = zsw; sh = zsh;
  }
  targetCtx.save();
  if (!state.isFileSource && state.facingMode === 'user') { targetCtx.translate(targetW, 0); targetCtx.scale(-1, 1); }
  targetCtx.drawImage(dom.video, sx, sy, sw, sh, 0, 0, targetW, targetH);
  targetCtx.restore();

  if (forceInvert && targetCtx !== procCtx) {
    targetCtx.save();
    targetCtx.globalCompositeOperation = 'difference';
    targetCtx.fillStyle = '#ffffff';
    targetCtx.fillRect(0, 0, targetW, targetH);
    targetCtx.restore();
  }
}

export function applyCyanotypeGrade(targetCtx) {
  targetCtx.save();
  targetCtx.globalCompositeOperation = 'multiply';
  const ox = Math.floor(Math.random() * 24);
  const oy = Math.floor(Math.random() * 24);
  targetCtx.drawImage(cyanTexCanvas, -ox, -oy, OUT_W + ox, state.OUT_H + oy);
  targetCtx.restore();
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

function captureBlobEcho(det, sourceCanvas, maxDim = ECHO_MAX_DIM) {
  const sx = Math.max(0, Math.floor(det.x * OUT_W));
  const sy = Math.max(0, Math.floor(det.y * state.OUT_H));
  const sw = Math.max(8, Math.min(OUT_W - sx, Math.floor(det.w * OUT_W)));
  const sh = Math.max(8, Math.min(state.OUT_H - sy, Math.floor(det.h * state.OUT_H)));
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.max(4, Math.round(sw * scale));
  const h = Math.max(4, Math.round(sh * scale));
  const snap = acquireEchoCanvas(w, h);
  snap.getContext('2d').drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, w, h);
  return snap;
}

function getLumaArray(imgData, effectiveInvert) {
  const d = imgData.data;
  const len = state.PROC_W * state.PROC_H;
  const luma = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    const idx = i * 4;
    const v = d[idx] * 0.299 + d[idx + 1] * 0.587 + d[idx + 2] * 0.114;
    luma[i] = effectiveInvert ? 255 - v : v;
  }
  return luma;
}

function findBlobs(luma, threshold, minArea, isMicro) {
  const { PROC_W, PROC_H, blobMask, blobVisited, blobStack } = state;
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
  const maxDistSq = isMicro ? 0.12 * 0.12 : 0.18 * 0.18;
  const maxLost = isMicro ? 1 : 2;
  const maxTrailLen = isMicro ? 2 : MAX_TRAIL;
  const matched = new Uint8Array(detections.length);

  for (const tb of state.trackedBlobs) {
    let bestIdx = -1, bestDistSq = maxDistSq;
    for (let i = 0; i < detections.length; i++) {
      if (matched[i]) continue;
      const dx = tb.cx - detections[i].cx;
      const dy = tb.cy - detections[i].cy;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) { bestDistSq = dSq; bestIdx = i; }
    }
    if (bestIdx !== -1) {
      const det = detections[bestIdx];
      Object.assign(tb, det, { lost: 0 });
      tb.trail.push({ x: det.cx, y: det.cy });
      if (tb.trail.length > maxTrailLen) tb.trail.shift();
      if (echoSourceCanvas && !tb.snap) {
        tb.snap = captureBlobEcho(det, echoSourceCanvas, isMicro ? 84 : ECHO_MAX_DIM);
      }
      matched[bestIdx] = 1;
    } else {
      tb.lost++;
    }
  }

  const nextTracked = [];
  for (let i = 0; i < state.trackedBlobs.length; i++) {
    const tb = state.trackedBlobs[i];
    if (tb.lost <= maxLost) {
      nextTracked.push(tb);
    } else {
      releaseEchoCanvas(tb);
    }
  }
  state.trackedBlobs = nextTracked;

  for (let i = 0; i < detections.length; i++) {
    if (!matched[i] && state.trackedBlobs.length < limit) {
      const det = detections[i];
      state.trackedBlobs.push({
        id: state.nextId++,
        ...det,
        trail: [{ x: det.cx, y: det.cy }],
        lost: 0,
        snap: echoSourceCanvas ? captureBlobEcho(det, echoSourceCanvas, isMicro ? 84 : ECHO_MAX_DIM) : null
      });
    }
  }
}

export function renderGlitch(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan) {
  drawCover(fxCtx, OUT_W, state.OUT_H, effectiveInvert);
  if (isCyan) applyCyanotypeGrade(fxCtx);
  ctx.drawImage(fxCanvas, 0, 0, OUT_W, state.OUT_H);

  const isPulse = dom.glitchPulse.checked;
  let activeGlitch = !isPulse;
  if (isPulse) {
    if (state.glitchBurstFrames > 0) {
      state.glitchBurstFrames--;
      activeGlitch = true;
    } else if ((dom.audioToggle.checked && b.low > 0.62) || Math.random() < 0.025) {
      state.glitchBurstFrames = 4 + Math.floor(Math.random() * 5);
      activeGlitch = true;
    }
  }

  if (activeGlitch) {
    ctx.save();
    ctx.globalAlpha = blendAlpha;
    const effThresh = Math.min(245, baseThresh + (dom.audioToggle.checked ? b.low * 100 : 0));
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
      const sy = Math.random() * state.OUT_H;
      const sh = 6 + Math.random() * (baseParam * 2.2 + b.mid * 30);
      ctx.drawImage(fxCanvas, 0, sy, OUT_W, sh, (Math.random() - 0.5) * 2 * maxOffset, sy, OUT_W, sh);
    }
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < state.OUT_H; y += 6) ctx.fillRect(0, y, OUT_W, 2);
    ctx.restore();
  }
}

export function renderBlob(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze) {
  const isMicro = dom.showMicro.checked;
  const useEcho = isMicro || dom.showEcho.checked;

  // Dibujamos el frame base una sola vez en ctx
  drawCover(ctx, OUT_W, state.OUT_H, effectiveInvert);
  if (isCyan) applyCyanotypeGrade(ctx);

  if (shouldAnalyze) {
    drawCover(procCtx, state.PROC_W, state.PROC_H, false);
    const luma = getLumaArray(procCtx.getImageData(0, 0, state.PROC_W, state.PROC_H), effectiveInvert);
    const blobs = findBlobs(luma, Math.max(15, baseThresh - Math.round(b.low * 60)), baseParam, isMicro);
    if (useEcho) {
      // Copiamos directo desde dom.canvas ya renderizado (evita segundo drawCover del video)
      fxCtx.drawImage(dom.canvas, 0, 0, OUT_W, state.OUT_H);
    }
    updateTracking(blobs, useEcho ? fxCanvas : null, isMicro);
  }

  ctx.save();
  ctx.globalAlpha = blendAlpha;

  if (isMicro) {
    const tCount = state.trackedBlobs.length;
    if (tCount > 1) {
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 0.75;
      ctx.globalAlpha = 0.3 * blendAlpha;
      ctx.beginPath();
      const maxMicroDistSq = 0.2 * 0.2;
      for (let i = 0; i < tCount; i++) {
        const a = state.trackedBlobs[i];
        const ax = a.cx * OUT_W;
        const ay = a.cy * state.OUT_H;
        for (let j = i + 1; j < tCount; j++) {
          const c = state.trackedBlobs[j];
          const dx = a.cx - c.cx;
          const dy = a.cy - c.cy;
          if (dx * dx + dy * dy <= maxMicroDistSq) {
            ctx.moveTo(ax, ay);
            ctx.lineTo(c.cx * OUT_W, c.cy * state.OUT_H);
          }
        }
      }
      ctx.stroke();
    }

    ctx.strokeStyle = pal.fg;
    ctx.fillStyle = pal.fg;
    ctx.lineWidth = 1;
    ctx.font = '10px monospace';

    for (let i = 0; i < tCount; i++) {
      const bl = state.trackedBlobs[i];
      const lifeFade = bl.lost > 0 ? 0.35 : 1;
      const bw = Math.max(MICRO_MIN_BOX_PX, bl.w * OUT_W);
      const bh = Math.max(MICRO_MIN_BOX_PX, bl.h * state.OUT_H);
      const bx = bl.cx * OUT_W - bw * 0.5;
      const by = bl.cy * state.OUT_H - bh * 0.5;

      if (bl.snap && bl.trail.length > 0) {
        const steps = bl.trail.length;
        for (let t = 0; t < steps; t++) {
          const pt = bl.trail[t];
          ctx.globalAlpha = ((t + 1) / steps) * 0.42 * lifeFade * blendAlpha;
          drawImageCover(ctx, bl.snap, pt.x * OUT_W - bw * 0.5, pt.y * state.OUT_H - bh * 0.5, bw, bh);
        }
      }

      ctx.globalAlpha = 0.08 * lifeFade * blendAlpha;
      ctx.fillRect(bx, by, bw, bh);

      ctx.globalAlpha = 0.85 * lifeFade * blendAlpha;
      ctx.strokeRect(bx, by, bw, bh);
      ctx.fillRect(bl.cx * OUT_W - 1, bl.cy * state.OUT_H - 1, 2, 2);

      if (i < MAX_MICRO_LABELS) {
        ctx.globalAlpha = 0.72 * lifeFade * blendAlpha;
        ctx.fillText(String(bl.id).padStart(2, '0'), bx + 2, Math.max(10, by - 3));
      }
    }
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = `rgba(${pal.trailRgb}, 0.22)`;
    ctx.lineWidth = 1.5 + b.mid * 2;
    for (const bl of state.trackedBlobs) {
      if (bl.trail.length > 1) {
        ctx.beginPath();
        ctx.moveTo(bl.trail[0].x * OUT_W, bl.trail[0].y * state.OUT_H);
        for (let i = 1; i < bl.trail.length; i++) ctx.lineTo(bl.trail[i].x * OUT_W, bl.trail[i].y * state.OUT_H);
        ctx.stroke();
      }
    }
    const tCount = state.trackedBlobs.length;
    if (dom.showLines.checked && tCount > 1) {
      ctx.strokeStyle = pal.line;
      ctx.lineWidth = 1.5 + b.mid * 3;
      ctx.beginPath();
      const maxDistSq = MAX_PLEXUS_DIST * MAX_PLEXUS_DIST;
      for (let i = 0; i < tCount; i++) {
        const a = state.trackedBlobs[i];
        const ax = a.cx * OUT_W;
        const ay = a.cy * state.OUT_H;
        for (let j = i + 1; j < tCount; j++) {
          const c = state.trackedBlobs[j];
          const dx = a.cx - c.cx;
          const dy = a.cy - c.cy;
          if (dx * dx + dy * dy <= maxDistSq) {
            ctx.moveTo(ax, ay);
            ctx.lineTo(c.cx * OUT_W, c.cy * state.OUT_H);
          }
        }
      }
      ctx.stroke();
    }
    const showCoords = tCount <= 4;
    const jitter = dom.audioToggle.checked ? b.high * 8 : 0;
    for (const bl of state.trackedBlobs) {
      const lifeFade = bl.lost > 0 ? 0.45 : 1;
      const bx = bl.x * OUT_W, by = bl.y * state.OUT_H, bw = bl.w * OUT_W, bh = bl.h * state.OUT_H;
      if (useEcho && bl.snap && bl.w * bl.h <= ECHO_MAX_VIEW_AREA) {
        ctx.save(); ctx.globalAlpha = 0.85 * lifeFade * blendAlpha; drawImageCover(ctx, bl.snap, bx, by, bw, bh); ctx.restore();
      }
      ctx.globalAlpha = lifeFade * blendAlpha;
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
    ctx.globalAlpha = 1;
  }
  ctx.restore();
  dom.blobCountEl.textContent = `${String(state.trackedBlobs.length).padStart(2, '0')} BLOBS`;
}

export function renderDiff(baseThresh, baseParam, blendAlpha, b, effectiveInvert, isCyan, shouldAnalyze) {
  if (shouldAnalyze || !state.prevLuma) {
    drawCover(procCtx, state.PROC_W, state.PROC_H, false);
    const luma = getLumaArray(procCtx.getImageData(0, 0, state.PROC_W, state.PROC_H), effectiveInvert);
    const outData = state.diffImgData.data;
    const decay = dom.diffHold.checked
      ? 0.985
      : Math.min(0.92, 0.72 + (baseParam / 420) + (b.low * 0.1));
    const sens = Math.max(8, (baseThresh * 0.25) - (b.low * 16));
    for (let i = 0; i < luma.length; i++) {
      const diff = state.prevLuma ? Math.abs(luma[i] - state.prevLuma[i]) : 0;
      let next = state.trailBuffer[i] * decay;
      if (diff > sens) { const peak = Math.min(255, 165 + diff * 0.9); if (peak > next) next = peak; }
      state.trailBuffer[i] = next;
      const rawIdx = next | 0;
      const idx = effectiveInvert ? 255 - rawIdx : rawIdx;
      const p4 = i << 2;
      outData[p4] = paletteLutR[idx]; outData[p4 + 1] = paletteLutG[idx]; outData[p4 + 2] = paletteLutB[idx]; outData[p4 + 3] = 255;
    }
    state.prevLuma = luma;
    procCtx.putImageData(state.diffImgData, 0, 0);
  }
  if (blendAlpha < 1) {
    drawCover(ctx, OUT_W, state.OUT_H, effectiveInvert);
    if (isCyan) applyCyanotypeGrade(ctx);
  }
  ctx.save();
  ctx.globalAlpha = blendAlpha;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(procCanvas, 0, 0, OUT_W, state.OUT_H);
  ctx.restore();
}

export function renderAscii(baseThresh, baseParam, blendAlpha, b, pal, effectiveInvert, isCyan, shouldAnalyze) {
  if (shouldAnalyze) {
    drawCover(procCtx, state.PROC_W, state.PROC_H, false);
    const luma = getLumaArray(procCtx.getImageData(0, 0, state.PROC_W, state.PROC_H), effectiveInvert);
    fxCtx.fillStyle = isCyan ? '#07193b' : '#000000';
    fxCtx.fillRect(0, 0, OUT_W, state.OUT_H);
    const useRunes = dom.asciiRunes.checked;
    const chars = useRunes ? ASCII_RUNES : ASCII_CLASSIC;
    const step = Math.max(5, Math.min(22, Math.round(baseParam / 4) + 5 + Math.round(b.mid * 7)));
    const cellW = OUT_W / (state.PROC_W / (step / 2));
    const cellH = cellW * 1.15;
    fxCtx.fillStyle = pal.fg;
    fxCtx.font = useRunes
      ? `${Math.round(cellH)}px "Noto Sans Runic", monospace`
      : `${Math.round(cellH)}px monospace`;

    const minLuma = baseThresh * 0.22;
    for (let y = 0; y < state.OUT_H; y += cellH) {
      for (let x = 0; x < OUT_W; x += cellW) {
        const l = luma[Math.min(state.PROC_H - 1, Math.floor((y / state.OUT_H) * state.PROC_H)) * state.PROC_W + Math.min(state.PROC_W - 1, Math.floor((x / OUT_W) * state.PROC_W))];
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
    drawCover(ctx, OUT_W, state.OUT_H, effectiveInvert);
    if (isCyan) applyCyanotypeGrade(ctx);
  }
  ctx.save();
  ctx.globalAlpha = blendAlpha;
  ctx.drawImage(fxCanvas, 0, 0, OUT_W, state.OUT_H);
  ctx.restore();
}

export function drawHudOverlay(targetCtx, b, pal) {
  targetCtx.save();
  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2;
  const mx = OUT_W / 2, my = state.OUT_H / 2;
  const crossSize = 30 + (dom.audioToggle.checked ? b.high * 34 : 0);
  targetCtx.beginPath();
  targetCtx.moveTo(mx - crossSize, my); targetCtx.lineTo(mx + crossSize, my);
  targetCtx.moveTo(mx, my - crossSize); targetCtx.lineTo(mx, my + crossSize);
  targetCtx.stroke();

  targetCtx.strokeStyle = pal.grid;
  targetCtx.lineWidth = 1;
  for (let x = OUT_W / 4; x < OUT_W; x += OUT_W / 4) {
    targetCtx.beginPath(); targetCtx.moveTo(x, 0); targetCtx.lineTo(x, state.OUT_H); targetCtx.stroke();
  }
  for (let y = state.OUT_H / 6; y < state.OUT_H; y += state.OUT_H / 6) {
    targetCtx.beginPath(); targetCtx.moveTo(0, y); targetCtx.lineTo(OUT_W, y); targetCtx.stroke();
  }

  if (dom.audioToggle.checked) {
    const baseY = 128, baseX = OUT_W - 148;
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

function fillShadowText(targetCtx, text, x, y, color) {
  targetCtx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  targetCtx.fillText(text, x + 2, y + 2);
  targetCtx.fillStyle = color;
  targetCtx.fillText(text, x, y);
}

export function drawUiOverlay(targetCtx, baseThresh, baseParam, pal) {
  targetCtx.save();
  const accent = pal.fg;
  const pad = 42;
  const cLen = 30;

  targetCtx.strokeStyle = pal.hud;
  targetCtx.lineWidth = 2;
  targetCtx.beginPath();
  targetCtx.moveTo(pad, pad + cLen); targetCtx.lineTo(pad, pad); targetCtx.lineTo(pad + cLen, pad);
  targetCtx.moveTo(OUT_W - pad - cLen, pad); targetCtx.lineTo(OUT_W - pad, pad); targetCtx.lineTo(OUT_W - pad, pad + cLen);
  targetCtx.moveTo(pad, state.OUT_H - pad - cLen); targetCtx.lineTo(pad, state.OUT_H - pad); targetCtx.lineTo(pad + cLen, state.OUT_H - pad);
  targetCtx.moveTo(OUT_W - pad - cLen, state.OUT_H - pad); targetCtx.lineTo(OUT_W - pad, state.OUT_H - pad); targetCtx.lineTo(OUT_W - pad, state.OUT_H - pad - cLen);
  targetCtx.stroke();

  targetCtx.font = '600 28px Cinzel, Georgia, serif';
  fillShadowText(targetCtx, 'D.D FILTER', pad + 18, pad + 42, accent);

  targetCtx.font = '18px monospace';
  targetCtx.textAlign = 'right';
  const modeLabel = state.mode ? state.mode.toUpperCase() : 'RAW';
  const rightTelemetry = state.mode === 'blob'
    ? `${modeLabel} · ${dom.blobCountEl.textContent}`
    : `${modeLabel} · ${pal.name}`;
  fillShadowText(targetCtx, rightTelemetry, OUT_W - pad - 18, pad + 38, 'rgba(255, 255, 255, 0.78)');

  targetCtx.textAlign = 'left';
  targetCtx.font = '16px monospace';
  fillShadowText(targetCtx, `${state.aspectMode} · ${String(state.currentFps).padStart(2, '0')} FPS`, pad + 18, state.OUT_H - pad - 20, 'rgba(255, 255, 255, 0.65)');

  targetCtx.textAlign = 'right';
  fillShadowText(targetCtx, `T${baseThresh} · P${baseParam}`, OUT_W - pad - 18, state.OUT_H - pad - 20, 'rgba(255, 255, 255, 0.65)');
  targetCtx.restore();
}
