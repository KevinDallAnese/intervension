export const OUT_W = 1080;
export const ANALYZE_EVERY = 3;
export const MAX_TRAIL = 4;
export const MAX_BLOBS = 8;
export const MAX_MICRO_BLOBS = 45;
export const MAX_MICRO_LABELS = 20;
export const MICRO_MIN_BOX_PX = 16;
export const MAX_PLEXUS_DIST = 0.42;
export const ECHO_MAX_DIM = 260;
export const ECHO_MAX_VIEW_AREA = 0.35;
export const ASCII_CLASSIC = ' .:-=+*#%@';
export const ASCII_RUNES = ' .·ᛁᛚᛏᛃᚲᚾᛉᚱᚦᛒᚺᛗᛞᛟ';
export const PRESETS_KEY = 'dd_filter_presets_v1';
export const TOUR_KEY = 'dd_filter_tour_skip_v3';

export const MODE_CONFIG = {
  clean: { p1: 'UMBRAL', p2: 'TAMAÑO', usesBlobToggles: false },
  blob: { p1: 'UMBRAL', p2: 'TAMAÑO', usesBlobToggles: true },
  glitch: { p1: 'INTENS', p2: 'DESFASE', usesBlobToggles: false },
  diff: { p1: 'SENS', p2: 'ESTELA', usesBlobToggles: false },
  ascii: { p1: 'LUZ', p2: 'ESCALA', usesBlobToggles: false }
};

export const PALETTE_KEYS = ['mono', 'term', 'heat', 'red', 'cyan'];

export const PALETTES = {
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

export const paletteLutR = new Uint8Array(256);
export const paletteLutG = new Uint8Array(256);
export const paletteLutB = new Uint8Array(256);

export function rebuildPaletteLut(pal) {
  paletteLutR[0] = paletteLutG[0] = paletteLutB[0] = 0;
  for (let v = 1; v < 256; v++) {
    const [r, g, b] = pal.rgb(v);
    paletteLutR[v] = r;
    paletteLutG[v] = g;
    paletteLutB[v] = b;
  }
}