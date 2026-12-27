import { OUT_W, PALETTES } from './config.js';
import { dom, state, recCanvas, recCtx, haptic, showError, hideError, syncTorchUI, updateSliderFill } from './state.js';
import { drawUiOverlay } from './effects.js';

let audioCtx = null;
let analyser = null;
let audioData = null;
let mediaRecorder = null;
let recordedChunks = [];
let recStartTime = 0;
let recTimerInterval = null;
let backCameraIds = [];
let activeBackCamIdx = 0;
let zoomHoldTimer = null;
let zoomWheelHideTimer = null;

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) return;
  try {
    if (!state.wakeLock) {
      state.wakeLock = await navigator.wakeLock.request('screen');
      state.wakeLock.addEventListener('release', () => { state.wakeLock = null; });
    }
  } catch {}
}

async function releaseWakeLock() {
  if (!state.wakeLock) return;
  try { await state.wakeLock.release(); } catch {}
  state.wakeLock = null;
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.currentStream) requestWakeLock();
});

export function updateAudioBands() {
  if (!analyser || !audioData) {
    state.bands.low *= 0.85; state.bands.mid *= 0.85; state.bands.high *= 0.85;
    return state.bands;
  }
  analyser.getByteFrequencyData(audioData);
  const len = audioData.length;
  let lSum = 0, mSum = 0, hSum = 0;
  for (let i = 0; i < 10; i++) lSum += audioData[i];
  for (let i = 10; i < 48; i++) mSum += audioData[i];
  for (let i = 48; i < len; i++) hSum += audioData[i];
  state.bands.low = state.bands.low * 0.62 + Math.min(1, (lSum / 10 / 255) * 1.6) * 0.38;
  state.bands.mid = state.bands.mid * 0.65 + Math.min(1, (mSum / 38 / 255) * 2.2) * 0.35;
  state.bands.high = state.bands.high * 0.6 + Math.min(1, (hSum / (len - 48) / 255) * 3.0) * 0.4;
  return state.bands;
}

export async function enableAudio() {
  if (!navigator.mediaDevices?.getUserMedia) {
    showError('Este entorno no permite micrófono.');
    dom.audioToggle.checked = false;
    return;
  }
  try {
    state.audioStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    analyser = audioCtx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.65;
    audioCtx.createMediaStreamSource(state.audioStream).connect(analyser);
    audioData = new Uint8Array(analyser.frequencyBinCount);
    hideError();
  } catch (err) {
    showError('Error de micrófono: ' + err.message);
    dom.audioToggle.checked = false;
  }
}

export function disableAudio() {
  if (state.audioStream) { state.audioStream.getTracks().forEach(t => t.stop()); state.audioStream = null; }
  if (audioCtx) { audioCtx.close().catch(() => {}); audioCtx = null; }
  analyser = audioData = null;
  state.bands.low = state.bands.mid = state.bands.high = 0;
}

export function stopStream() {
  if (state.currentStream) { state.currentStream.getTracks().forEach(t => t.stop()); state.currentStream = null; }
  state.torchOn = false;
  syncTorchUI();
  dom.torchBtn.disabled = dom.floatingTorchBtn.disabled = true;
  releaseWakeLock();
  if (state.animationId) { cancelAnimationFrame(state.animationId); state.animationId = null; }
}

export async function toggleTorch() {
  const track = state.currentStream?.getVideoTracks()[0];
  if (!track) return;
  try {
    await track.applyConstraints({ advanced: [{ torch: !state.torchOn }] });
    state.torchOn = !state.torchOn;
    syncTorchUI();
  } catch {
    showError('No se pudo activar la linterna.');
  }
}

async function detectBackCameras() {
  if (!navigator.mediaDevices?.enumerateDevices) return;
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    const backs = devices.filter(d => d.kind === 'videoinput' && /back|rear|environment/i.test(d.label));
    backCameraIds = backs.length >= 2 ? backs.map(d => d.deviceId) : [];
    dom.zoom05Btn.hidden = backCameraIds.length < 2;
  } catch {
    dom.zoom05Btn.hidden = true;
  }
}

export async function startCamera(loopFn, deviceId) {
  hideError();
  stopStream();
  state.isFileSource = false;
  dom.playPauseBtn.hidden = true;
  state.trackedBlobs = [];
  state.prevLuma = null;
  state.trailBuffer.fill(0);

  if (!navigator.mediaDevices?.getUserMedia) {
    showError('Este entorno no permite cámara. Abrí la app desde HTTPS (GitHub Pages).');
    return;
  }

  const videoConstraints = deviceId
    ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
    : { facingMode: { ideal: state.facingMode }, width: { ideal: 1920 }, height: { ideal: 1080 } };

  try {
    state.currentStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    dom.video.srcObject = state.currentStream;
    await dom.video.play();
    const track = state.currentStream.getVideoTracks()[0];
    if (track && typeof track.getCapabilities === 'function') {
      dom.torchBtn.disabled = dom.floatingTorchBtn.disabled = !track.getCapabilities().torch;
    }
    if (state.facingMode === 'environment') detectBackCameras();
    else dom.zoom05Btn.hidden = true;
    dom.standbyHint.hidden = true;
    dom.zoomWrap.hidden = false;
    dom.camBtn.classList.remove('is-standby');
    dom.recBtn.disabled = dom.floatingRecBtn.disabled = dom.snapBtn.disabled = false;
    requestWakeLock();
    loopFn();
  } catch (err) {
    if (err.name !== 'AbortError') showError('Error de cámara: ' + err.message);
  }
}

export function bindZoomControls(loopFn) {
  const formatZoomLabel = (val) => (Number.isInteger(val) ? `${val}x` : `${val.toFixed(1)}x`);
  const updateZoomButtonsUI = () => {
    const exactLabel = formatZoomLabel(state.zoomLevel);
    dom.zoomWheelVal.textContent = `${state.zoomLevel.toFixed(1)}x`;
    dom.zoomRange.value = String(state.zoomLevel);
    updateSliderFill(dom.zoomRange);
    const isOneActive = !state.usingWideLens && state.zoomLevel < 2;
    const isTwoActive = !state.usingWideLens && state.zoomLevel >= 2;
    dom.zoom05Btn.classList.toggle('is-active', state.usingWideLens);
    dom.zoom1Btn.classList.toggle('is-active', isOneActive);
    dom.zoom2Btn.classList.toggle('is-active', isTwoActive);
    dom.zoom1Btn.textContent = isOneActive ? exactLabel : '1x';
    dom.zoom2Btn.textContent = isTwoActive ? exactLabel : '2x';
  };
  const showZoomWheel = () => { dom.zoomWheel.hidden = false; clearTimeout(zoomWheelHideTimer); };
  const scheduleHideZoomWheel = () => {
    clearTimeout(zoomWheelHideTimer);
    zoomWheelHideTimer = setTimeout(() => { dom.zoomWheel.hidden = true; }, 1600);
  };

  dom.zoom05Btn.addEventListener('click', () => {
    if (backCameraIds.length < 2) return;
    state.usingWideLens = true;
    activeBackCamIdx = Math.min(1, backCameraIds.length - 1);
    state.zoomLevel = 1;
    updateZoomButtonsUI();
    startCamera(loopFn, backCameraIds[activeBackCamIdx]);
  });

  [dom.zoom1Btn, dom.zoom2Btn].forEach(btn => {
    btn.addEventListener('click', () => {
      const needRestart = state.usingWideLens;
      state.usingWideLens = false;
      activeBackCamIdx = 0;
      state.zoomLevel = Number(btn.dataset.zoom);
      updateZoomButtonsUI();
      if (needRestart && backCameraIds.length > 0) startCamera(loopFn, backCameraIds[0]);
    });
  });

  [dom.zoom05Btn, dom.zoom1Btn, dom.zoom2Btn].forEach(btn => {
    btn.addEventListener('pointerdown', () => { zoomHoldTimer = setTimeout(showZoomWheel, 320); });
    btn.addEventListener('pointerup', () => {
      clearTimeout(zoomHoldTimer);
      if (!dom.zoomWheel.hidden) scheduleHideZoomWheel();
    });
    btn.addEventListener('pointercancel', () => clearTimeout(zoomHoldTimer));
  });

  dom.zoomRange.addEventListener('input', () => {
    state.usingWideLens = false;
    state.zoomLevel = parseFloat(dom.zoomRange.value);
    updateZoomButtonsUI();
    showZoomWheel();
  });
  dom.zoomRange.addEventListener('change', scheduleHideZoomWheel);
  updateZoomButtonsUI();
  return updateZoomButtonsUI;
}

function startRecTimer() {
  recStartTime = performance.now();
  dom.recTimerEl.textContent = '00:00';
  dom.recStatus.hidden = false;
  clearInterval(recTimerInterval);
  recTimerInterval = setInterval(() => {
    const s = Math.floor((performance.now() - recStartTime) / 1000);
    dom.recTimerEl.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
  }, 250);
}

function stopRecTimer() {
  clearInterval(recTimerInterval);
  recTimerInterval = null;
  dom.recStatus.hidden = true;
}

export function takeSnap() {
  if (dom.video.readyState < 2 || !dom.video.videoWidth || !dom.video.videoHeight) return;
  recCtx.drawImage(dom.canvas, 0, 0, OUT_W, state.OUT_H);
  if (dom.uiToggle.checked) {
    drawUiOverlay(recCtx, parseInt(dom.threshInput.value, 10), parseInt(dom.minAreaInput.value, 10), PALETTES[state.paletteKey]);
  }
  haptic(18);
  const a = document.createElement('a');
  a.download = `dd-filter-${Date.now()}.png`;
  a.href = recCanvas.toDataURL('image/png');
  a.click();
}

export function toggleRecording() {
  if (dom.recBtn.disabled) return;
  if (!state.isRecording) {
    const tracks = [...recCanvas.captureStream(30).getVideoTracks()];
    if (state.audioStream) tracks.push(...state.audioStream.getAudioTracks());
    const mime = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp9',
      'video/webm'
    ].find(m => MediaRecorder.isTypeSupported(m)) || '';
    const recOpts = mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : { videoBitsPerSecond: 8_000_000 };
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
    state.isRecording = true;
    dom.aspectBtn.disabled = true;
    haptic(22);
    dom.recBtn.textContent = 'STOP';
    dom.recBtn.classList.add('is-recording');
    dom.floatingRecBtn.classList.add('is-recording');
    startRecTimer();
  } else {
    mediaRecorder.stop();
    state.isRecording = false;
    dom.aspectBtn.disabled = false;
    haptic(14);
    dom.recBtn.textContent = 'REC';
    dom.recBtn.classList.remove('is-recording');
    dom.floatingRecBtn.classList.remove('is-recording');
    stopRecTimer();
  }
}