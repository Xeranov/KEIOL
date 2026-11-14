/**
 * Subtitle Customization Manager (YouTube Style)
 * Handles font family, size, color, opacity, background, window, and text edge styling.
 * Settings persist to localStorage and apply directly to #subtitleDisplay and active cues.
 */

const DEFAULT_SUBTITLE_SETTINGS = {
  fontFamily: 'proportional-sans',
  fontSize: 100,
  fontColor: '#ffffff',
  fontOpacity: 100,
  backgroundColor: '#000000',
  backgroundOpacity: 75,
  windowColor: '#000000',
  windowOpacity: 0,
  edgeStyle: 'drop-shadow'
};

class SubtitleSettingsManager {
  constructor() {
    this.storageKey = 'keiol_subtitle_settings';
    this.settings = this.loadSettings();

    this.modal = null;
    this.previewText = null;
    this.previewBox = null;
    this.subtitleDisplay = null;

    // Bound select inputs
    this.inputFontFamily = null;
    this.inputFontSize = null;
    this.inputFontColor = null;
    this.inputFontOpacity = null;
    this.inputBgColor = null;
    this.inputBgOpacity = null;
    this.inputWindowColor = null;
    this.inputWindowOpacity = null;
    this.inputEdgeStyle = null;

    this.init();
  }

  loadSettings() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved) {
        return Object.assign({}, DEFAULT_SUBTITLE_SETTINGS, JSON.parse(saved));
      }
    } catch (e) {
      console.warn('Failed to parse subtitle settings from localStorage:', e);
    }
    return Object.assign({}, DEFAULT_SUBTITLE_SETTINGS);
  }

  saveSettings() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.settings));
    } catch (e) {
      console.warn('Failed to save subtitle settings to localStorage:', e);
    }
  }

  init() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => this.setupDOM());
    } else {
      this.setupDOM();
    }
  }

  setupDOM() {
    this.modal = document.getElementById('subtitleSettingsModal');
    this.previewText = document.getElementById('subPreviewText');
    this.previewBox = document.getElementById('subPreviewBox');
    this.subtitleDisplay = document.getElementById('subtitleDisplay');

    this.inputFontFamily = document.getElementById('subFontFamily');
    this.inputFontSize = document.getElementById('subFontSize');
    this.inputFontColor = document.getElementById('subFontColor');
    this.inputFontOpacity = document.getElementById('subFontOpacity');
    this.inputBgColor = document.getElementById('subBgColor');
    this.inputBgOpacity = document.getElementById('subBgOpacity');
    this.inputWindowColor = document.getElementById('subWindowColor');
    this.inputWindowOpacity = document.getElementById('subWindowOpacity');
    this.inputEdgeStyle = document.getElementById('subEdgeStyle');

    // Settings Tab Subtitle Controls
    this.subTabFontFamily = document.getElementById('subTabFontFamily');
    this.subTabFontSize = document.getElementById('subTabFontSize');
    this.subTabFontColor = document.getElementById('subTabFontColor');
    this.subTabEdgeStyle = document.getElementById('subTabEdgeStyle');
    this.subTabBgColor = document.getElementById('subTabBgColor');
    this.subTabBgOpacity = document.getElementById('subTabBgOpacity');
    this.subSettingsPreviewBox = document.getElementById('subSettingsPreviewBox');
    this.subSettingsPreviewText = document.getElementById('subSettingsPreviewText');

    this.bindInputs();
    this.syncInputsWithSettings();
    this.initDraggable();
    this.applySettings();

    // Modal close & action buttons
    const btnClose = document.getElementById('btnCloseSubSettings');
    if (btnClose) btnClose.addEventListener('click', () => this.closeModal());

    const btnApply = document.getElementById('btnApplySubSettings');
    if (btnApply) btnApply.addEventListener('click', () => this.closeModal());

    const btnReset = document.getElementById('btnResetSubSettings');
    if (btnReset) {
      btnReset.addEventListener('click', () => {
        this.resetToDefaults();
      });
    }

    const btnOpenFromSettings = document.getElementById('btnOpenSubModalFromSettings');
    if (btnOpenFromSettings) {
      btnOpenFromSettings.addEventListener('click', () => this.openModal());
    }

    const btnResetFromSettings = document.getElementById('btnResetSubFromSettings');
    if (btnResetFromSettings) {
      btnResetFromSettings.addEventListener('click', () => this.resetToDefaults());
    }

    // Close on backdrop click
    if (this.modal) {
      this.modal.addEventListener('click', (e) => {
        if (e.target === this.modal) this.closeModal();
      });
    }
  }

  bindInputs() {
    const attach = (el, key, isNumber = false) => {
      if (!el) return;
      el.addEventListener('change', () => {
        this.settings[key] = isNumber ? parseInt(el.value, 10) : el.value;
        this.saveSettings();
        this.applySettings();
      });
    };

    attach(this.inputFontFamily, 'fontFamily');
    attach(this.inputFontSize, 'fontSize', true);
    attach(this.inputFontColor, 'fontColor');
    attach(this.inputFontOpacity, 'fontOpacity', true);
    attach(this.inputBgColor, 'backgroundColor');
    attach(this.inputBgOpacity, 'backgroundOpacity', true);
    attach(this.inputWindowColor, 'windowColor');
    attach(this.inputWindowOpacity, 'windowOpacity', true);
    attach(this.inputEdgeStyle, 'edgeStyle');

    // Settings tab controls
    attach(this.subTabFontFamily, 'fontFamily');
    attach(this.subTabFontSize, 'fontSize', true);
    attach(this.subTabFontColor, 'fontColor');
    attach(this.subTabEdgeStyle, 'edgeStyle');
    attach(this.subTabBgColor, 'backgroundColor');
    attach(this.subTabBgOpacity, 'backgroundOpacity', true);
  }

  syncInputsWithSettings() {
    if (this.inputFontFamily) this.inputFontFamily.value = this.settings.fontFamily;
    if (this.inputFontSize) this.inputFontSize.value = String(this.settings.fontSize);
    if (this.inputFontColor) this.inputFontColor.value = this.settings.fontColor;
    if (this.inputFontOpacity) this.inputFontOpacity.value = String(this.settings.fontOpacity);
    if (this.inputBgColor) this.inputBgColor.value = this.settings.backgroundColor;
    if (this.inputBgOpacity) this.inputBgOpacity.value = String(this.settings.backgroundOpacity);
    if (this.inputWindowColor) this.inputWindowColor.value = this.settings.windowColor;
    if (this.inputWindowOpacity) this.inputWindowOpacity.value = String(this.settings.windowOpacity);
    if (this.inputEdgeStyle) this.inputEdgeStyle.value = this.settings.edgeStyle;

    if (this.subTabFontFamily) this.subTabFontFamily.value = this.settings.fontFamily;
    if (this.subTabFontSize) this.subTabFontSize.value = String(this.settings.fontSize);
    if (this.subTabFontColor) this.subTabFontColor.value = this.settings.fontColor;
    if (this.subTabEdgeStyle) this.subTabEdgeStyle.value = this.settings.edgeStyle;
    if (this.subTabBgColor) this.subTabBgColor.value = this.settings.backgroundColor;
    if (this.subTabBgOpacity) this.subTabBgOpacity.value = String(this.settings.backgroundOpacity);
  }

  resetToDefaults() {
    this.settings = Object.assign({}, DEFAULT_SUBTITLE_SETTINGS);
    this.resetPosition();
    this.saveSettings();
    this.syncInputsWithSettings();
    this.applySettings();
    if (window.controlsManager && window.controlsManager.showToast) {
      window.controlsManager.showToast('Pengaturan subtitle dikembalikan ke default.');
    }
  }

  hexToRgba(hex, opacityPercent) {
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

  getFontFamilyCss(familyKey) {
    switch (familyKey) {
      case 'monospace-sans':
        return '"Lucida Console", Monaco, "Courier New", monospace';
      case 'proportional-serif':
        return '"Times New Roman", Times, Georgia, serif';
      case 'monospace-serif':
        return '"Courier New", Courier, monospace';
      case 'casual':
        return '"Comic Sans MS", "Caveat", "Segoe Print", cursive';
      case 'cursive':
        return '"Brush Script MT", "Segoe Script", cursive';
      case 'small-caps':
        return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
      case 'proportional-sans':
      default:
        return '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif';
    }
  }

  getEdgeShadowCss(edgeKey) {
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

  applySettings() {
    const s = this.settings;
    const fontFamily = this.getFontFamilyCss(s.fontFamily);
    const fontVariant = s.fontFamily === 'small-caps' ? 'small-caps' : 'normal';
    const baseFontSize = 24;
    const fontSizePx = `${Math.round(baseFontSize * (s.fontSize / 100))}px`;
    const fontColor = this.hexToRgba(s.fontColor, s.fontOpacity);
    const bgColor = this.hexToRgba(s.backgroundColor, s.backgroundOpacity);
    const windowBg = this.hexToRgba(s.windowColor, s.windowOpacity);
    const textShadow = this.getEdgeShadowCss(s.edgeStyle);

    // Apply to target elements
    const applyToTarget = (target, isBox = false) => {
      if (!target) return;
      target.style.setProperty('--sub-font-family', fontFamily);
      target.style.setProperty('--sub-font-variant', fontVariant);
      target.style.setProperty('--sub-font-size', fontSizePx);
      target.style.setProperty('--sub-color', fontColor);
      target.style.setProperty('--sub-bg-color', bgColor);
      target.style.setProperty('--sub-window-bg', windowBg);
      target.style.setProperty('--sub-text-shadow', textShadow);

      // Direct styles for maximum fidelity
      target.style.fontFamily = fontFamily;
      target.style.fontVariant = fontVariant;
      target.style.color = fontColor;
      target.style.textShadow = textShadow;

      if (isBox) {
        target.style.backgroundColor = windowBg;
      }
    };

    if (this.subtitleDisplay) {
      applyToTarget(this.subtitleDisplay, true);
      this.subtitleDisplay.style.fontSize = fontSizePx;
      this.applySavedPosition();
    }

    if (this.previewBox) {
      applyToTarget(this.previewBox, true);
    }

    if (this.previewText) {
      applyToTarget(this.previewText, false);
      this.previewText.style.fontSize = fontSizePx;
      this.previewText.style.backgroundColor = bgColor;
    }

    if (this.subSettingsPreviewBox) {
      applyToTarget(this.subSettingsPreviewBox, true);
    }

    if (this.subSettingsPreviewText) {
      applyToTarget(this.subSettingsPreviewText, false);
      this.subSettingsPreviewText.style.fontSize = fontSizePx;
      this.subSettingsPreviewText.style.backgroundColor = bgColor;
    }
  }

  initDraggable() {
    if (!this.subtitleDisplay) return;
    const sub = this.subtitleDisplay;
    const videoWrapper = document.getElementById('videoWrapper') || sub.parentElement;
    if (!videoWrapper) return;

    let isDragging = false;
    let startX = 0;
    let startY = 0;
    let initialLeftPct = 50;
    let initialTopPct = null;

    // Load saved position
    this.applySavedPosition();

    sub.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (sub.classList.contains('hidden') || !sub.textContent.trim()) return;

      e.preventDefault();
      e.stopPropagation();

      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;

      const wrapperRect = videoWrapper.getBoundingClientRect();
      const subRect = sub.getBoundingClientRect();

      // Current center of subtitle as percentage of videoWrapper
      const currentCenterX = (subRect.left + subRect.width / 2) - wrapperRect.left;
      const currentCenterY = (subRect.top + subRect.height / 2) - wrapperRect.top;

      initialLeftPct = (currentCenterX / wrapperRect.width) * 100;
      initialTopPct = (currentCenterY / wrapperRect.height) * 100;

      sub.classList.add('is-dragging');
      document.body.style.userSelect = 'none';
    });

    window.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      e.preventDefault();

      const wrapperRect = videoWrapper.getBoundingClientRect();
      if (!wrapperRect.width || !wrapperRect.height) return;

      const deltaXPct = ((e.clientX - startX) / wrapperRect.width) * 100;
      const deltaYPct = ((e.clientY - startY) / wrapperRect.height) * 100;

      let newLeftPct = initialLeftPct + deltaXPct;
      let newTopPct = (initialTopPct !== null ? initialTopPct : 85) + deltaYPct;

      // Clamping within wrapper boundaries (8% to 92%)
      newLeftPct = Math.max(8, Math.min(92, newLeftPct));
      newTopPct = Math.max(8, Math.min(92, newTopPct));

      sub.style.left = `${newLeftPct.toFixed(2)}%`;
      sub.style.top = `${newTopPct.toFixed(2)}%`;
      sub.style.bottom = 'auto';
      sub.style.transform = 'translate(-50%, -50%)';
    });

    window.addEventListener('mouseup', (e) => {
      if (!isDragging) return;
      isDragging = false;
      sub.classList.remove('is-dragging');
      document.body.style.userSelect = '';

      const leftVal = parseFloat(sub.style.left);
      const topVal = parseFloat(sub.style.top);
      if (!isNaN(leftVal) && !isNaN(topVal)) {
        this.settings.position = { x: leftVal, y: topVal };
        this.saveSettings();
      }
    });

    // Double click to restore default bottom center
    sub.addEventListener('dblclick', (e) => {
      e.stopPropagation();
      this.resetPosition();
    });
  }

  applySavedPosition() {
    if (!this.subtitleDisplay) return;
    if (this.settings.position && typeof this.settings.position.x === 'number') {
      this.subtitleDisplay.style.left = `${this.settings.position.x}%`;
      this.subtitleDisplay.style.top = `${this.settings.position.y}%`;
      this.subtitleDisplay.style.bottom = 'auto';
      this.subtitleDisplay.style.transform = 'translate(-50%, -50%)';
    } else {
      this.subtitleDisplay.style.left = '50%';
      this.subtitleDisplay.style.top = '';
      this.subtitleDisplay.style.bottom = '80px';
      this.subtitleDisplay.style.transform = 'translateX(-50%)';
    }
  }

  resetPosition() {
    if (!this.subtitleDisplay) return;
    delete this.settings.position;
    this.saveSettings();
    this.subtitleDisplay.style.left = '50%';
    this.subtitleDisplay.style.top = '';
    this.subtitleDisplay.style.bottom = '80px';
    this.subtitleDisplay.style.transform = 'translateX(-50%)';
  }

  openModal() {
    if (!this.modal) this.setupDOM();
    if (this.modal) {
      this.syncInputsWithSettings();
      this.applySettings();
      this.modal.classList.remove('hidden');
    }
  }

  closeModal() {
    if (this.modal) {
      this.modal.classList.add('hidden');
    }
  }
}

// Global instantiation
window.subtitleSettingsManager = new SubtitleSettingsManager();
