import { PRESETS_KEY, PALETTE_KEYS, PALETTES, rebuildPaletteLut } from './config.js';
import { dom, state, haptic, showToast, updateSliderFill, syncMicroUI } from './state.js';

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
  const pal = PALETTES[state.paletteKey].name;
  if (state.mode === null) return `RAW · ${pal}`;
  if (state.mode === 'blob') {
    const extra = dom.showMicro.checked ? 'MICRO' : (dom.showLines.checked ? 'PLEXUS' : 'STD');
    return `BLOB · ${extra} · ${pal}`;
  }
  if (state.mode === 'glitch') return `GLITCH${dom.glitchPulse.checked ? ' · PULSE' : ''} · ${pal}`;
  if (state.mode === 'diff') return `DIFF${dom.diffHold.checked ? ' · HOLD' : ''} · ${pal}`;
  if (state.mode === 'ascii') return `ASCII${dom.asciiRunes.checked ? ' · RUNES' : ''} · ${pal}`;
  return `${state.mode.toUpperCase()} · ${pal}`;
}

function syncPresetButtonsUI() {
  dom.presetBtns.forEach((btn, i) => {
    const p = savedPresets[i];
    btn.classList.toggle('is-saved', Boolean(p));
    btn.textContent = p ? (p.name || `P${i + 1}`) : `P${i + 1}`;
  });
}

export function initPresets(applyModeConfig) {
  const openPresetModal = (slot) => {
    editingPresetSlot = slot;
    const existing = savedPresets[slot];
    dom.presetModalTitle.textContent = existing ? `EDITAR P${slot + 1}` : `GUARDAR P${slot + 1}`;
    dom.presetModalSummary.textContent = getCurrentStateSummary();
    dom.presetNameInput.value = existing?.name || '';
    dom.presetNameInput.placeholder = `P${slot + 1}`;
    dom.presetDeleteBtn.hidden = !existing;
    dom.presetSaveBtn.textContent = existing ? 'SOBRESCRIBIR' : 'GUARDAR';
    dom.presetOverlay.hidden = false;
    haptic(18);
    setTimeout(() => dom.presetNameInput.focus(), 60);
  };

  const closePresetModal = () => {
    dom.presetOverlay.hidden = true;
    editingPresetSlot = null;
  };

  const savePreset = (slot, rawName) => {
    const cleanName = (rawName || '').trim().toUpperCase().slice(0, 10) || `P${slot + 1}`;
    savedPresets[slot] = {
      name: cleanName,
      mode: state.mode,
      paletteIdx: state.paletteIdx,
      thresh: dom.threshInput.value,
      minArea: dom.minAreaInput.value,
      blend: dom.blendInput.value,
      showLines: dom.showLines.checked,
      showEcho: dom.showEcho.checked,
      showMicro: dom.showMicro.checked,
      glitchPulse: dom.glitchPulse.checked,
      diffHold: dom.diffHold.checked,
      asciiRunes: dom.asciiRunes.checked,
      invertLuma: state.invertLuma
    };
    persistPresets();
    syncPresetButtonsUI();
    haptic(22);
    showToast(`${cleanName} GUARDADO`);
  };

  const loadPreset = (slot) => {
    const p = savedPresets[slot];
    if (!p) { openPresetModal(slot); return; }
    state.mode = p.mode;
    dom.modeBtns.forEach(b => {
      const active = b.dataset.mode === state.mode;
      b.classList.toggle('is-active', active);
      b.setAttribute('aria-selected', String(active));
    });
    state.paletteIdx = p.paletteIdx ?? 0;
    state.paletteKey = PALETTE_KEYS[state.paletteIdx];
    const pal = PALETTES[state.paletteKey];
    dom.paletteName.textContent = pal.name;
    dom.paletteDot.style.background = dom.standbyDot.style.background = pal.fg;
    rebuildPaletteLut(pal);

    dom.threshInput.value = p.thresh;
    dom.minAreaInput.value = p.minArea;
    dom.blendInput.value = p.blend;
    dom.threshVal.textContent = p.thresh;
    dom.areaVal.textContent = p.minArea;
    dom.blendVal.textContent = p.blend;
    updateSliderFill(dom.threshInput);
    updateSliderFill(dom.minAreaInput);
    updateSliderFill(dom.blendInput);

    dom.showLines.checked = Boolean(p.showLines);
    dom.showEcho.checked = Boolean(p.showEcho);
    dom.showMicro.checked = Boolean(p.showMicro);
    dom.glitchPulse.checked = Boolean(p.glitchPulse);
    dom.diffHold.checked = Boolean(p.diffHold);
    dom.asciiRunes.checked = p.asciiRunes !== false;
    state.invertLuma = Boolean(p.invertLuma);
    dom.invBtn.classList.toggle('is-active', state.invertLuma);
    dom.invBtn.setAttribute('aria-pressed', String(state.invertLuma));

    syncMicroUI();
    applyModeConfig(state.mode);
    state.trackedBlobs = [];
    state.prevLuma = null;
    haptic(14);
    showToast(`${p.name || `P${slot + 1}`} · ${pal.name}`, pal.fg);
  };

  dom.presetSaveBtn.addEventListener('click', () => {
    if (editingPresetSlot === null) return;
    savePreset(editingPresetSlot, dom.presetNameInput.value);
    closePresetModal();
  });

  dom.presetDeleteBtn.addEventListener('click', () => {
    if (editingPresetSlot === null) return;
    savedPresets[editingPresetSlot] = null;
    persistPresets();
    syncPresetButtonsUI();
    haptic(14);
    showToast(`P${editingPresetSlot + 1} BORRADO`);
    closePresetModal();
  });

  dom.presetCancelBtn.addEventListener('click', closePresetModal);

  dom.presetNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && editingPresetSlot !== null) {
      savePreset(editingPresetSlot, dom.presetNameInput.value);
      closePresetModal();
    } else if (e.key === 'Escape') {
      closePresetModal();
    }
  });

  dom.presetBtns.forEach(btn => {
    const slot = Number(btn.dataset.slot);
    let holdTimer = null;
    let didOpenModal = false;
    btn.addEventListener('pointerdown', () => {
      didOpenModal = false;
      holdTimer = setTimeout(() => { didOpenModal = true; openPresetModal(slot); }, 550);
    });
    btn.addEventListener('pointerup', () => {
      clearTimeout(holdTimer);
      if (!didOpenModal) loadPreset(slot);
    });
    btn.addEventListener('pointercancel', () => clearTimeout(holdTimer));
  });

  syncPresetButtonsUI();
}