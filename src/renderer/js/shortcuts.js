/**
 * Complete & Customizable YouTube Shortcuts Engine
 * Supports standard YouTube shortcuts mapping with dynamic remapping,
 * persistence to localStorage, and synchronized display across Modal and Settings.
 */

const DEFAULT_HOTKEYS = {
  playPause: { id: 'playPause', category: 'playback', label: 'Putar / Jeda', key: 'k', altKey: ' ' },
  seekBackward: { id: 'seekBackward', category: 'seeking', label: 'Mundur Seek (-10s)', key: 'j', altKey: 'ArrowLeft' },
  seekForward: { id: 'seekForward', category: 'seeking', label: 'Maju Seek (+10s)', key: 'l', altKey: 'ArrowRight' },
  skipIntro: { id: 'skipIntro', category: 'seeking', label: 'Lewati Intro', key: 's' },
  nextEpisode: { id: 'nextEpisode', category: 'seeking', label: 'Episode Berikutnya', key: 'n', shift: true },
  volumeUp: { id: 'volumeUp', category: 'audio', label: 'Volume Naik (+5%)', key: 'ArrowUp' },
  volumeDown: { id: 'volumeDown', category: 'audio', label: 'Volume Turun (-5%)', key: 'ArrowDown' },
  mute: { id: 'mute', category: 'audio', label: 'Bisu / Bunyikan (Mute)', key: 'm' },
  fullscreen: { id: 'fullscreen', category: 'display', label: 'Layar Penuh (Fullscreen)', key: 'f' },
  miniplayer: { id: 'miniplayer', category: 'display', label: 'Miniplayer (PiP)', key: 'i' },
  subtitle: { id: 'subtitle', category: 'display', label: 'Nyalakan / Matikan Subtitle', key: 'c' },
  speedUp: { id: 'speedUp', category: 'playback', label: 'Percepat Playback (+0.25x)', key: '>', shift: true },
  speedDown: { id: 'speedDown', category: 'playback', label: 'Perlambat Playback (-0.25x)', key: '<', shift: true },
  prevFrame: { id: 'prevFrame', category: 'playback', label: 'Frame Mundur (saat jeda)', key: ',' },
  nextFrame: { id: 'nextFrame', category: 'playback', label: 'Frame Maju (saat pause)', key: '.' }
};

const STATIC_SHORTCUTS = [
  { category: 'playback', label: 'Akselerasi 2x Instan', keys: 'Tahan Spasi / Tahan Klik' },
  { category: 'playback', label: 'Lompat ke Awal / Akhir', keys: 'Home / End' },
  { category: 'seeking', label: 'Lompat ke 0% - 90% Durasi', keys: '0 .. 9' },
  { category: 'display', label: 'Buka File Video', keys: 'Ctrl + O' },
  { category: 'display', label: 'Perbesar Tampilan (Zoom In)', keys: 'Ctrl + Plus / Scroll Up' },
  { category: 'display', label: 'Perkecil Tampilan (Zoom Out)', keys: 'Ctrl + Minus / Scroll Down' },
  { category: 'display', label: 'Reset Zoom Normal (100%)', keys: 'Ctrl + 0' },
  { category: 'display', label: 'Atur Kecerahan (Booster)', keys: '[ / ] atau Shift + Scroll' },
  { category: 'display', label: 'Kunci / Buka Kunci Player', keys: 'Ctrl + L / Shift + L' },
  { category: 'display', label: 'Bantuan Pintasan Keyboard', keys: '?' }
];

const CATEGORY_NAMES = {
  playback: 'Pemutaran & Akselerasi',
  seeking: 'Navigasi Waktu (Seeking)',
  audio: 'Volume & Suara',
  display: 'Tampilan & Sistem'
};

class ShortcutsEngine {
  constructor(player, controls) {
    this.player = player;
    this.controls = controls;
    this.storageKey = 'vidplayer_keymap';
    this.hotkeys = this.loadHotkeys();

    this.shortcutsModal = document.getElementById('shortcutsModal');
    this.btnCloseShortcuts = document.getElementById('btnCloseShortcuts');
    this.btnShortcutsHelp = document.getElementById('btnShortcutsHelp');

    this.keyRemapModal = document.getElementById('keyRemapModal');
    this.keyRemapTitle = document.getElementById('keyRemapTitle');
    this.keyRemapDesc = document.getElementById('keyRemapDesc');
    this.keyRemapKeyDisplay = document.getElementById('keyRemapKeyDisplay');
    this.btnCancelRemap = document.getElementById('btnCancelRemap');
    this.activeRemapAction = null;
    this.remapKeyHandler = null;

    this.initListeners();
    this.initModal();
    this.renderAllTables();
  }

  loadHotkeys() {
    try {
      const saved = localStorage.getItem(this.storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const merged = {};
        for (const [k, v] of Object.entries(DEFAULT_HOTKEYS)) {
          merged[k] = Object.assign({}, v, parsed[k] || {});
        }
        return merged;
      }
    } catch (e) {
      console.warn('Gagal memuat hotkeys dari localStorage:', e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_HOTKEYS));
  }

  saveHotkeys() {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(this.hotkeys));
    } catch (e) {
      console.warn('Gagal menyimpan hotkeys ke localStorage:', e);
    }
  }

  resetHotkeys() {
    this.hotkeys = JSON.parse(JSON.stringify(DEFAULT_HOTKEYS));
    this.saveHotkeys();
    this.renderAllTables();
    if (this.controls && this.controls.showToast) {
      this.controls.showToast('Pintasan keyboard dikembalikan ke standar.');
    }
  }

  matchesKey(e, actionId) {
    const conf = this.hotkeys[actionId];
    if (!conf) return false;

    const checkMatch = (targetKey, requireShift) => {
      if (!targetKey) return false;
      let matched = false;
      if (targetKey === ' ') {
        matched = e.key === ' ' || e.code === 'Space';
      } else if (targetKey.startsWith('Arrow')) {
        matched = e.key === targetKey;
      } else {
        matched = e.key.toLowerCase() === targetKey.toLowerCase();
      }

      if (requireShift) {
        return matched && e.shiftKey;
      }
      return matched;
    };

    if (checkMatch(conf.key, conf.shift)) return true;
    if (conf.altKey && checkMatch(conf.altKey, conf.altShift)) return true;
    return false;
  }

  formatKeyDisplay(action) {
    const formatSingle = (k, shift) => {
      let label = k;
      if (k === ' ') label = 'Spasi';
      else if (k === 'ArrowLeft') label = '←';
      else if (k === 'ArrowRight') label = '→';
      else if (k === 'ArrowUp') label = '↑';
      else if (k === 'ArrowDown') label = '↓';
      else label = k.toUpperCase();

      if (shift && k !== '>') {
        return `<kbd>Shift</kbd> + <kbd>${label}</kbd>`;
      }
      return `<kbd>${label}</kbd>`;
    };

    let str = formatSingle(action.key, action.shift);
    if (action.altKey) {
      str += ` atau ${formatSingle(action.altKey, action.altShift)}`;
    }
    return str;
  }

  renderAllTables() {
    // 1. Settings page container
    const settingsContainer = document.getElementById('settingsHotkeysContainer');
    if (settingsContainer) {
      this.renderHotkeysTable(settingsContainer);
    }

    // 2. Shortcuts modal grid
    const modalGrid = document.querySelector('#shortcutsModal .shortcuts-grid');
    if (modalGrid) {
      this.renderShortcutsModalContent(modalGrid);
    }
  }

  renderHotkeysTable(container) {
    let html = `
      <table class="hotkeys-table">
        <thead>
          <tr>
            <th style="width: 35%;">Aksi Pemutar</th>
            <th style="width: 45%;">Tombol Pintasan</th>
            <th style="width: 20%; text-align: right;">Kustomisasi</th>
          </tr>
        </thead>
        <tbody>
    `;

    for (const [id, action] of Object.entries(this.hotkeys)) {
      html += `
        <tr class="hotkeys-row">
          <td><strong>${action.label}</strong></td>
          <td>${this.formatKeyDisplay(action)}</td>
          <td>
            <button class="btn-remap-hotkey" data-action="${id}">Ubah</button>
          </td>
        </tr>
      `;
    }

    html += `
        </tbody>
      </table>

      <div style="margin-top: 20px;">
        <h4 style="font-size: 13px; color: #e50914; margin-bottom: 8px; text-transform: uppercase;">Pintasan Sistem &amp; Navigasi Tambahan</h4>
        <div class="shortcuts-mini-grid">
    `;

    for (const item of STATIC_SHORTCUTS) {
      html += `
        <div class="shortcut-pill">
          <kbd>${item.keys}</kbd>
          <span>${item.label}</span>
        </div>
      `;
    }

    html += `
        </div>
      </div>
    `;

    container.innerHTML = html;

    container.querySelectorAll('.btn-remap-hotkey').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const actionId = e.currentTarget.dataset.action;
        this.openRemapModal(actionId);
      });
    });
  }

  renderShortcutsModalContent(container) {
    const categories = ['playback', 'seeking', 'audio', 'display'];
    let html = '';

    for (const cat of categories) {
      html += `
        <div class="shortcut-col">
          <h4 class="shortcut-cat-title">${CATEGORY_NAMES[cat] || cat}</h4>
      `;

      // Filter customizable hotkeys in this category
      for (const [id, action] of Object.entries(this.hotkeys)) {
        if (action.category === cat) {
          html += `
            <div class="shortcut-row" style="display:flex; justify-content:space-between; align-items:center; flex-direction:row;">
              <div>
                <span class="shortcut-desc">${action.label}</span>
                <div class="shortcut-keys" style="margin-top:2px;">${this.formatKeyDisplay(action)}</div>
              </div>
              <button class="btn-remap-hotkey" data-action="${id}" style="padding: 2px 8px; font-size: 11px;">Ubah</button>
            </div>
          `;
        }
      }

      // Filter static shortcuts in this category
      for (const item of STATIC_SHORTCUTS) {
        if (item.category === cat) {
          html += `
            <div class="shortcut-row">
              <span class="shortcut-desc">${item.label}</span>
              <span class="shortcut-keys"><kbd>${item.keys}</kbd></span>
            </div>
          `;
        }
      }

      html += `</div>`;
    }

    container.innerHTML = html;

    container.querySelectorAll('.btn-remap-hotkey').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const actionId = e.currentTarget.dataset.action;
        this.openRemapModal(actionId);
      });
    });
  }

  openRemapModal(actionId) {
    const action = this.hotkeys[actionId];
    if (!action || !this.keyRemapModal) return;

    this.activeRemapAction = actionId;
    if (this.keyRemapTitle) this.keyRemapTitle.textContent = `Ubah Pintasan: ${action.label}`;
    if (this.keyRemapDesc) this.keyRemapDesc.textContent = `Tekan tombol baru di keyboard untuk [${action.label}].`;
    if (this.keyRemapKeyDisplay) this.keyRemapKeyDisplay.textContent = 'Menunggu tombol...';

    this.keyRemapModal.classList.remove('hidden');

    if (this.remapKeyHandler) {
      window.removeEventListener('keydown', this.remapKeyHandler, true);
    }

    this.remapKeyHandler = (e) => {
      e.preventDefault();
      e.stopPropagation();

      if (e.key === 'Escape') {
        this.closeRemapModal();
        return;
      }

      // Ignore bare modifier keys
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        return;
      }

      let capturedKey = e.key;
      let hasShift = e.shiftKey;

      if (e.code === 'Space') capturedKey = ' ';

      // Update hotkey
      this.hotkeys[actionId].key = capturedKey;
      this.hotkeys[actionId].shift = hasShift;
      this.saveHotkeys();
      this.renderAllTables();
      this.closeRemapModal();

      if (this.controls && this.controls.showToast) {
        this.controls.showToast(`Pintasan [${action.label}] berhasil diubah!`);
      }
    };

    window.addEventListener('keydown', this.remapKeyHandler, true);
  }

  closeRemapModal() {
    if (this.keyRemapModal) this.keyRemapModal.classList.add('hidden');
    if (this.remapKeyHandler) {
      window.removeEventListener('keydown', this.remapKeyHandler, true);
      this.remapKeyHandler = null;
    }
    this.activeRemapAction = null;
  }

  initModal() {
    if (this.btnShortcutsHelp) {
      this.btnShortcutsHelp.addEventListener('click', () => {
        this.toggleShortcutsModal();
      });
    }

    if (this.btnCloseShortcuts) {
      this.btnCloseShortcuts.addEventListener('click', () => {
        this.closeShortcutsModal();
      });
    }

    if (this.shortcutsModal) {
      this.shortcutsModal.addEventListener('click', (e) => {
        if (e.target === this.shortcutsModal) {
          this.closeShortcutsModal();
        }
      });
    }

    if (this.btnCancelRemap) {
      this.btnCancelRemap.addEventListener('click', () => this.closeRemapModal());
    }

    const btnResetHotkeys = document.getElementById('btnResetAllHotkeys');
    if (btnResetHotkeys) {
      btnResetHotkeys.addEventListener('click', () => {
        if (confirm('Kembalikan seluruh pintasan keyboard ke standar YouTube?')) {
          this.resetHotkeys();
        }
      });
    }
  }

  toggleShortcutsModal() {
    this.renderAllTables();
    this.shortcutsModal.classList.toggle('hidden');
  }

  closeShortcutsModal() {
    this.shortcutsModal.classList.add('hidden');
  }

  initListeners() {
    window.addEventListener('keydown', (e) => {
      // Never capture or prevent default on Alt keys (e.g. Alt+Tab, Alt+F4)
      if (e.altKey) return;

      // When player is locked, suppress all shortcuts except unlock keys (L / Escape)
      if (this.controls && this.controls.isLocked) {
        if (e.key === 'l' || e.key === 'L' || e.key === 'Escape') {
          e.preventDefault();
          this.controls.setLock(false);
        }
        return;
      }

      // Toggle lock with Ctrl+L or Shift+L
      if ((e.ctrlKey && (e.key === 'l' || e.key === 'L')) || (e.shiftKey && (e.key === 'L' || e.key === 'l'))) {
        e.preventDefault();
        this.controls.toggleLock();
        return;
      }

      // Ignore if user is currently typing inside an input element
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        if (e.key === 'Escape') {
          e.target.blur();
        }
        return;
      }

      // Escape key closes modals, settings menu, stats panel, or exits fullscreen
      if (e.key === 'Escape') {
        if (this.keyRemapModal && !this.keyRemapModal.classList.contains('hidden')) {
          this.closeRemapModal();
          e.preventDefault();
          return;
        }
        if (!this.shortcutsModal.classList.contains('hidden')) {
          this.closeShortcutsModal();
          e.preventDefault();
          return;
        }
        if (this.controls && !this.controls.settingsMenu.classList.contains('hidden')) {
          this.controls.closeSettings();
          e.preventDefault();
          return;
        }
        if (this.controls && !this.controls.statsPanel.classList.contains('hidden')) {
          this.controls.statsPanel.classList.add('hidden');
          e.preventDefault();
          return;
        }
        if (window.electronAPI && typeof window.electronAPI.isFullScreen === 'function') {
          window.electronAPI.isFullScreen().then(isFull => {
            if (isFull && this.controls && typeof this.controls.toggleFullscreen === 'function') {
              this.controls.toggleFullscreen();
            }
          }).catch(() => {});
        }
      }

      // Ctrl + O: Open file dialog
      if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('app:promptopenfile'));
        return;
      }

      // Zoom In: Ctrl + Plus, Ctrl + =, Ctrl + NumpadAdd
      if ((e.ctrlKey || e.metaKey) && (e.key === '+' || e.key === '=' || e.code === 'Equal' || e.code === 'NumpadAdd')) {
        e.preventDefault();
        if (window.electronAPI && window.electronAPI.zoomIn) {
          const factor = window.electronAPI.zoomIn();
          if (this.controls && this.controls.showToast) {
            this.controls.showToast(`Zoom: ${Math.round(factor * 100)}%`);
          }
        }
        return;
      }

      // Zoom Out: Ctrl + Minus, Ctrl + _, Ctrl + NumpadSubtract
      if ((e.ctrlKey || e.metaKey) && (e.key === '-' || e.key === '_' || e.code === 'Minus' || e.code === 'NumpadSubtract')) {
        e.preventDefault();
        if (window.electronAPI && window.electronAPI.zoomOut) {
          const factor = window.electronAPI.zoomOut();
          if (this.controls && this.controls.showToast) {
            this.controls.showToast(`Zoom: ${Math.round(factor * 100)}%`);
          }
        }
        return;
      }

      // Reset Zoom: Ctrl + 0, Ctrl + Numpad0
      if ((e.ctrlKey || e.metaKey) && (e.key === '0' || e.code === 'Digit0' || e.code === 'Numpad0')) {
        e.preventDefault();
        if (window.electronAPI && window.electronAPI.resetZoom) {
          window.electronAPI.resetZoom();
          if (this.controls && this.controls.showToast) {
            this.controls.showToast('Zoom: 100% (Normal)');
          }
        }
        return;
      }

      // Help Modal: '?' or Shift + '/'
      if (e.key === '?' || (e.shiftKey && e.key === '/')) {
        e.preventDefault();
        this.toggleShortcutsModal();
        return;
      }

      // The following shortcuts require a video file loaded
      if (!this.player || !this.player.hasMedia()) return;

      // Play / Pause (Customizable)
      // Spacebar is handled exclusively by gesturesEngine to support Hold for 2x Boost vs Quick Tap
      if (this.matchesKey(e, 'playPause')) {
        if (e.code === 'Space' || e.key === ' ') {
          return;
        }
        if (e.repeat) return;
        e.preventDefault();
        const isPlaying = this.player.togglePlayPause();
        if (window.gesturesEngine) window.gesturesEngine.showCenterFeedback(isPlaying ? 'play' : 'pause');
        return;
      }

      // Seek Backward (Customizable)
      if (this.matchesKey(e, 'seekBackward')) {
        e.preventDefault();
        const sec = (this.controls && this.controls.seekInterval) || 10;
        this.player.seekRelative(-sec);
        if (window.gesturesEngine) window.gesturesEngine.showSeekRipple('left', sec);
        else if (this.controls && this.controls.showToast) this.controls.showToast(`-${sec} detik`);
        return;
      }

      // Seek Forward (Customizable)
      if (this.matchesKey(e, 'seekForward')) {
        e.preventDefault();
        const sec = (this.controls && this.controls.seekInterval) || 10;
        this.player.seekRelative(sec);
        if (window.gesturesEngine) window.gesturesEngine.showSeekRipple('right', sec);
        else if (this.controls && this.controls.showToast) this.controls.showToast(`+${sec} detik`);
        return;
      }

      // Next Episode (Customizable)
      if (this.matchesKey(e, 'nextEpisode')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('player:playnextepisode'));
        return;
      }

      // Skip Intro (Customizable)
      if (this.matchesKey(e, 'skipIntro')) {
        if (this.controls && typeof this.controls.triggerSkipIntro === 'function') {
          e.preventDefault();
          this.controls.triggerSkipIntro(true);
          return;
        }
      }

      // Volume Up (Customizable)
      if (this.matchesKey(e, 'volumeUp')) {
        e.preventDefault();
        const newVol = this.player.adjustVolume(0.05);
        if (this.controls) this.controls.showVolumeHud(newVol);
        return;
      }

      // Volume Down (Customizable)
      if (this.matchesKey(e, 'volumeDown')) {
        e.preventDefault();
        const newVol = this.player.adjustVolume(-0.05);
        if (this.controls) this.controls.showVolumeHud(newVol);
        return;
      }

      // Mute (Customizable)
      if (this.matchesKey(e, 'mute')) {
        e.preventDefault();
        const isMuted = this.player.toggleMute();
        if (this.controls) this.controls.showVolumeHud(isMuted ? 0 : this.player.getVolume());
        return;
      }

      // Brightness Booster Hotkeys ('[' decreases, ']' increases, '\' resets)
      if (!e.ctrlKey && !e.metaKey && (e.key === '[' || e.code === 'BracketLeft')) {
        e.preventDefault();
        const newBright = this.player.adjustBrightness(-0.05);
        if (this.controls && typeof this.controls.showBrightnessHud === 'function') {
          this.controls.showBrightnessHud(newBright);
        }
        return;
      }
      if (!e.ctrlKey && !e.metaKey && (e.key === ']' || e.code === 'BracketRight')) {
        e.preventDefault();
        const newBright = this.player.adjustBrightness(0.05);
        if (this.controls && typeof this.controls.showBrightnessHud === 'function') {
          this.controls.showBrightnessHud(newBright);
        }
        return;
      }
      if (!e.ctrlKey && !e.metaKey && (e.key === '\\' || e.code === 'Backslash')) {
        e.preventDefault();
        const newBright = this.player.setBrightness(1.0);
        if (this.controls && typeof this.controls.showBrightnessHud === 'function') {
          this.controls.showBrightnessHud(newBright);
        }
        return;
      }

      // Fullscreen (Customizable)
      if (this.matchesKey(e, 'fullscreen')) {
        e.preventDefault();
        if (this.controls) this.controls.toggleFullscreen();
        return;
      }

      // Miniplayer PiP (Customizable)
      if (this.matchesKey(e, 'miniplayer')) {
        e.preventDefault();
        if (this.controls && this.controls.btnMiniplayer) this.controls.btnMiniplayer.click();
        return;
      }

      // Subtitles (Customizable)
      if (this.matchesKey(e, 'subtitle')) {
        e.preventDefault();
        if (this.controls) this.controls.toggleSubtitlesCC();
        return;
      }

      // Speed Up (Customizable)
      if (this.matchesKey(e, 'speedUp')) {
        e.preventDefault();
        const newRate = this.player.adjustPlaybackRate(0.25);
        if (this.controls && this.controls.showToast) this.controls.showToast(`Kecepatan: ${newRate}x`);
        return;
      }

      // Speed Down (Customizable)
      if (this.matchesKey(e, 'speedDown')) {
        e.preventDefault();
        const newRate = this.player.adjustPlaybackRate(-0.25);
        if (this.controls && this.controls.showToast) this.controls.showToast(`Kecepatan: ${newRate}x`);
        return;
      }

      // Step Frame Previous (Customizable)
      if (this.matchesKey(e, 'prevFrame') && this.player.video && this.player.video.paused) {
        e.preventDefault();
        this.player.stepFrame(-1);
        return;
      }

      // Step Frame Next (Customizable)
      if (this.matchesKey(e, 'nextFrame') && this.player.video && this.player.video.paused) {
        e.preventDefault();
        this.player.stepFrame(1);
        return;
      }

      // Number keys 0 - 9: Jump to 0% - 90%
      if (e.key >= '0' && e.key <= '9' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
        e.preventDefault();
        const fraction = parseInt(e.key, 10) / 10;
        this.player.seekPercent(fraction);
        if (this.controls && this.controls.showToast) this.controls.showToast(`Lompat: ${parseInt(e.key, 10) * 10}%`);
        return;
      }

      // Home: Jump to start (0s)
      if (e.key === 'Home') {
        e.preventDefault();
        this.player.seek(0);
        return;
      }

      // End: Jump to end
      if (e.key === 'End') {
        e.preventDefault();
        this.player.seek(this.player.getDuration());
        return;
      }
    });

    // Ctrl + Mouse Wheel: Smooth Zoom In / Out
    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        if (window.electronAPI) {
          if (e.deltaY < 0 && window.electronAPI.zoomIn) {
            const factor = window.electronAPI.zoomIn();
            if (this.controls && this.controls.showToast) {
              this.controls.showToast(`Zoom: ${Math.round(factor * 100)}%`);
            }
          } else if (e.deltaY > 0 && window.electronAPI.zoomOut) {
            const factor = window.electronAPI.zoomOut();
            if (this.controls && this.controls.showToast) {
              this.controls.showToast(`Zoom: ${Math.round(factor * 100)}%`);
            }
          }
        }
      }
    }, { passive: false });
  }
}

window.shortcutsEngine = new ShortcutsEngine(window.playerCore, window.controlsManager);


