/**
 * KEIOL Mobile - Theme & Accent Color Manager (PC Parity)
 * Applies accent color & surface theme tokens across CSS custom properties.
 */

export interface ThemeAccentPreset {
  id: string;
  name: string;
  hex: string;
  hoverHex: string;
}

export const ACCENT_PRESETS: ThemeAccentPreset[] = [
  { id: 'crimson', name: 'Merah KEIOL (Default)', hex: '#E50914', hoverHex: '#F40612' },
  { id: 'cobalt', name: 'Biru Kobalt', hex: '#2563EB', hoverHex: '#3B82F6' },
  { id: 'emerald', name: 'Hijau Zamrud', hex: '#10B981', hoverHex: '#34D399' },
  { id: 'amber', name: 'Emas Amber', hex: '#F59E0B', hoverHex: '#FBBF24' },
  { id: 'violet', name: 'Ungu Violet', hex: '#8B5CF6', hoverHex: '#A78BFA' },
];

const ACCENT_STORAGE_KEY = 'keiol_setting_accent';
const SKIP_INTRO_STORAGE_KEY = 'keiol_setting_skip_intro_sec';
const FILM_SERVER_STORAGE_KEY = 'keiol_setting_film_server';

export const DEFAULT_FILM_SERVER = 'cast';

export function getSavedDefaultFilmServer(): string {
  try {
    const raw = (localStorage.getItem(FILM_SERVER_STORAGE_KEY) || '').trim().toLowerCase();
    if (raw) return raw;
  } catch (_) {}
  return DEFAULT_FILM_SERVER;
}

export function saveDefaultFilmServer(server: string): string {
  const normalized = (server || DEFAULT_FILM_SERVER).trim().toLowerCase() || DEFAULT_FILM_SERVER;
  try {
    localStorage.setItem(FILM_SERVER_STORAGE_KEY, normalized);
    window.dispatchEvent(new CustomEvent('keiol-film-server-updated', { detail: { server: normalized } }));
  } catch (_) {}
  return normalized;
}

export function getSavedAccentHex(): string {
  try {
    return localStorage.getItem(ACCENT_STORAGE_KEY) || '#E50914';
  } catch (_) {
    return '#E50914';
  }
}

export function applyAccentColor(hex: string): void {
  const preset = ACCENT_PRESETS.find((p) => p.hex.toLowerCase() === hex.toLowerCase()) || ACCENT_PRESETS[0];
  try {
    localStorage.setItem(ACCENT_STORAGE_KEY, preset.hex);
  } catch (_) {}
  const root = document.documentElement;
  if (root) {
    root.style.setProperty('--brand-red', preset.hex);
    root.style.setProperty('--brand-red-hover', preset.hoverHex);
    root.style.setProperty('--text-accent', preset.hex);
    root.style.setProperty('--accent-red', preset.hex);
    root.style.setProperty('--accent-color', preset.hex);
    root.style.setProperty('--accent-red-hover', preset.hoverHex);
  }
}

export function getSavedSkipIntroSeconds(): number {
  try {
    const raw = parseInt(localStorage.getItem(SKIP_INTRO_STORAGE_KEY) || '85', 10);
    if (Number.isFinite(raw) && raw >= 5 && raw <= 300) return raw;
  } catch (_) {}
  return 85;
}

export function saveSkipIntroSeconds(sec: number): number {
  const clamped = Math.max(5, Math.min(300, Math.round(Number(sec) || 85)));
  try {
    localStorage.setItem(SKIP_INTRO_STORAGE_KEY, String(clamped));
    window.dispatchEvent(new CustomEvent('keiol-skip-intro-updated', { detail: { seconds: clamped } }));
  } catch (_) {}
  return clamped;
}

export function resetAllAppPreferences(): void {
  const keys = [
    ACCENT_STORAGE_KEY,
    SKIP_INTRO_STORAGE_KEY,
    'keiol_setting_speed',
    'keiol_setting_aniskip',
    'keiol_aniskip_auto',
    'keiol_setting_quality',
    'keiol_setting_comic_mode',
    'keiol_setting_doh',
    'keiol_setting_film_server',
    'keiol_subtitle_settings',
  ];
  keys.forEach((k) => {
    try {
      localStorage.removeItem(k);
    } catch (_) {}
  });
  applyAccentColor('#E50914');
}
