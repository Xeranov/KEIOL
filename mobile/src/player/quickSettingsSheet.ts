/**
 * KEIOL Mobile - Quick Settings Bottom Sheet
 * YouTube style bottom sheet modal for playback speed, quality, subtitles, audio tracks, and AniSkip
 */

import { subtitleSettingsManager } from './subtitleSettings';

export interface QualityLevel {
  index: number;
  height: number;
  bitrate?: number;
  label?: string;
}

export interface AudioTrackItem {
  index: number;
  name: string;
  lang?: string;
}

export interface SubtitleTrackItem {
  id: string;
  label: string;
}

export interface ServerChoiceItem {
  id?: string;
  name: string;
  label?: string;
  quality?: string;
}

export interface QuickSettingsCallbacks {
  getPlaybackRate: () => number;
  setPlaybackRate: (rate: number) => void;
  getQualityLevels: () => QualityLevel[];
  getCurrentQuality: () => number; // -1 for auto
  setQuality: (levelIndex: number) => void;
  getAudioTracks: () => AudioTrackItem[];
  getCurrentAudioTrack: () => number;
  setAudioTrack: (trackIndex: number) => void;
  getSubtitleTracks: () => SubtitleTrackItem[];
  getCurrentSubtitleTrack: () => string; // 'off' | 'external' | trackId
  setSubtitleTrack: (id: string) => void;
  onImportSubtitle: (file: File) => Promise<void>;
  getSubtitleOffset: () => number;
  setSubtitleOffset: (offset: number) => void;
  isAutoAniSkip: () => boolean;
  setAutoAniSkip: (enabled: boolean) => void;
  getVolumeBoost: () => number; // 100 - 200
  setVolumeBoost: (percent: number) => void;
  getBrightness: () => number; // 0.5 - 2.0
  setBrightness: (val: number) => void;
  getServers?: () => ServerChoiceItem[];
  getActiveServerName?: () => string;
  onSelectServer?: (server: ServerChoiceItem) => void;
  onSetDefaultServer?: (server: ServerChoiceItem) => void;
}

type SheetView = 'root' | 'speed' | 'quality' | 'subtitle' | 'audio' | 'sub-style' | 'boost' | 'brightness' | 'server';

const SPEED_OPTIONS = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 3.0, 4.0];

export class QuickSettingsSheet {
  private backdropEl: HTMLElement | null;
  private sheetEl: HTMLElement | null;
  private menuListEl: HTMLElement | null;
  private titleEl: HTMLElement | null;
  private callbacks: QuickSettingsCallbacks;

  private currentView: SheetView = 'root';
  private fileInputEl: HTMLInputElement | null = null;

  // Touch drag-to-dismiss tracking
  private dragStartY = 0;
  private currentDragY = 0;
  private isDragging = false;

  constructor(callbacks: QuickSettingsCallbacks) {
    this.callbacks = callbacks;
    this.backdropEl = document.getElementById('player-settings-sheet-backdrop');
    this.sheetEl = document.getElementById('player-settings-sheet');
    this.menuListEl = document.getElementById('settings-menu-list');

    this.initElements();
    this.initEvents();
  }

  private initElements(): void {
    if (!this.sheetEl) return;

    this.titleEl = this.sheetEl.querySelector('.settings-title');

    // Buat hidden file input untuk import file subtitle SRT / VTT
    this.fileInputEl = document.createElement('input');
    this.fileInputEl.type = 'file';
    this.fileInputEl.accept = '.srt,.vtt,text/vtt,application/x-subrip';
    this.fileInputEl.style.display = 'none';
    this.fileInputEl.addEventListener('change', async (e) => {
      const target = e.target as HTMLInputElement;
      if (target.files && target.files.length > 0) {
        const file = target.files[0];
        try {
          await this.callbacks.onImportSubtitle(file);
          this.render();
        } catch (err) {
          console.error('Gagal mengimpor file subtitle:', err);
        }
      }
      target.value = '';
    });
    document.body.appendChild(this.fileInputEl);
  }

  private initEvents(): void {
    if (this.backdropEl) {
      this.backdropEl.addEventListener('click', () => this.close());
    }

    if (this.sheetEl) {
      const dragHandle = this.sheetEl.querySelector('.sheet-drag-handle');
      if (dragHandle) {
        dragHandle.addEventListener('touchstart', (e: Event) => this.onDragStart(e as TouchEvent), { passive: true });
        dragHandle.addEventListener('touchmove', (e: Event) => this.onDragMove(e as TouchEvent), { passive: false });
        dragHandle.addEventListener('touchend', () => this.onDragEnd());
        dragHandle.addEventListener('touchcancel', () => this.onDragEnd());
      }
    }
  }

  private onDragStart(e: TouchEvent): void {
    if (e.touches.length !== 1) return;
    this.dragStartY = e.touches[0].clientY;
    this.currentDragY = this.dragStartY;
    this.isDragging = true;
    if (this.sheetEl) {
      this.sheetEl.style.transition = 'none';
    }
  }

  private onDragMove(e: TouchEvent): void {
    if (!this.isDragging || !this.sheetEl || e.touches.length !== 1) return;
    this.currentDragY = e.touches[0].clientY;
    const deltaY = this.currentDragY - this.dragStartY;
    if (deltaY > 0) {
      e.preventDefault();
      this.sheetEl.style.transform = `translateY(${deltaY}px)`;
    }
  }

  private onDragEnd(): void {
    if (!this.isDragging || !this.sheetEl) return;
    this.isDragging = false;
    this.sheetEl.style.transition = 'transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1)';

    const deltaY = this.currentDragY - this.dragStartY;
    if (deltaY > 90) {
      this.close();
    } else {
      this.sheetEl.style.transform = 'translateY(0)';
    }
  }

  public open(initialView: SheetView = 'root'): void {
    this.currentView = initialView;
    this.render();

    if (this.backdropEl) {
      this.backdropEl.classList.remove('hidden');
    }
    if (this.sheetEl) {
      this.sheetEl.classList.remove('hidden');
      this.sheetEl.style.transform = 'translateY(0)';
    }
  }

  public close(): void {
    if (this.sheetEl) {
      this.sheetEl.style.transform = 'translateY(105%)';
      setTimeout(() => {
        if (this.sheetEl) this.sheetEl.classList.add('hidden');
      }, 250);
    }
    if (this.backdropEl) {
      this.backdropEl.classList.add('hidden');
    }
  }

  public isOpen(): boolean {
    return this.sheetEl ? !this.sheetEl.classList.contains('hidden') : false;
  }

  private render(): void {
    if (!this.menuListEl) return;

    this.menuListEl.innerHTML = '';

    switch (this.currentView) {
      case 'root':
        this.renderRootMenu();
        break;
      case 'speed':
        this.renderSpeedMenu();
        break;
      case 'quality':
        this.renderQualityMenu();
        break;
      case 'subtitle':
        this.renderSubtitleMenu();
        break;
      case 'audio':
        this.renderAudioMenu();
        break;
      case 'sub-style':
        this.renderSubtitleStyleMenu();
        break;
      case 'boost':
        this.renderVolumeBoostMenu();
        break;
      case 'brightness':
        this.renderBrightnessMenu();
        break;
      case 'server':
        this.renderServerMenu();
        break;
    }
  }

  /**
   * Render Root Menu Pengaturan Pemutaran
   */
  private renderRootMenu(): void {
    if (this.titleEl) {
      this.titleEl.textContent = 'Pengaturan Pemutaran';
    }

    const currentRate = this.callbacks.getPlaybackRate();
    const rateLabel = currentRate === 1.0 ? '1.0x (Normal)' : `${currentRate}x`;

    const currentQualityIndex = this.callbacks.getCurrentQuality();
    const qualityLevels = this.callbacks.getQualityLevels();
    let qualityLabel = 'Auto';
    if (currentQualityIndex >= 0 && qualityLevels[currentQualityIndex]) {
      const q = qualityLevels[currentQualityIndex];
      qualityLabel = `${q.height}p`;
    } else if (qualityLevels.length > 0) {
      qualityLabel = `Auto (${qualityLevels[0].height}p)`;
    }

    const subTracks = this.callbacks.getSubtitleTracks();
    const curSubId = this.callbacks.getCurrentSubtitleTrack();
    let subLabel = 'Nonaktif';
    if (curSubId === 'external') {
      subLabel = 'File Eksternal';
    } else if (curSubId !== 'off') {
      const found = subTracks.find((t) => t.id === curSubId);
      subLabel = found ? found.label : 'Aktif';
    }

    const audioTracks = this.callbacks.getAudioTracks();
    const curAudioIndex = this.callbacks.getCurrentAudioTrack();
    let audioLabel = 'Default';
    if (audioTracks[curAudioIndex]) {
      audioLabel = audioTracks[curAudioIndex].name || audioTracks[curAudioIndex].lang || 'Trek 1';
    }

    // 1. Item Kecepatan
    this.addMenuItem({
      icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`,
      title: 'Kecepatan Pemutaran',
      value: rateLabel,
      onClick: () => {
        this.currentView = 'speed';
        this.render();
      },
    });

    // 2. Item Kualitas / Resolusi
    this.addMenuItem({
      icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>`,
      title: 'Kualitas Video',
      value: qualityLabel,
      onClick: () => {
        this.currentView = 'quality';
        this.render();
      },
    });

    // 3. Item Subtitle
    this.addMenuItem({
      icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="4" width="20" height="16" rx="2"></rect><line x1="6" y1="15" x2="10" y2="15"></line><line x1="14" y1="15" x2="18" y2="15"></line><line x1="6" y1="11" x2="18" y2="11"></line></svg>`,
      title: 'Teks Terjemahan (Subtitle)',
      value: subLabel,
      onClick: () => {
        this.currentView = 'subtitle';
        this.render();
      },
    });

    // 4. Item Trek Audio (Jika ada)
    if (audioTracks.length > 1) {
      this.addMenuItem({
        icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 18V5l12-2v13"></path><circle cx="6" cy="18" r="3"></circle><circle cx="18" cy="16" r="3"></circle></svg>`,
        title: 'Trek Audio',
        value: audioLabel,
        onClick: () => {
          this.currentView = 'audio';
          this.render();
        },
      });
    }

    // 4b. Pilih Server Streaming (Jika multi-server tersedia)
    const servers = this.callbacks.getServers ? this.callbacks.getServers() : [];
    if (servers.length > 0) {
      const activeSrv = this.callbacks.getActiveServerName ? this.callbacks.getActiveServerName() : servers[0].name;
      this.addMenuItem({
        icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="8" rx="2"></rect><rect x="2" y="14" width="20" height="8" rx="2"></rect><line x1="6" y1="6" x2="6.01" y2="6"></line><line x1="6" y1="18" x2="6.01" y2="18"></line></svg>`,
        title: 'Server Pemutar',
        value: activeSrv || 'Default',
        onClick: () => {
          this.currentView = 'server';
          this.render();
        },
      });
    }

    // 4c. Volume Booster (hingga 200%)
    const volBoost = this.callbacks.getVolumeBoost();
    this.addMenuItem({
      icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon><path d="M15.54 8.46a5 5 0 0 1 0 7.07"></path><path d="M19.07 4.93a10 10 0 0 1 0 14.14"></path></svg>`,
      title: 'Penguat Suara (Booster)',
      value: `${volBoost}%`,
      onClick: () => {
        this.currentView = 'boost';
        this.render();
      },
    });

    // 4d. Brightness Booster (0.5x - 2.0x)
    const bright = this.callbacks.getBrightness();
    this.addMenuItem({
      icon: `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line></svg>`,
      title: 'Kecerahan Video',
      value: `${bright.toFixed(2).replace(/\.00$/, '.0')}x`,
      onClick: () => {
        this.currentView = 'brightness';
        this.render();
      },
    });

    // 5. Toggle AniSkip Auto Skip
    const isAutoSkip = this.callbacks.isAutoAniSkip();
    const toggleRow = document.createElement('div');
    toggleRow.className = 'settings-item';
    toggleRow.innerHTML = `
      <div class="settings-item-left">
        <div class="settings-item-icon">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
            <polygon points="5 4 15 12 5 20 5 4"></polygon>
            <line x1="19" y1="5" x2="19" y2="19"></line>
          </svg>
        </div>
        <span>Lewati Otomatis AniSkip</span>
      </div>
      <label class="settings-toggle-switch">
        <input type="checkbox" id="chk-auto-aniskip" ${isAutoSkip ? 'checked' : ''} />
        <span class="slider-round"></span>
      </label>
    `;

    const checkbox = toggleRow.querySelector('#chk-auto-aniskip') as HTMLInputElement;
    if (checkbox) {
      checkbox.addEventListener('change', () => {
        this.callbacks.setAutoAniSkip(checkbox.checked);
      });
    }

    this.menuListEl.appendChild(toggleRow);
  }

  /**
   * Render Submenu Pilihan Kecepatan
   */
  private renderSpeedMenu(): void {
    this.renderHeaderWithBack('Kecepatan Pemutaran');

    const current = this.callbacks.getPlaybackRate();

    for (const rate of SPEED_OPTIONS) {
      const isSelected = Math.abs(current - rate) < 0.05;
      const label = rate === 1.0 ? '1.0x (Normal)' : `${rate}x`;

      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = `
        <span>${label}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setPlaybackRate(rate);
        this.currentView = 'root';
        this.render();
      });
      this.menuListEl?.appendChild(btn);
    }
  }

  /**
   * Render Submenu Kualitas Video (HLS Levels)
   */
  private renderQualityMenu(): void {
    this.renderHeaderWithBack('Kualitas Video');

    const currentLevel = this.callbacks.getCurrentQuality();
    const levels = this.callbacks.getQualityLevels();

    // Opsi Auto
    const isAuto = currentLevel === -1;
    const autoBtn = document.createElement('button');
    autoBtn.className = `settings-option-item ${isAuto ? 'selected' : ''}`;
    const autoEffective = levels.length > 0 ? ` (${levels[0].height}p)` : '';
    autoBtn.innerHTML = `
      <span>Otomatis (Disarankan)${autoEffective}</span>
      ${isAuto ? this.getCheckmarkSvg() : ''}
    `;
    autoBtn.addEventListener('click', () => {
      this.callbacks.setQuality(-1);
      this.currentView = 'root';
      this.render();
    });
    this.menuListEl?.appendChild(autoBtn);

    // Opsi Resolusi Khusus
    levels.forEach((lvl, idx) => {
      const isSelected = currentLevel === lvl.index || currentLevel === idx;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      const desc = lvl.label || `${lvl.height}p`;
      btn.innerHTML = `
        <span>${desc}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setQuality(lvl.index);
        this.currentView = 'root';
        this.render();
      });
      this.menuListEl?.appendChild(btn);
    });
  }

  /**
   * Render Submenu Subtitle & Delay Offset
   */
  private renderSubtitleMenu(): void {
    this.renderHeaderWithBack('Teks Terjemahan (Subtitle)');

    const current = this.callbacks.getCurrentSubtitleTrack();
    const tracks = this.callbacks.getSubtitleTracks();

    // 1. Opsi Nonaktif
    const isOff = current === 'off';
    const offBtn = document.createElement('button');
    offBtn.className = `settings-option-item ${isOff ? 'selected' : ''}`;
    offBtn.innerHTML = `
      <span>Nonaktif</span>
      ${isOff ? this.getCheckmarkSvg() : ''}
    `;
    offBtn.addEventListener('click', () => {
      this.callbacks.setSubtitleTrack('off');
      this.renderSubtitleMenu();
    });
    this.menuListEl?.appendChild(offBtn);

    // 2. Subtitle Bawaan
    tracks.forEach((track) => {
      const isSelected = current === track.id;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = `
        <span>${track.label}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setSubtitleTrack(track.id);
        this.renderSubtitleMenu();
      });
      this.menuListEl?.appendChild(btn);
    });

    // 3. Tombol Kustomisasi Tampilan Subtitle (Desktop Parity)
    const styleBtn = document.createElement('button');
    styleBtn.className = 'settings-option-item';
    styleBtn.style.color = '#38bdf8';
    styleBtn.style.fontWeight = '600';
    styleBtn.innerHTML = `
      <div style="display: flex; align-items: center; gap: 10px;">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="10"></circle>
          <path d="m4.93 4.93 4.24 4.24"></path>
          <path d="m14.83 9.17 4.24-4.24"></path>
          <path d="m14.83 14.83 4.24 4.24"></path>
          <path d="m9.17 14.83-4.24 4.24"></path>
          <circle cx="12" cy="12" r="4"></circle>
        </svg>
        <span>🎨 Kustomisasi Tampilan Subtitle</span>
      </div>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
        <polyline points="9 18 15 12 9 6"></polyline>
      </svg>
    `;
    styleBtn.addEventListener('click', () => {
      this.currentView = 'sub-style';
      this.render();
    });
    this.menuListEl?.appendChild(styleBtn);

    // 4. Tombol Impor File Subtitle
    const importBtn = document.createElement('button');
    importBtn.className = 'settings-option-item';
    importBtn.style.color = '#e50914';
    importBtn.style.fontWeight = '600';
    importBtn.innerHTML = `
      <span>+ Impor File Subtitle (SRT, VTT)</span>
    `;
    importBtn.addEventListener('click', () => {
      this.fileInputEl?.click();
    });
    this.menuListEl?.appendChild(importBtn);

    // 5. Pengaturan Offset / Delay Subtitle (-5s s.d +5s)
    const offset = this.callbacks.getSubtitleOffset();
    const offsetRow = document.createElement('div');
    offsetRow.className = 'subtitle-stepper-row';
    const offsetText = offset > 0 ? `+${offset.toFixed(1)}s` : `${offset.toFixed(1)}s`;
    offsetRow.innerHTML = `
      <span style="font-size: 14px; color: #e0e0e0; font-weight: 500;">Sinkronisasi Delay:</span>
      <div class="stepper-controls">
        <button id="btn-sub-minus" class="stepper-btn" aria-label="Kurangi 0.5 detik">-0.5s</button>
        <span id="sub-offset-val" class="stepper-value">${offsetText}</span>
        <button id="btn-sub-plus" class="stepper-btn" aria-label="Tambah 0.5 detik">+0.5s</button>
        <button id="btn-sub-reset" class="stepper-btn" aria-label="Reset sinkronisasi">Reset</button>
      </div>
    `;

    const btnMinus = offsetRow.querySelector('#btn-sub-minus') as HTMLButtonElement;
    const btnPlus = offsetRow.querySelector('#btn-sub-plus') as HTMLButtonElement;
    const btnReset = offsetRow.querySelector('#btn-sub-reset') as HTMLButtonElement;
    const offsetVal = offsetRow.querySelector('#sub-offset-val') as HTMLSpanElement;

    btnMinus.addEventListener('click', () => {
      const cur = this.callbacks.getSubtitleOffset();
      const updated = Math.max(-5.0, Math.round((cur - 0.5) * 10) / 10);
      this.callbacks.setSubtitleOffset(updated);
      offsetVal.textContent = updated > 0 ? `+${updated.toFixed(1)}s` : `${updated.toFixed(1)}s`;
    });

    btnPlus.addEventListener('click', () => {
      const cur = this.callbacks.getSubtitleOffset();
      const updated = Math.min(5.0, Math.round((cur + 0.5) * 10) / 10);
      this.callbacks.setSubtitleOffset(updated);
      offsetVal.textContent = updated > 0 ? `+${updated.toFixed(1)}s` : `${updated.toFixed(1)}s`;
    });

    btnReset.addEventListener('click', () => {
      this.callbacks.setSubtitleOffset(0);
      offsetVal.textContent = '0.0s';
    });

    this.menuListEl?.appendChild(offsetRow);
  }

  /**
   * Render Submenu Trek Audio
   */
  private renderAudioMenu(): void {
    this.renderHeaderWithBack('Trek Audio');

    const current = this.callbacks.getCurrentAudioTrack();
    const tracks = this.callbacks.getAudioTracks();

    tracks.forEach((track) => {
      const isSelected = current === track.index;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      const name = track.name || track.lang || `Trek ${track.index + 1}`;
      btn.innerHTML = `
        <span>${name}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setAudioTrack(track.index);
        this.currentView = 'root';
        this.render();
      });
      this.menuListEl?.appendChild(btn);
    });
  }

  /**
   * Render Submenu Kustomisasi Tampilan Subtitle (Desktop Parity)
   */
  private renderSubtitleStyleMenu(): void {
    this.renderHeaderWithBack('Kustomisasi Subtitle', () => {
      this.currentView = 'subtitle';
      this.render();
    });

    if (!this.menuListEl) return;

    // 1. Live Subtitle Preview Container
    const previewWrapper = document.createElement('div');
    previewWrapper.className = 'sub-style-preview-container';
    previewWrapper.innerHTML = `
      <div class="sub-style-preview-stage">
        <span id="sub-style-preview-text">Contoh Teks Subtitle KEIOL</span>
      </div>
    `;
    this.menuListEl.appendChild(previewWrapper);

    const previewTextEl = previewWrapper.querySelector('#sub-style-preview-text') as HTMLElement;
    const updatePreview = () => {
      if (previewTextEl) {
        subtitleSettingsManager.applyToElement(previewTextEl, true);
      }
    };
    updatePreview();

    const current = subtitleSettingsManager.getSettings();

    // Group 1: Ukuran Huruf (Font Size)
    const sizeOptions = [
      { label: '50%', value: 50 },
      { label: '75%', value: 75 },
      { label: '100%', value: 100 },
      { label: '125%', value: 125 },
      { label: '150%', value: 150 },
      { label: '200%', value: 200 },
    ];
    this.addPillGroup('Ukuran Huruf', sizeOptions, current.fontSize, (val) => {
      subtitleSettingsManager.updateSetting('fontSize', val);
      updatePreview();
    });

    // Group 2: Warna Teks (Font Color)
    const colorOptions = [
      { label: 'Putih', value: '#ffffff', colorDot: '#ffffff' },
      { label: 'Kuning', value: '#ffff00', colorDot: '#ffff00' },
      { label: 'Hijau', value: '#00ff00', colorDot: '#00ff00' },
      { label: 'Cyan', value: '#00ffff', colorDot: '#00ffff' },
      { label: 'Merah', value: '#ff0000', colorDot: '#ff0000' },
    ];
    this.addPillGroup('Warna Teks', colorOptions, current.fontColor.toLowerCase(), (val) => {
      subtitleSettingsManager.updateSetting('fontColor', val);
      updatePreview();
    });

    // Group 3: Gaya Tepi (Edge Style)
    const edgeOptions = [
      { label: 'Bayangan', value: 'drop-shadow' },
      { label: 'Garis Luar', value: 'outline' },
      { label: 'Timbul', value: 'raised' },
      { label: 'Tenggelam', value: 'depressed' },
      { label: 'Tanpa Efek', value: 'none' },
    ];
    this.addPillGroup('Gaya Tepi', edgeOptions, current.edgeStyle, (val) => {
      subtitleSettingsManager.updateSetting('edgeStyle', val);
      updatePreview();
    });

    // Group 4: Latar Belakang (Background)
    const bgOptions = [
      { label: 'Hitam 75%', value: '#000000:75' },
      { label: 'Hitam 100%', value: '#000000:100' },
      { label: 'Transparan', value: 'none:0' },
      { label: 'Biru 75%', value: '#0000ff:75' },
    ];
    const currentBgKey = `${current.backgroundColor.toLowerCase()}:${current.backgroundOpacity}`;
    this.addPillGroup('Latar Belakang', bgOptions, currentBgKey, (val) => {
      const parts = String(val).split(':');
      const hex = parts[0];
      const op = parseInt(parts[1], 10) || 0;
      subtitleSettingsManager.updateAll({
        backgroundColor: hex,
        backgroundOpacity: op,
      });
      updatePreview();
    });

    // Group 5: Jenis Huruf (Font Family)
    const fontOptions = [
      { label: 'Default', value: 'proportional-sans' },
      { label: 'Monospace', value: 'monospace-sans' },
      { label: 'Serif', value: 'proportional-serif' },
      { label: 'Casual', value: 'casual' },
      { label: 'Cursive', value: 'cursive' },
    ];
    this.addPillGroup('Jenis Huruf', fontOptions, current.fontFamily, (val) => {
      subtitleSettingsManager.updateSetting('fontFamily', val);
      updatePreview();
    });

    // Group 6: Tombol Reset ke Default
    const resetWrapper = document.createElement('div');
    resetWrapper.style.padding = '12px 14px 24px 14px';
    const resetBtn = document.createElement('button');
    resetBtn.className = 'sub-reset-btn';
    resetBtn.innerHTML = `
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
        <path d="M3 3v5h5"></path>
      </svg>
      <span>Reset ke Pengaturan Default</span>
    `;
    resetBtn.addEventListener('click', () => {
      subtitleSettingsManager.resetToDefaults();
      this.render();
    });
    resetWrapper.appendChild(resetBtn);
    this.menuListEl.appendChild(resetWrapper);
  }

  private addPillGroup<T extends string | number>(
    title: string,
    options: Array<{ label: string; value: T; colorDot?: string }>,
    currentValue: T,
    onSelect: (val: T) => void
  ): void {
    if (!this.menuListEl) return;

    const groupEl = document.createElement('div');
    groupEl.className = 'sub-setting-group';

    const titleEl = document.createElement('div');
    titleEl.className = 'sub-setting-title';
    titleEl.textContent = title;
    groupEl.appendChild(titleEl);

    const pillsRow = document.createElement('div');
    pillsRow.className = 'sub-pills-row';

    options.forEach((opt) => {
      const isSelected = opt.value === currentValue;
      const pillBtn = document.createElement('button');
      pillBtn.className = `sub-pill-btn ${isSelected ? 'active' : ''}`;

      let dotHtml = '';
      if (opt.colorDot) {
        dotHtml = `<span class="sub-color-dot" style="background-color: ${opt.colorDot};"></span>`;
      }
      pillBtn.innerHTML = `${dotHtml}<span>${opt.label}</span>`;

      pillBtn.addEventListener('click', () => {
        pillsRow.querySelectorAll('.sub-pill-btn').forEach((p) => p.classList.remove('active'));
        pillBtn.classList.add('active');
        onSelect(opt.value);
      });
      pillsRow.appendChild(pillBtn);
    });

    groupEl.appendChild(pillsRow);
    this.menuListEl.appendChild(groupEl);
  }

  private renderVolumeBoostMenu(): void {
    this.renderHeaderWithBack('Penguat Suara (Booster)');
    const current = this.callbacks.getVolumeBoost();
    const presets = [100, 125, 150, 175, 200];
    for (const pct of presets) {
      const isSelected = Math.abs(current - pct) < 5;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = `
        <span>${pct === 100 ? '100% (Normal)' : `${pct}% (Boosted)`}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setVolumeBoost(pct);
        this.currentView = 'root';
        this.render();
      });
      this.menuListEl?.appendChild(btn);
    }
  }

  private renderBrightnessMenu(): void {
    this.renderHeaderWithBack('Kecerahan Video');
    const current = this.callbacks.getBrightness();
    const presets = [0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0];
    for (const val of presets) {
      const isSelected = Math.abs(current - val) < 0.05;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = `
        <span>${val === 1.0 ? '1.0x (Normal)' : `${val}x`}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.callbacks.setBrightness(val);
        this.currentView = 'root';
        this.render();
      });
      this.menuListEl?.appendChild(btn);
    }
  }

  private renderServerMenu(): void {
    this.renderHeaderWithBack('Pilih Server Pemutar');
    const servers = this.callbacks.getServers ? this.callbacks.getServers() : [];
    const activeName = this.callbacks.getActiveServerName ? this.callbacks.getActiveServerName() : '';
    if (servers.length === 0) {
      const empty = document.createElement('div');
      empty.style.cssText = 'padding: 20px; text-align: center; color: #999; font-size: 13px;';
      empty.textContent = 'Tidak ada daftar server alternatif untuk tayangan ini.';
      this.menuListEl?.appendChild(empty);
      return;
    }

    for (const srv of servers) {
      const isSelected = srv.name === activeName;
      const btn = document.createElement('button');
      btn.className = `settings-option-item ${isSelected ? 'selected' : ''}`;
      btn.innerHTML = `
        <span>${srv.label || srv.name}${srv.quality ? ` (${srv.quality})` : ''}</span>
        ${isSelected ? this.getCheckmarkSvg() : ''}
      `;
      btn.addEventListener('click', () => {
        this.close();
        this.callbacks.onSelectServer?.(srv);
      });
      this.menuListEl?.appendChild(btn);
    }

    const activeServer = servers.find((s) => s.name === activeName) || servers[0];
    if (this.callbacks.onSetDefaultServer && activeServer) {
      const setDefBtn = document.createElement('button');
      setDefBtn.className = 'settings-option-item';
      setDefBtn.style.marginTop = '8px';
      setDefBtn.style.borderTop = '1px solid rgba(255,255,255,0.12)';
      setDefBtn.style.color = '#2ECC71';
      setDefBtn.style.fontWeight = '700';
      setDefBtn.innerHTML = `
        <span>Simpan ${(activeServer.label || activeServer.name).toUpperCase()} sebagai Default Film</span>
        <span>★</span>
      `;
      setDefBtn.addEventListener('click', () => {
        this.callbacks.onSetDefaultServer?.(activeServer);
        this.close();
      });
      this.menuListEl?.appendChild(setDefBtn);
    }
  }

  /**
   * Helper Header dengan Tombol Kembali
   */
  private renderHeaderWithBack(title: string, onBack?: () => void): void {
    if (this.titleEl) {
      this.titleEl.innerHTML = '';
      const backBtn = document.createElement('button');
      backBtn.className = 'settings-header-btn';
      backBtn.innerHTML = `
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="15 18 9 12 15 6"></polyline>
        </svg>
        <span>${title}</span>
      `;
      backBtn.addEventListener('click', () => {
        if (onBack) {
          onBack();
        } else {
          this.currentView = 'root';
          this.render();
        }
      });
      this.titleEl.appendChild(backBtn);
    }
  }

  private addMenuItem(item: { icon: string; title: string; value: string; onClick: () => void }): void {
    if (!this.menuListEl) return;

    const row = document.createElement('button');
    row.className = 'settings-item';
    row.innerHTML = `
      <div class="settings-item-left">
        <div class="settings-item-icon">${item.icon}</div>
        <span>${item.title}</span>
      </div>
      <div class="settings-item-right">
        <span>${item.value}</span>
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="9 18 15 12 9 6"></polyline>
        </svg>
      </div>
    `;
    row.addEventListener('click', item.onClick);
    this.menuListEl.appendChild(row);
  }

  private getCheckmarkSvg(): string {
    return `
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#e50914" stroke-width="2.5">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
    `;
  }

  public destroy(): void {
    if (this.fileInputEl && this.fileInputEl.parentNode) {
      this.fileInputEl.parentNode.removeChild(this.fileInputEl);
      this.fileInputEl = null;
    }
  }
}
