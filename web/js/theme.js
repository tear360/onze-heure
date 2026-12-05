/* Thème personnel : deux couleurs (principale + fond) appliquées en variables
   CSS. Les nuances (survol, transparences, texte) sont déduites des deux
   couleurs choisies pour rester lisibles. */

export const DEFAULT_THEME = { accent: '#1ed760', background: '#000000' };

const CACHE_KEY = 'onzeheure.theme.v1';
const HEX = /^#[0-9a-f]{6}$/i;

/** Renvoie un thème valide, ou null si les deux couleurs sont absentes/invalides. */
export function normalizeTheme(value) {
  if (!value || typeof value !== 'object') return null;
  const accent = String(value.accent || '').trim();
  const background = String(value.background || '').trim();
  if (!HEX.test(accent) || !HEX.test(background)) return null;
  return { accent: accent.toLowerCase(), background: background.toLowerCase() };
}

function channels(hexColor) {
  return [1, 3, 5].map((index) => parseInt(hexColor.slice(index, index + 2), 16));
}

function toHex(rgb) {
  return `#${rgb
    .map((value) => Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0'))
    .join('')}`;
}

function mix(base, target, ratio) {
  const from = channels(base);
  const to = channels(target);
  return toHex(from.map((value, index) => value + (to[index] - value) * ratio));
}

function rgba(color, alpha) {
  return `rgba(${channels(color).join(', ')}, ${alpha})`;
}

function luminance(color) {
  const [r, g, b] = channels(color).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Variables CSS correspondant au thème : accent, surfaces et texte. */
export function themeVariables(theme) {
  const accent = theme.accent;
  const background = theme.background;
  const light = luminance(background) > 0.5;
  const towards = light ? '#000000' : '#ffffff';

  return {
    '--accent': accent,
    '--accent-hover': mix(accent, '#ffffff', 0.16),
    '--accent-soft': rgba(accent, 0.14),
    '--accent-line': rgba(accent, 0.5),
    '--accent-glow': rgba(accent, 0.18),
    '--accent-glow-soft': rgba(accent, 0.06),
    '--accent-glow-strong': rgba(accent, 0.55),
    '--accent-selection': rgba(accent, 0.3),
    '--accent-ink': luminance(accent) > 0.35 ? '#0b0b0b' : '#ffffff',
    '--accent-tint': mix(background, accent, 0.12),
    '--bg': background,
    '--bg-sidebar': background,
    '--surface': mix(background, towards, 0.07),
    '--surface-hover': mix(background, towards, 0.12),
    '--surface-raised': mix(background, towards, 0.11),
    '--surface-input': mix(background, towards, 0.14),
    '--pill': mix(background, towards, 0.16),
    '--fg': light ? '#0b0b0b' : '#ffffff',
    '--fg-dim': light ? '#4a4a4a' : '#b3b3b3',
    '--fg-faint': light ? '#6b6b6b' : '#7d7d7d',
    '--line': light ? 'rgba(0, 0, 0, 0.08)' : 'rgba(255, 255, 255, 0.065)',
    '--line-strong': light ? 'rgba(0, 0, 0, 0.14)' : 'rgba(255, 255, 255, 0.12)',
  };
}

/** Applique le thème (défaut si aucune des deux couleurs n'est valide). */
export function applyTheme(value, { persist = false } = {}) {
  const theme = normalizeTheme(value) || DEFAULT_THEME;
  const root = document.documentElement;
  for (const [name, color] of Object.entries(themeVariables(theme))) {
    root.style.setProperty(name, color);
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme.background);
  if (persist) {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(theme));
    } catch {
      /* stockage indisponible */
    }
  }
  return theme;
}

/** Dernier thème connu de ce navigateur : peinture immédiate au démarrage. */
export function cachedTheme() {
  try {
    return normalizeTheme(JSON.parse(localStorage.getItem(CACHE_KEY) || 'null')) || DEFAULT_THEME;
  } catch {
    return DEFAULT_THEME;
  }
}
