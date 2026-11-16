/**
 * Subtitle Settings Manager for KEIOL Mobile (Desktop Parity)
 * Handles font size, font family, color, opacity, background, and text edge styling.
 * Settings persist to localStorage and apply directly to #subtitle-display.
 */

export interface SubtitleSettings {
  fontFamily: string;
  fontSize: number; // in percent: 50, 75, 100 (default), 125, 150, 200
  fontColor: string;
  fontOpacity: number; // in percent: 25, 50, 75, 100
  backgroundColor: string;
  backgroundOpacity: number; // in percent: 0, 25, 50, 75, 100
  edgeStyle: string; // 'none' | 'drop-shadow' | 'outline' | 'raised' | 'depressed'
}

export const DEFAULT_SUBTITLE_SETTINGS: SubtitleSettings = {
  fontFamily: 'proportional-sans',
  fontSize: 100,
  fontColor: '#ffffff',
  fontOpacity: 100,
  backgroundColor: '#000000',
  backgroundOpacity: 75,
  edgeStyle: 'drop-shadow'
};

const STORAGE_KEY = 'keiol_subtitle_settings';

export class SubtitleSettingsManager {
  private settings: SubtitleSettings;

  constructor() {
    this.settings = this.loadSettings();
  }

  public getSettings(): SubtitleSettings {
    return { ...this.settings };
  }

  public updateSetting<K extends keyof SubtitleSettings>(key: K, value: SubtitleSettings[K]): void {
    this.settings[key] = value;
    this.saveSettings();
    this.applyToDisplay();
  }

  public updateAll(newSettings: Partial<SubtitleSettings>): void {
    this.settings = { ...this.settings, ...newSettings };
    this.saveSettings();
    this.applyToDisplay();
  }

  public resetToDefaults(): SubtitleSettings {
    this.settings = { ...DEFAULT_SUBTITLE_SETTINGS };
    this.saveSettings();
    this.applyToDisplay();
    return this.getSettings();
  }

  private loadSettings(): SubtitleSettings {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        return { ...DEFAULT_SUBTITLE_SETTINGS, ...JSON.parse(saved) };
      }
    } catch (_) {}
    return { ...DEFAULT_SUBTITLE_SETTINGS };
  }

  private saveSettings(): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch (_) {}
  }

  public hexToRgba(hex: string, opacityPercent: number): string {
    if (!hex || hex === 'none' || hex === 'transparent') return 'transparent';
    let c = hex.replace('#', '');
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    const num = parseInt(c, 16);
    const r = (num >> 16) & 255;
    const g = (num >> 8) & 255;
    const b = num & 255;
    const a = Math.max(0, Math.min(1, (opacityPercent || 100) / 100));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }

  public getFontFamilyCss(familyKey: string): string {
    switch (familyKey) {
      case 'monospace-sans':
        return '"Lucida Console", Monaco, "Courier New", monospace';
      case 'proportional-serif':
        return '"Times New Roman", Times, Georgia, serif';
      case 'casual':
        return '"Comic Sans MS", "Caveat", "Segoe Print", cursive';
      case 'cursive':
        return '"Brush Script MT", "Segoe Script", cursive';
      case 'proportional-sans':
      default:
        return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    }
  }

  public getEdgeShadowCss(edgeKey: string): string {
    switch (edgeKey) {
      case 'none':
        return 'none';
      case 'raised':
        return '-1px -1px 0 rgba(255, 255, 255, 0.4), 1px 1px 0 rgba(0, 0, 0, 0.9), 2px 2px 2px rgba(0, 0, 0, 0.8)';
      case 'depressed':
        return '1px 1px 0 rgba(255, 255, 255, 0.4), -1px -1px 0 rgba(0, 0, 0, 0.9), -2px -2px 2px rgba(0, 0, 0, 0.8)';
      case 'outline':
        return '-2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 2px 2px 0 #000, 0 -2px 0 #000, 0 2px 0 #000, -2px 0 0 #000, 2px 0 0 #000';
      case 'drop-shadow':
      default:
        return '2px 2px 3px rgba(0, 0, 0, 0.9), 0 0 2px rgba(0, 0, 0, 0.8)';
    }
  }

  public applyToElement(target: HTMLElement, preview = false): void {
    if (!target) return;
    const s = this.settings;
    const basePx = preview ? 15 : 20; // 20px base for mobile video player in landscape
    const sizePx = `${Math.round(basePx * (s.fontSize / 100))}px`;
    const color = this.hexToRgba(s.fontColor, s.fontOpacity);
    const bg = this.hexToRgba(s.backgroundColor, s.backgroundOpacity);
    const shadow = this.getEdgeShadowCss(s.edgeStyle);
    const family = this.getFontFamilyCss(s.fontFamily);

    target.style.fontFamily = family;
    target.style.fontSize = sizePx;
    target.style.color = color;
    target.style.textShadow = shadow;
    target.style.backgroundColor = bg;
  }

  public applyToDisplay(): void {
    const displayEl = document.getElementById('subtitle-display');
    if (displayEl) {
      this.applyToElement(displayEl);
    }
    const root = document.documentElement;
    if (root) {
      const s = this.settings;
      root.style.setProperty('--sub-font', this.getFontFamilyCss(s.fontFamily));
      root.style.setProperty('--sub-size', `${s.fontSize}%`);
      root.style.setProperty('--sub-color', this.hexToRgba(s.fontColor, s.fontOpacity));
      root.style.setProperty('--sub-bg', this.hexToRgba(s.backgroundColor, s.backgroundOpacity));
      root.style.setProperty('--sub-shadow', this.getEdgeShadowCss(s.edgeStyle));
    }
  }
}

export const subtitleSettingsManager = new SubtitleSettingsManager();
