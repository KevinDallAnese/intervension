import { TOUR_KEY } from './config.js';
import { dom } from './state.js';

let deferredInstallPrompt = null;
const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIosSafari = () =>
  /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream && !isStandalone();

const BASE_TOUR_STEPS = [
  { title: 'Paletas por swipe', text: 'Deslizá horizontalmente sobre el visor para cambiar de color al instante (MONO, TERM, HEAT, RED, CYAN).' },
  { title: 'Runas y presets', text: 'Probá RUNES en ASCII, PULSE en GLITCH o HOLD TRAIL en DIFF. Tocá P1/P2/P3 para cargar un preset o mantené apretado para editarlo, nombrarlo o borrarlo.' },
  { title: 'Doble tap y 3:4', text: 'Hacé doble tap en UMBRAL, TAMAÑO o BLEND para resetear. Tocá 9:16 arriba para cambiar a 3:4.' },
  { title: 'Modo limpio y captura', text: 'Tocá HIDE para grabar en vivo con la pantalla libre, o usá el ícono de obturador para guardar un PNG.' }
];

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
const lerp = (a, b, t) => a + (b - a) * t;

export function initTour() {
  let tourIdx = 0;
  let tiltActive = false;
  let tiltRaf = null;
  const MAX_TILT = 14;
  const tiltTarget = { rx: 0, ry: 0 };
  const tiltCurr = { rx: 0, ry: 0 };

  const getTourSteps = () => {
    const steps = [...BASE_TOUR_STEPS];
    if (!isStandalone() && deferredInstallPrompt) {
      steps.push({ title: 'Instalar como app', text: 'Agregá D.D Filter a tu pantalla de inicio para abrirla en pantalla completa.', isInstall: true });
    } else if (isIosSafari()) {
      steps.push({ title: 'Instalar en iPhone', text: 'Tocá Compartir en Safari y elegí "Agregar a inicio".', isIosHint: true });
    }
    return steps;
  };

  const renderTourStep = () => {
    const steps = getTourSteps();
    if (tourIdx >= steps.length) tourIdx = steps.length - 1;
    const s = steps[tourIdx];
    const isLast = tourIdx === steps.length - 1;
    const showInstall = Boolean(s.isInstall && deferredInstallPrompt);
    dom.tourStepEl.textContent = `0${tourIdx + 1} / 0${steps.length}`;
    dom.tourTitleEl.textContent = s.title;
    dom.tourTextEl.textContent = s.text;
    dom.tourInstallBtn.hidden = !showInstall;
    dom.tourNextBtn.classList.toggle('is-ghost', showInstall);
    dom.tourNextBtn.textContent = isLast ? 'LISTO' : 'SIGUIENTE';
  };

  const handleDeviceOrientation = (e) => {
    if (!tiltActive || e.gamma === null || e.beta === null) return;
    tiltTarget.ry = clamp(e.gamma / 22, -1, 1) * MAX_TILT;
    tiltTarget.rx = -clamp((e.beta - 45) / 22, -1, 1) * MAX_TILT;
  };

  const handleTourPointerMove = (e) => {
    if (!tiltActive) return;
    const rect = dom.tourBubble.getBoundingClientRect();
    tiltTarget.ry = clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1) * MAX_TILT;
    tiltTarget.rx = -clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1) * MAX_TILT;
  };

  const handleTourPointerLeave = () => { tiltTarget.rx = 0; tiltTarget.ry = 0; };

  const tiltLoop = () => {
    if (!tiltActive) return;
    tiltCurr.rx = lerp(tiltCurr.rx, tiltTarget.rx, 0.14);
    tiltCurr.ry = lerp(tiltCurr.ry, tiltTarget.ry, 0.14);
    dom.tourBubble.style.setProperty('--rx', `${tiltCurr.rx.toFixed(2)}deg`);
    dom.tourBubble.style.setProperty('--ry', `${tiltCurr.ry.toFixed(2)}deg`);
    tiltRaf = requestAnimationFrame(tiltLoop);
  };

  const closeTour = () => {
    tiltActive = false;
    if (tiltRaf) { cancelAnimationFrame(tiltRaf); tiltRaf = null; }
    window.removeEventListener('deviceorientation', handleDeviceOrientation);
    dom.tourOverlay.removeEventListener('pointermove', handleTourPointerMove);
    dom.tourOverlay.removeEventListener('pointerleave', handleTourPointerLeave);
    if (dom.tourDontShow.checked) {
      try { localStorage.setItem(TOUR_KEY, '1'); } catch {}
    }
    dom.tourOverlay.hidden = true;
  };

  const openTour = () => {
    tourIdx = 0;
    dom.tourDontShow.checked = false;
    renderTourStep();
    dom.tourOverlay.hidden = false;
    if (tiltActive) return;
    tiltActive = true;
    window.addEventListener('deviceorientation', handleDeviceOrientation, { passive: true });
    dom.tourOverlay.addEventListener('pointermove', handleTourPointerMove);
    dom.tourOverlay.addEventListener('pointerleave', handleTourPointerLeave);
    tiltLoop();
  };

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (!dom.tourOverlay.hidden) renderTourStep();
  });

  window.addEventListener('appinstalled', () => {
    deferredInstallPrompt = null;
    if (!dom.tourOverlay.hidden) closeTour();
  });

  dom.helpBtn.addEventListener('click', openTour);
  dom.tourInstallBtn.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
    closeTour();
  });
  dom.tourSkipBtn.addEventListener('click', closeTour);
  dom.tourNextBtn.addEventListener('click', () => {
    const steps = getTourSteps();
    if (tourIdx < steps.length - 1) { tourIdx++; renderTourStep(); }
    else closeTour();
  });

  try {
    if (localStorage.getItem(TOUR_KEY) !== '1') openTour();
  } catch {
    openTour();
  }
}