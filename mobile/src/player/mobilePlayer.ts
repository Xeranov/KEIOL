/**
 * KEIOL Mobile - Mobile Video Player Controller
 * YouTube Premium Standard interactive video player with HLS.js, AniSkip, Screen Lock, and Resume Playback
 */

import Hls, { type HlsConfig, type Level } from 'hls.js';
import { ScreenOrientation } from '@capacitor/screen-orientation';
import { StatusBar } from '@capacitor/status-bar';
import { Capacitor } from '@capacitor/core';
import { PlayerGestures } from './playerGestures';
import { QuickSettingsSheet, type QualityLevel, type AudioTrackItem, type SubtitleTrackItem } from './quickSettingsSheet';
import { parseSubtitleText, getActiveSubtitleText, type SubtitleCue } from './subtitleParser';
import { subtitleSettingsManager } from './subtitleSettings';
import { historyStorage } from '../storage/historyStorage';
import { getSavedSkipIntroSeconds } from '../storage/themeManager';
import { aniSkipService } from '../services/aniSkipService';
import { httpClient } from '../services/httpClient';
import { filmSeriesService } from '../services/filmSeriesService';
import type { ServerOption } from '../types';

export interface AniSkipInterval {
  type: 'op' | 'ed';
  startTime: number;
  endTime: number;
}

export interface PlayerOpenOptions {
  videoUrl: string;
  title: string;
  subtitle?: string;
  animeSlug?: string;
  episodeUrl?: string;
  episodeNumber?: number;
  poster?: string;
  source?: string;
  streamType?: 'direct' | 'hls' | 'iframe' | null;
  subtitles?: Array<{ label?: string; srclang?: string; src?: string; path?: string }>;
  skipIntervals?: AniSkipInterval[];
  hasPrevEpisode?: boolean;
  hasNextEpisode?: boolean;
  contentType?: 'movie' | 'tv_series' | 'episode' | string;
  contentId?: string;
  referer?: string;
  origin?: string;
  cookie?: string;
  servers?: ServerOption[];
  activeServerName?: string;
  onSelectServer?: (server: ServerOption) => void | Promise<void>;
  onSetDefaultServer?: (server: ServerOption) => void;
  onPrevEpisode?: () => void;
  onNextEpisode?: () => void;
  onClose?: () => void;
}

/**
 * Format detik menjadi mm:ss atau hh:mm:ss
 */
function formatTime(totalSeconds: number): string {
  if (isNaN(totalSeconds) || totalSeconds < 0) return '00:00';
  const hrs = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = Math.floor(totalSeconds % 60);

  const mm = mins.toString().padStart(2, '0');
  const ss = secs.toString().padStart(2, '0');

  if (hrs > 0) {
    return `${hrs.toString().padStart(2, '0')}:${mm}:${ss}`;
  }
  return `${mm}:${ss}`;
}

export class MobilePlayer {
  // DOM Elements
  private containerEl: HTMLElement | null = null;
  private surfaceEl: HTMLElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private iframeEl: HTMLIFrameElement | null = null;
  private subtitleDisplayEl: HTMLElement | null = null;
  private controlsEl: HTMLElement | null = null;
  private unlockBtnEl: HTMLElement | null = null;
  private loadingOverlayEl: HTMLElement | null = null;
  private loadingTitleEl: HTMLElement | null = null;
  private loadingStatusEl: HTMLElement | null = null;
  private loadingBarFillEl: HTMLElement | null = null;
  private loadingPercentEl: HTMLElement | null = null;
  private loadingActionsEl: HTMLElement | null = null;
  private loadingSwitchServerBtnEl: HTMLElement | null = null;
  private loadingCloseBtnEl: HTMLElement | null = null;
  private loadingSpinnerEl: HTMLElement | null = null;
  private skip85sBtnEl: HTMLElement | null = null;
  private serverBtnEl: HTMLElement | null = null;

  // Header Elements
  private backBtnEl: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private subtitleEl: HTMLElement | null = null;
  private screenLockBtnEl: HTMLElement | null = null;
  private subtitlesBtnEl: HTMLElement | null = null;
  private settingsBtnEl: HTMLElement | null = null;

  // Center Controls
  private playPauseBtnEl: HTMLElement | null = null;
  private playIconEl: HTMLElement | null = null;
  private pauseIconEl: HTMLElement | null = null;
  private seekBackwardBtnEl: HTMLElement | null = null;
  private seekBackward5BtnEl: HTMLElement | null = null;
  private seekForward5BtnEl: HTMLElement | null = null;
  private seekForwardBtnEl: HTMLElement | null = null;
  private prevEpBtnEl: HTMLElement | null = null;
  private nextEpBtnEl: HTMLElement | null = null;
  private unlockHideTimeout: number | null = null;

  // AniSkip Button
  private aniskipBtnEl: HTMLElement | null = null;

  // Bottom Controls
  private timeCurrentEl: HTMLElement | null = null;
  private timeDurationEl: HTMLElement | null = null;
  private scrubberEl: HTMLInputElement | null = null;
  private scrubberProgressEl: HTMLElement | null = null;
  private aspectRatioBtnEl: HTMLElement | null = null;
  private fullscreenBtnEl: HTMLElement | null = null;

  // Modules & State
  private hls: Hls | null = null;
  private gestures: PlayerGestures | null = null;
  private quickSettings: QuickSettingsSheet | null = null;

  private currentOptions: PlayerOpenOptions | null = null;
  private isScreenLocked = false;
  private isFullscreen = false;
  private isClosed = true;
  private aspectRatioMode: 'fit' | 'fill' = 'fit';
  private autoAniSkipEnabled = true;
  private hasAutoSkippedOp = false;
  private hasAutoSkippedEd = false;
  private originalPlaybackRate = 1.0;
  private currentBrightness = 1.0;
  private volumeBoostPercent = 100;
  private audioCtx: AudioContext | null = null;
  private audioGainNode: GainNode | null = null;
  private audioSourceNode: MediaElementAudioSourceNode | null = null;

  // Subtitle state
  private externalSubtitles: SubtitleCue[] = [];
  private activeSubtitleTrackId: string = 'off'; // 'off' | 'external' | trackId
  private subtitleOffsetSeconds = 0;

  // Timers & Lifecycle Guards
  private controlsHideTimeout: number | null = null;
  private historySaveInterval: number | null = null;
  private loadingWatchdogTimer: number | null = null;
  private hideLoadingTimer: number | null = null;
  private openGenerationId = 0;
  private isErrorOverlayActive = false;
  private hlsNetworkRetryCount = 0;
  private isScrubbing = false;
  private toastContainerEl: HTMLElement | null = null;

  constructor() {
    this.initDOMElements();
    this.loadSavedPreferences();
    this.initGesturesAndSettings();
    this.initDOMEventListeners();
  }

  private initDOMElements(): void {
    this.containerEl = document.getElementById('mobile-player-container');
    this.surfaceEl = document.getElementById('player-surface');
    this.videoEl = document.getElementById('main-video') as HTMLVideoElement;
    this.iframeEl = document.getElementById('main-iframe') as HTMLIFrameElement;
    this.subtitleDisplayEl = document.getElementById('subtitle-display');
    subtitleSettingsManager.applyToDisplay();
    this.controlsEl = document.getElementById('player-controls');
    this.unlockBtnEl = document.getElementById('btn-unlock-screen');
    this.loadingOverlayEl = document.getElementById('player-loading-overlay');
    this.loadingTitleEl = document.getElementById('player-loading-title');
    this.loadingStatusEl = document.getElementById('player-loading-status');
    this.loadingBarFillEl = document.getElementById('player-loading-bar-fill');
    this.loadingPercentEl = document.getElementById('player-loading-percent');
    this.loadingActionsEl = document.getElementById('player-loading-actions');
    this.loadingSwitchServerBtnEl = document.getElementById('btn-loading-switch-server');
    this.loadingCloseBtnEl = document.getElementById('btn-loading-close');
    this.loadingSpinnerEl = document.getElementById('player-loading-spinner');
    this.skip85sBtnEl = document.getElementById('btn-skip-85s');
    this.serverBtnEl = document.getElementById('btn-player-server');

    this.backBtnEl = document.getElementById('btn-player-back');
    this.titleEl = document.getElementById('player-title');
    this.subtitleEl = document.getElementById('player-subtitle');
    this.screenLockBtnEl = document.getElementById('btn-screen-lock');
    this.subtitlesBtnEl = document.getElementById('btn-bottom-subtitles');
    this.settingsBtnEl = document.getElementById('btn-bottom-settings');

    this.playPauseBtnEl = document.getElementById('btn-play-pause');
    this.playIconEl = document.getElementById('icon-play');
    this.pauseIconEl = document.getElementById('icon-pause');
    this.seekBackwardBtnEl = document.getElementById('btn-seek-backward');
    this.seekBackward5BtnEl = document.getElementById('btn-seek-backward-5');
    this.seekForward5BtnEl = document.getElementById('btn-seek-forward-5');
    this.seekForwardBtnEl = document.getElementById('btn-seek-forward');
    this.prevEpBtnEl = document.getElementById('btn-prev-ep');
    this.nextEpBtnEl = document.getElementById('btn-next-ep');

    this.aniskipBtnEl = document.getElementById('btn-aniskip');

    this.timeCurrentEl = document.getElementById('time-current');
    this.timeDurationEl = document.getElementById('time-duration');
    this.scrubberEl = document.getElementById('player-scrubber') as HTMLInputElement;
    this.scrubberProgressEl = document.getElementById('scrubber-progress');
    this.aspectRatioBtnEl = document.getElementById('btn-aspect-ratio');
    this.fullscreenBtnEl = document.getElementById('btn-fullscreen-toggle');
    this.toastContainerEl = document.getElementById('toast-container');
  }

  private loadSavedPreferences(): void {
    try {
      const settingAni = localStorage.getItem('keiol_setting_aniskip');
      const legacyAni = localStorage.getItem('keiol_aniskip_auto');
      if (settingAni !== null) {
        this.autoAniSkipEnabled = settingAni !== 'false';
      } else if (legacyAni !== null) {
        this.autoAniSkipEnabled = legacyAni !== 'false';
      } else {
        this.autoAniSkipEnabled = true;
      }
      const savedSpeed = parseFloat(localStorage.getItem('keiol_setting_speed') || '1.0');
      if (Number.isFinite(savedSpeed) && savedSpeed >= 0.25 && savedSpeed <= 4.0) {
        this.originalPlaybackRate = savedSpeed;
      }
    } catch (_e) {
      this.autoAniSkipEnabled = true;
    }
    this.syncSkipIntroButtonLabel();
  }

  private syncSkipIntroButtonLabel(): void {
    if (this.skip85sBtnEl) {
      const sec = getSavedSkipIntroSeconds();
      this.skip85sBtnEl.textContent = `+${sec}s`;
      this.skip85sBtnEl.setAttribute('aria-label', `Lewati ${sec} Detik`);
    }
  }

  private initGesturesAndSettings(): void {
    if (!this.surfaceEl || !this.videoEl) return;

    // Inisialisasi Gesture Engine YouTube Premium
    this.gestures = new PlayerGestures({
      surfaceElement: this.surfaceEl,
      isLocked: () => this.isScreenLocked,
      callbacks: {
        onSingleTap: () => this.toggleControls(),
        onDoubleTapLeft: () => this.seekBy(-10),
        onDoubleTapRight: () => this.seekBy(10),
        onBoostStart: () => this.start2XBoost(),
        onBoostEnd: () => this.end2XBoost(),
        onBrightnessChange: (brightness) => this.setBrightness(brightness),
        onVolumeChange: (volume) => this.setVolume(volume),
        onPinchZoom: (mode) => this.setAspectRatio(mode),
        onLockedTap: () => this.showUnlockButtonTemporarily(),
        getCurrentBrightness: () => this.currentBrightness,
        getCurrentVolume: () => this.videoEl?.volume ?? 1.0,
      },
    });

    // Inisialisasi Quick Settings Bottom Sheet
    this.quickSettings = new QuickSettingsSheet({
      getPlaybackRate: () => this.videoEl?.playbackRate ?? 1.0,
      setPlaybackRate: (rate) => this.setPlaybackRate(rate),
      getQualityLevels: () => this.getHlsQualityLevels(),
      getCurrentQuality: () => this.hls?.currentLevel ?? -1,
      setQuality: (levelIndex) => this.setHlsQuality(levelIndex),
      getAudioTracks: () => this.getHlsAudioTracks(),
      getCurrentAudioTrack: () => this.hls?.audioTrack ?? 0,
      setAudioTrack: (trackIndex) => {
        if (this.hls) this.hls.audioTrack = trackIndex;
      },
      getSubtitleTracks: () => this.getAvailableSubtitleTracks(),
      getCurrentSubtitleTrack: () => this.activeSubtitleTrackId,
      setSubtitleTrack: (id) => this.setSubtitleTrack(id),
      onImportSubtitle: (file) => this.importSubtitleFile(file),
      getSubtitleOffset: () => this.subtitleOffsetSeconds,
      setSubtitleOffset: (offset) => {
        this.subtitleOffsetSeconds = offset;
      },
      isAutoAniSkip: () => this.autoAniSkipEnabled,
      setAutoAniSkip: (enabled) => {
        this.autoAniSkipEnabled = enabled;
        try {
          localStorage.setItem('keiol_aniskip_auto', enabled ? 'true' : 'false');
          localStorage.setItem('keiol_setting_aniskip', enabled ? 'true' : 'false');
        } catch (_e) {}
        this.showToast(enabled ? 'Lewati Otomatis AniSkip Aktif' : 'Lewati Otomatis AniSkip Nonaktif');
      },
      getVolumeBoost: () => this.volumeBoostPercent,
      setVolumeBoost: (percent) => this.setVolumeBoost(percent),
      getBrightness: () => this.currentBrightness,
      setBrightness: (val) => this.setBrightness(val),
      getServers: () => this.currentOptions?.servers || [],
      getActiveServerName: () => this.currentOptions?.activeServerName || '',
      onSelectServer: async (srv) => {
        if (this.currentOptions?.onSelectServer) {
          await this.currentOptions.onSelectServer(srv as any);
        }
      },
      onSetDefaultServer: (srv) => {
        if (this.currentOptions?.onSetDefaultServer) {
          this.currentOptions.onSetDefaultServer(srv as any);
        }
      },
    });
  }

  private initDOMEventListeners(): void {
    // Tombol Tutup / Kembali
    this.backBtnEl?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('keiol-player-user-exit'));
      this.close();
    });

    // Mengetuk area kosong kontrol untuk menyembunyikan kontrol seketika
    this.controlsEl?.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button, input, .quick-settings-sheet, .btn-aniskip, .btn-unlock-screen, .bottom-controls-row, .player-top-actions, .player-header-info, #btn-player-back')) {
        return;
      }
      this.hideControls();
    });

    // Tombol Kunci Layar & Subtitle
    this.screenLockBtnEl?.addEventListener('click', () => this.lockScreen());
    this.unlockBtnEl?.addEventListener('click', () => this.unlockScreen());
    this.subtitlesBtnEl?.addEventListener('click', () => this.toggleSubtitlesQuick());

    // Tombol Pengaturan Cepat
    this.settingsBtnEl?.addEventListener('click', () => {
      this.quickSettings?.open();
      this.hideControls();
    });

    // Kontrol Pemutaran Tengah (YouTube Premium Style: -10s, -5s, Play, +5s, +10s)
    this.playPauseBtnEl?.addEventListener('click', () => this.togglePlayPause());
    this.seekBackwardBtnEl?.addEventListener('click', () => this.seekBy(-10));
    this.seekBackward5BtnEl?.addEventListener('click', () => this.seekBy(-5));
    this.seekForward5BtnEl?.addEventListener('click', () => this.seekBy(5));
    this.seekForwardBtnEl?.addEventListener('click', () => this.seekBy(10));

    this.prevEpBtnEl?.addEventListener('click', () => {
      if (this.currentOptions?.onPrevEpisode) {
        this.saveCurrentProgress();
        this.currentOptions.onPrevEpisode();
      }
    });

    this.nextEpBtnEl?.addEventListener('click', () => {
      if (this.currentOptions?.onNextEpisode) {
        this.saveCurrentProgress();
        this.currentOptions.onNextEpisode();
      }
    });

    // Tombol AniSkip
    this.aniskipBtnEl?.addEventListener('click', () => this.triggerAniSkipManual());

    // Aspect Ratio, Fullscreen, Server Selector & Custom Skip Intro
    this.aspectRatioBtnEl?.addEventListener('click', () => this.toggleAspectRatio());
    this.fullscreenBtnEl?.addEventListener('click', () => this.toggleFullscreen());
    this.serverBtnEl?.addEventListener('click', () => {
      this.quickSettings?.open('server');
      this.hideControls();
    });
    this.skip85sBtnEl?.addEventListener('click', () => {
      const sec = getSavedSkipIntroSeconds();
      this.seekBy(sec);
      this.showToast(`Lewati ${sec} detik (+${sec}s)`);
    });

    this.loadingCloseBtnEl?.addEventListener('click', () => {
      window.dispatchEvent(new CustomEvent('keiol-player-user-exit'));
      this.close();
    });
    this.loadingSwitchServerBtnEl?.addEventListener('click', () => {
      this.hideLoading();
      this.quickSettings?.open('server');
    });

    window.addEventListener('keiol-skip-intro-updated', () => {
      this.syncSkipIntroButtonLabel();
    });

    // Bottom Controls (YouTube Suite)
    const btnBottomPlay = document.getElementById('btn-bottom-play');
    btnBottomPlay?.addEventListener('click', () => this.togglePlayPause());

    const btnBottomNext = document.getElementById('btn-bottom-next');
    btnBottomNext?.addEventListener('click', () => {
      if (this.currentOptions?.onNextEpisode) {
        this.saveCurrentProgress();
        this.currentOptions.onNextEpisode();
      }
    });

    const btnBottomVol = document.getElementById('btn-bottom-volume');
    btnBottomVol?.addEventListener('click', () => this.toggleMute());

    const btnBottomSubs = document.getElementById('btn-bottom-subtitles');
    btnBottomSubs?.addEventListener('click', () => this.toggleSubtitlesQuick());

    const btnBottomSettings = document.getElementById('btn-bottom-settings');
    btnBottomSettings?.addEventListener('click', () => {
      this.quickSettings?.open();
      this.hideControls();
    });

    // Scrubber Seekbar
    this.scrubberEl?.addEventListener('input', () => {
      this.isScrubbing = true;
      this.resetControlsTimeout(6000);
      if (this.videoEl && this.scrubberEl && this.videoEl.duration) {
        const percent = parseFloat(this.scrubberEl.value);
        const targetTime = (percent / 100) * this.videoEl.duration;
        if (this.timeCurrentEl) {
          this.timeCurrentEl.textContent = formatTime(targetTime);
        }
        if (this.scrubberProgressEl) {
          this.scrubberProgressEl.style.width = `${percent}%`;
        }
      }
    });

    this.scrubberEl?.addEventListener('change', () => {
      if (this.videoEl && this.scrubberEl && this.videoEl.duration) {
        const percent = parseFloat(this.scrubberEl.value);
        const targetTime = (percent / 100) * this.videoEl.duration;
        this.videoEl.currentTime = targetTime;
      }
      this.isScrubbing = false;
      this.resetControlsTimeout(3000);
    });

    // Video Event Listeners
    if (this.videoEl) {
      this.videoEl.addEventListener('play', () => this.onVideoPlay());
      this.videoEl.addEventListener('playing', () => this.hideLoading());
      this.videoEl.addEventListener('pause', () => this.onVideoPause());
      this.videoEl.addEventListener('timeupdate', () => this.onVideoTimeUpdate());
      this.videoEl.addEventListener('durationchange', () => this.onVideoDurationChange());
      this.videoEl.addEventListener('loadedmetadata', () => this.onVideoLoadedMetadata());
      this.videoEl.addEventListener('loadeddata', () => this.hideLoading());
      this.videoEl.addEventListener('ended', () => this.onVideoEnded());
      this.videoEl.addEventListener('waiting', () => this.onVideoBuffering(true));
      this.videoEl.addEventListener('canplay', () => {
        this.hideLoading();
        this.onVideoBuffering(false);
      });
      this.videoEl.addEventListener('error', (e) => this.onVideoError(e));
    }
  }

  /**
   * Buka dan putar video dalam player mobile
   */
  public async open(options: PlayerOpenOptions): Promise<void> {
    const genId = ++this.openGenerationId;
    this.isClosed = false;
    this.isErrorOverlayActive = false;
    this.hlsNetworkRetryCount = 0;
    this.currentOptions = options;
    this.isScreenLocked = false;
    this.aspectRatioMode = 'fit';
    this.currentBrightness = 1.0;
    this.externalSubtitles = [];
    this.activeSubtitleTrackId = 'off';
    this.subtitleOffsetSeconds = 0;

    if (this.loadingWatchdogTimer !== null) {
      clearTimeout(this.loadingWatchdogTimer);
      this.loadingWatchdogTimer = null;
    }
    if (this.hideLoadingTimer !== null) {
      clearTimeout(this.hideLoadingTimer);
      this.hideLoadingTimer = null;
    }
    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {}
      this.hls = null;
    }
    if (this.iframeEl) {
      this.iframeEl.src = 'about:blank';
      this.iframeEl.classList.add('hidden');
    }

    this.loadSavedPreferences();
    subtitleSettingsManager.applyToDisplay();

    // Tampilkan container player
    if (this.containerEl) {
      this.containerEl.classList.remove('hidden');
    }

    // Update info header
    if (this.titleEl) {
      this.titleEl.textContent = options.title || 'Video Player';
    }
    if (this.subtitleEl) {
      this.subtitleEl.textContent = options.subtitle || '';
      this.subtitleEl.style.display = options.subtitle ? 'block' : 'none';
    }

    // Server selector visibility
    if (this.serverBtnEl) {
      const servers = options.servers || [];
      if (servers.length > 0) {
        this.serverBtnEl.classList.remove('hidden');
        this.serverBtnEl.textContent = options.activeServerName
          ? `Server: ${options.activeServerName}`
          : 'Server';
      } else {
        this.serverBtnEl.classList.add('hidden');
      }
    }

    // Update visibilitas tombol prev / next episode
    if (this.prevEpBtnEl) {
      this.prevEpBtnEl.style.display = options.hasPrevEpisode ? 'inline-flex' : 'none';
    }
    if (this.nextEpBtnEl) {
      this.nextEpBtnEl.style.display = options.hasNextEpisode ? 'inline-flex' : 'none';
    }

    // Reset surface styling
    this.setBrightness(1.0);
    this.setAspectRatio('fit');
    this.hasAutoSkippedOp = false;
    this.hasAutoSkippedEd = false;
    this.unlockBtnEl?.classList.add('hidden');
    this.aniskipBtnEl?.classList.add('hidden');
    this.showControls();

    // Otomatis fetch AniSkip jika interval belum tersedia
    if (!options.skipIntervals && options.title) {
      const epNum = options.episodeNumber && options.episodeNumber > 0
        ? options.episodeNumber
        : aniSkipService.extractEpisodeNumber(options.subtitle || options.episodeUrl || '', options.title);
      const requestUrl = options.episodeUrl || options.videoUrl;
      aniSkipService.getSkipTimes(options.title, epNum).then((res) => {
        if (res && res.found && this.currentOptions && (this.currentOptions.episodeUrl === requestUrl || this.currentOptions.videoUrl === requestUrl)) {
          const intervals: AniSkipInterval[] = [];
          if (res.op) intervals.push({ type: 'op', startTime: res.op.startTime, endTime: res.op.endTime });
          if (res.ed) intervals.push({ type: 'ed', startTime: res.ed.startTime, endTime: res.ed.endTime });
          if (intervals.length > 0) {
            this.currentOptions.skipIntervals = intervals;
          }
        }
      }).catch(() => {});
    }

    // Otomatis load subtitle bawaan stream (misal bahasa Indonesia VTT) jika tersedia
    if (options.subtitles && options.subtitles.length > 0) {
      const preferredSub = options.subtitles.find(s => s.srclang === 'id' || s.label?.toLowerCase().includes('indonesia')) || options.subtitles[0];
      let subUrl = preferredSub.src || preferredSub.path;
      if (subUrl) {
        if (!subUrl.startsWith('http')) {
          subUrl = subUrl.startsWith('/') ? `https://z4.idlixku.com${subUrl}` : `https://z4.idlixku.com/${subUrl}`;
        }
        httpClient.getText(subUrl).then((vttText) => {
          if (vttText && vttText.length > 10) {
            this.externalSubtitles = parseSubtitleText(vttText);
            this.activeSubtitleTrackId = 'external';
          }
        }).catch(() => {});
      }
    }

    // Reset video surface dan sembunyikan frame sebelumnya
    if (this.videoEl) {
      this.videoEl.style.opacity = '0';
      this.videoEl.pause();
      while (this.videoEl.firstChild) {
        this.videoEl.removeChild(this.videoEl.firstChild);
      }
      this.videoEl.removeAttribute('src');
      this.videoEl.src = '';
      this.videoEl.load();
    }

    // Tampilkan loading screen dengan progress bar segera saat membuka player
    this.showLoadingProgress(options.title || 'Memuat Video', 'Memulai pemutaran video...', 90);

    // Otomatis aktifkan fullscreen saat tayangan diputar
    this.enterFullscreen();

    // Inisialisasi Stream (HLS atau Direct MP4). Jangan pernah memuat halaman artikel / web source.
    const isLocalOffline =
      options.videoUrl.includes('/offline-file') ||
      options.videoUrl.startsWith('offline://') ||
      options.videoUrl.startsWith('keiol_downloads/');
    const isWebPage =
      !isLocalOffline &&
      (options.videoUrl.includes('/episode/') ||
        options.videoUrl.includes('otakudesu.') ||
        options.videoUrl.startsWith('/watch/'));
    const isIframe =
      !isLocalOffline &&
      !isWebPage &&
      (options.streamType === 'iframe' ||
        (!options.videoUrl.includes('.m3u8') &&
          !options.videoUrl.includes('.mp4') &&
          !options.videoUrl.includes('.webm') &&
          !options.videoUrl.includes('.mkv') &&
          (options.videoUrl.includes('embed') ||
            options.videoUrl.includes('desustream') ||
            options.videoUrl.includes('/beta/') ||
            options.videoUrl.includes('abyss'))));

    const effectiveUrl = httpClient.resolveMediaUrl(
      options.videoUrl,
      isIframe,
      options.referer,
      options.origin,
      options.cookie,
    );

    if (genId !== this.openGenerationId || this.isClosed) return;

    if (this.videoEl) {
      this.videoEl.playbackRate = this.originalPlaybackRate;
    }

    if (isIframe) {
      if (this.videoEl) {
        this.videoEl.pause();
        this.videoEl.removeAttribute('src');
        this.videoEl.load();
        this.videoEl.classList.add('hidden');
      }
      if (this.iframeEl) {
        this.iframeEl.classList.remove('hidden');
        this.iframeEl.src = effectiveUrl;
      }
      this.loadingWatchdogTimer = window.setTimeout(() => {
        if (genId === this.openGenerationId && !this.isClosed && !this.isErrorOverlayActive) {
          this.hideLoading();
        }
      }, 1500);
    } else {
      if (this.iframeEl) {
        this.iframeEl.src = 'about:blank';
        this.iframeEl.classList.add('hidden');
      }
      if (this.videoEl) {
        this.videoEl.classList.remove('hidden');
      }
      await this.initStream(effectiveUrl, genId);
    }

    if (genId !== this.openGenerationId || this.isClosed) return;
    // Mulai timer penyimpanan history tontonan setiap 5 detik
    this.startHistoryTimer();
  }

  /**
   * Inisialisasi pemutaran HLS.js atau native HLS
   */
  private async initStream(url: string, genId: number = this.openGenerationId): Promise<void> {
    if (!this.videoEl || genId !== this.openGenerationId || this.isClosed) return;

    if (this.hls) {
      this.hls.destroy();
      this.hls = null;
    }

    const isMp4 = url.includes('.mp4') || url.includes('.webm') || url.includes('.mkv');
    const isHlsUrl = (url.includes('.m3u8') || url.includes('/hls/') || url.includes('type=m3u8') || url.includes('majorplay.net') || this.currentOptions?.streamType === 'hls') && !isMp4;

    if (isHlsUrl && Hls.isSupported()) {
      const hlsConfig: Partial<HlsConfig> = {
        enableWorker: false,
        lowLatencyMode: false,
        backBufferLength: 30,
        maxBufferLength: 30,
        maxMaxBufferLength: 60,
        maxBufferSize: 30 * 1000 * 1000,
        fragLoadingTimeOut: 30000,
        manifestLoadingTimeOut: 30000,
        levelLoadingTimeOut: 30000,
        fragLoadingMaxRetry: 6,
        manifestLoadingMaxRetry: 6,
        levelLoadingMaxRetry: 6,
        startLevel: -1,
      };

      this.hls = new Hls(hlsConfig);
      this.hls.loadSource(url);
      this.hls.attachMedia(this.videoEl);

      this.updateLoadingProgress('Menyiapkan buffer siaran langsung...', 95);

      this.hls.on(Hls.Events.MANIFEST_PARSED, (_event, data) => {
        if (genId !== this.openGenerationId || this.isClosed) return;
        this.hlsNetworkRetryCount = 0;
        if (data && data.levels && data.levels.length > 0 && this.hls) {
          const prefQuality = (() => {
            try {
              return localStorage.getItem('keiol_setting_quality') || '1080p';
            } catch {
              return '1080p';
            }
          })();
          if (prefQuality === 'auto') {
            this.hls.currentLevel = -1;
          } else {
            const targetHeight = parseInt(prefQuality, 10) || 1080;
            let bestIdx = 0;
            let bestDiff = Infinity;
            let maxIdx = 0;
            let maxH = 0;
            data.levels.forEach((lvl: Level, idx: number) => {
              const h = lvl.height || 0;
              if (h > maxH) {
                maxH = h;
                maxIdx = idx;
              }
              const diff = Math.abs(h - targetHeight);
              if (h <= targetHeight && diff < bestDiff) {
                bestDiff = diff;
                bestIdx = idx;
              }
            });
            this.hls.currentLevel = bestDiff < Infinity ? bestIdx : maxIdx;
          }
        }
        this.updateLoadingProgress('Menghubungkan ke pemutar video...', 98);
        if (this.videoEl) {
          this.videoEl.playbackRate = this.originalPlaybackRate;
        }
        this.videoEl?.play().catch((err) => {
          if (genId !== this.openGenerationId || this.isClosed) return;
          // Autoplay dicegah oleh browser, tampilkan frame & tombol Putar
          console.warn('Autoplay prevented:', err);
          this.hideLoading();
          this.updatePlayPauseIcon(false);
          this.showControls();
          if (err?.name === 'NotAllowedError') {
            this.showToast('Ketuk tombol Putar untuk memulai video');
          }
        });
      });

      this.hls.on(Hls.Events.FRAG_LOADED, () => {
        if (genId === this.openGenerationId && !this.isClosed) {
          this.hlsNetworkRetryCount = 0;
          if (this.videoEl && this.videoEl.readyState >= 2) {
            this.hideLoading();
          }
        }
      });

      // Safety watchdog: jangan sembunyikan overlay jika video belum punya frame (readyState < 2)
      this.loadingWatchdogTimer = window.setTimeout(() => {
        if (genId !== this.openGenerationId || this.isClosed || this.isErrorOverlayActive) return;
        if (this.videoEl && this.videoEl.readyState >= 2) {
          this.hideLoading();
          return;
        }
        this.updateLoadingProgress('Menunggu data video dari server...', 96);
        this.loadingWatchdogTimer = window.setTimeout(() => {
          if (genId !== this.openGenerationId || this.isClosed || this.isErrorOverlayActive) return;
          if (this.videoEl && this.videoEl.readyState >= 2) {
            this.hideLoading();
          } else {
            this.showErrorOverlay(
              'Koneksi Video Lambat',
              'Server video tidak kunjung mengirim data. Coba ganti server lain atau tutup pemutar.',
            );
          }
        }, 12000);
      }, 8000);

      this.hls.on(Hls.Events.ERROR, async (_event, data) => {
        if (genId !== this.openGenerationId || this.isClosed) return;
        if (data.details === Hls.ErrorDetails.BUFFER_STALLED_ERROR) {
          console.warn('[Hls] Buffer stalled, resuming startLoad()...');
          this.hls?.startLoad();
          return;
        }

        if (data.fatal) {
          switch (data.type) {
            case Hls.ErrorTypes.NETWORK_ERROR: {
              const statusCode = data.response?.code;
              console.warn(`HLS Network Error (HTTP ${statusCode || 'unknown'}), mencoba recovery...`);

              // Jika token kadaluarsa (HTTP 401 atau 403), perbarui token sesi streaming otomatis
              if ((statusCode === 401 || statusCode === 403) && this.currentOptions?.contentType && this.currentOptions?.contentId) {
                try {
                  console.log('Streaming token expired or unauthorized, auto-renewing stream session...');
                  const renewed = await filmSeriesService.renewStreamSession(
                    this.currentOptions.contentType,
                    this.currentOptions.contentId
                  );
                  if (genId !== this.openGenerationId || this.isClosed) return;
                  if (renewed && renewed.streamUrl) {
                    console.log('Stream session renewed successfully, reloading source...');
                    const renewedProxyUrl = httpClient.resolveMediaUrl(renewed.streamUrl);
                    this.hls?.loadSource(renewedProxyUrl);
                    this.hls?.startLoad();
                    return;
                  }
                } catch (renewErr) {
                  console.warn('Gagal renew token sesi streaming otomatis:', renewErr);
                }
              }

              this.hlsNetworkRetryCount++;
              if (this.hlsNetworkRetryCount <= 3) {
                this.hls?.startLoad();
              } else {
                this.hls?.destroy();
                this.hls = null;
                this.showErrorOverlay(
                  'Koneksi Stream Gagal',
                  'Server video menolak akses atau tidak merespons. Coba ganti server lain.',
                );
              }
              break;
            }
            case Hls.ErrorTypes.MEDIA_ERROR:
              console.warn('HLS Media Error, mencoba recoverMediaError...');
              this.hls?.recoverMediaError();
              break;
            default:
              console.warn('Fatal HLS error, fallback ke native HTML5 direct playback:', data);
              this.hls?.destroy();
              this.hls = null;
              if (this.videoEl) {
                this.videoEl.src = url;
                this.videoEl.load();
                this.videoEl.play().catch(() => this.updatePlayPauseIcon(false));
              }
              break;
          }
        }
      });
    } else {
      // Native HTML5 Video playback (Direct MP4, WebM, atau native stream)
      this.videoEl.src = url;
      this.videoEl.load();
      this.videoEl.play().catch((err) => {
        if (genId !== this.openGenerationId || this.isClosed) return;
        this.hideLoading();
        this.updatePlayPauseIcon(false);
        this.showControls();
        if (err?.name === 'NotAllowedError') {
          this.showToast('Ketuk tombol Putar untuk memulai video');
        }
      });
    }
  }

  /**
   * Tutup player dan bersihkan sumber daya
   */
  public close(): void {
    this.openGenerationId++;
    this.isClosed = true;
    this.isErrorOverlayActive = false;

    const onCloseCallback = this.currentOptions?.onClose;

    // Beritahukan sistem bahwa pemutar ditutup agar request pemutaran yang tertunda dibatalkan
    window.dispatchEvent(new CustomEvent('keiol-player-closed'));
    filmSeriesService.closeActiveSessions();

    this.exitFullscreen();
    if (this.loadingWatchdogTimer !== null) {
      clearTimeout(this.loadingWatchdogTimer);
      this.loadingWatchdogTimer = null;
    }
    if (this.hideLoadingTimer !== null) {
      clearTimeout(this.hideLoadingTimer);
      this.hideLoadingTimer = null;
    }
    this.loadingOverlayEl?.classList.add('hidden');
    this.saveCurrentProgress();
    this.stopHistoryTimer();

    if (this.controlsHideTimeout !== null) {
      clearTimeout(this.controlsHideTimeout);
      this.controlsHideTimeout = null;
    }

    if (this.hls) {
      try {
        this.hls.destroy();
      } catch {}
      this.hls = null;
    }

    if (this.videoEl) {
      this.videoEl.style.opacity = '0';
      try {
        this.videoEl.pause();
      } catch {}
      while (this.videoEl.firstChild) {
        this.videoEl.removeChild(this.videoEl.firstChild);
      }
      this.videoEl.removeAttribute('src');
      this.videoEl.src = '';
      try {
        this.videoEl.load();
      } catch {}
    }

    if (this.iframeEl) {
      this.iframeEl.removeAttribute('src');
      this.iframeEl.src = 'about:blank';
      this.iframeEl.classList.add('hidden');
    }

    if (this.titleEl) this.titleEl.textContent = '';
    if (this.subtitleEl) this.subtitleEl.textContent = '';
    if (this.timeCurrentEl) this.timeCurrentEl.textContent = '00:00';
    if (this.timeDurationEl) this.timeDurationEl.textContent = '00:00';
    if (this.scrubberEl) this.scrubberEl.value = '0';
    if (this.scrubberProgressEl) this.scrubberProgressEl.style.width = '0%';
    if (this.subtitleDisplayEl) this.subtitleDisplayEl.innerHTML = '';
    this.externalSubtitles = [];
    this.activeSubtitleTrackId = 'off';
    this.currentOptions = null;

    if (this.quickSettings?.isOpen()) {
      this.quickSettings.close();
    }

    if (this.containerEl) {
      this.containerEl.classList.add('hidden');
    }

    if (onCloseCallback) {
      try {
        onCloseCallback();
      } catch {}
    }
  }

  public isOpen(): boolean {
    return !this.isClosed && !!this.containerEl && !this.containerEl.classList.contains('hidden');
  }

  public isQuickSettingsOpen(): boolean {
    return !!this.quickSettings?.isOpen();
  }

  public closeQuickSettings(): void {
    this.quickSettings?.close();
  }

  // ==========================================
  // Video Controls
  // ==========================================

  public togglePlayPause(): void {
    if (!this.videoEl) return;
    if (this.videoEl.paused || this.videoEl.ended) {
      this.videoEl.play().catch((err) => console.warn('Play tertunda:', err));
    } else {
      this.videoEl.pause();
    }
    this.resetControlsTimeout(3000);
  }

  public seekBy(deltaSeconds: number): void {
    if (!this.videoEl) return;
    const target = Math.max(0, Math.min(this.videoEl.duration || 0, this.videoEl.currentTime + deltaSeconds));
    this.videoEl.currentTime = target;
    this.resetControlsTimeout(3000);
  }

  public setPlaybackRate(rate: number): void {
    if (!this.videoEl) return;
    this.originalPlaybackRate = rate;
    this.videoEl.playbackRate = rate;
  }

  public setVolume(vol: number): void {
    if (!this.videoEl) return;
    const clamped = Math.max(0, Math.min(1.0, vol));
    this.videoEl.volume = clamped;
  }

  public setBrightness(val: number): void {
    this.currentBrightness = Math.max(0.2, Math.min(2.0, val));
    if (this.surfaceEl) {
      const video = this.surfaceEl.querySelector('video');
      if (video) {
        video.style.filter = `brightness(${this.currentBrightness})`;
      }
    }
  }

  public setVolumeBoost(percent: number): void {
    const clamped = Math.max(100, Math.min(200, Math.round(percent)));
    this.volumeBoostPercent = clamped;
    if (!this.videoEl) return;

    if (clamped > 100) {
      try {
        if (!this.audioCtx) {
          const Ctx = window.AudioContext || (window as any).webkitAudioContext;
          if (Ctx) {
            this.audioCtx = new Ctx();
            this.audioSourceNode = this.audioCtx.createMediaElementSource(this.videoEl);
            this.audioGainNode = this.audioCtx.createGain();
            this.audioSourceNode.connect(this.audioGainNode);
            this.audioGainNode.connect(this.audioCtx.destination);
          }
        }
        if (this.audioCtx?.state === 'suspended') {
          this.audioCtx.resume().catch(() => {});
        }
        if (this.audioGainNode) {
          this.audioGainNode.gain.value = clamped / 100;
        }
      } catch (e) {
        console.warn('Web Audio GainNode booster unavailable for CORS stream:', e);
      }
    } else if (this.audioGainNode) {
      this.audioGainNode.gain.value = 1.0;
    }
    this.showToast(`Penguat Suara: ${clamped}%`);
  }

  /**
   * 2X Speed Boost saat layar ditekan dan ditahan (Hold > 300ms)
   */
  private start2XBoost(): void {
    if (!this.videoEl) return;
    this.originalPlaybackRate = this.videoEl.playbackRate;
    this.videoEl.playbackRate = 2.0;
  }

  private end2XBoost(): void {
    if (!this.videoEl) return;
    this.videoEl.playbackRate = this.originalPlaybackRate;
  }

  /**
   * Pengaturan Rasio Aspek (Fit / Fill)
   */
  public setAspectRatio(mode: 'fit' | 'fill'): void {
    this.aspectRatioMode = mode;
    if (this.surfaceEl) {
      if (mode === 'fill') {
        this.surfaceEl.classList.add('mode-fill');
      } else {
        this.surfaceEl.classList.remove('mode-fill');
      }
    }
    if (this.aspectRatioBtnEl) {
      this.aspectRatioBtnEl.textContent = mode === 'fill' ? 'Fill' : 'Fit';
    }
  }

  public toggleAspectRatio(): void {
    const nextMode = this.aspectRatioMode === 'fit' ? 'fill' : 'fit';
    this.setAspectRatio(nextMode);
    this.showToast(nextMode === 'fill' ? 'Mode Layar Penuh (Fill)' : 'Mode Asli (Fit)');
  }

  public toggleMute(): void {
    if (!this.videoEl) return;
    this.videoEl.muted = !this.videoEl.muted;
    this.updateVolumeIcons();
    this.showToast(this.videoEl.muted ? 'Audio Dibisukan (Muted)' : 'Audio Aktif (Unmuted)');
  }

  private updateVolumeIcons(): void {
    const volOn = document.getElementById('icon-bottom-vol-on');
    const volMuted = document.getElementById('icon-bottom-vol-muted');
    if (!this.videoEl) return;
    if (this.videoEl.muted || this.videoEl.volume === 0) {
      volOn?.classList.add('hidden');
      volMuted?.classList.remove('hidden');
    } else {
      volOn?.classList.remove('hidden');
      volMuted?.classList.add('hidden');
    }
  }

  /**
   * Fullscreen / Layar Penuh Otomatis untuk Pengalaman Mobile Optimal
   */
  public async enterFullscreen(): Promise<void> {
    try {
      this.isFullscreen = true;
      this.containerEl?.classList.add('fullscreen-mode');

      const enterIcon = document.getElementById('icon-fs-enter');
      const exitIcon = document.getElementById('icon-fs-exit');
      if (enterIcon) enterIcon.classList.add('hidden');
      if (exitIcon) exitIcon.classList.remove('hidden');

      if (Capacitor.isNativePlatform()) {
        await StatusBar.hide().catch(() => {});
        await ScreenOrientation.lock({ orientation: 'landscape' }).catch(() => {});
      } else {
        if (this.containerEl?.requestFullscreen) {
          await this.containerEl.requestFullscreen().catch(() => {});
        } else if ((this.containerEl as any)?.webkitRequestFullscreen) {
          await (this.containerEl as any).webkitRequestFullscreen().catch(() => {});
        }
        // Browser screen.orientation lock fallback
        if ((screen as any)?.orientation?.lock) {
          await (screen as any).orientation.lock('landscape').catch(() => {});
        }
      }
    } catch (_e) {}
  }

  public async exitFullscreen(): Promise<void> {
    try {
      this.isFullscreen = false;
      this.containerEl?.classList.remove('fullscreen-mode');

      const enterIcon = document.getElementById('icon-fs-enter');
      const exitIcon = document.getElementById('icon-fs-exit');
      if (enterIcon) enterIcon.classList.remove('hidden');
      if (exitIcon) exitIcon.classList.add('hidden');

      if (Capacitor.isNativePlatform()) {
        await StatusBar.show().catch(() => {});
        await ScreenOrientation.lock({ orientation: 'portrait' }).catch(() => {});
        await ScreenOrientation.unlock().catch(() => {});
      } else {
        if (document.fullscreenElement) {
          await document.exitFullscreen().catch(() => {});
        } else if ((document as any).webkitExitFullscreen) {
          await (document as any).webkitExitFullscreen().catch(() => {});
        }
      }
    } catch (_e) {}
  }

  public async toggleFullscreen(): Promise<void> {
    if (!this.isFullscreen) {
      await this.enterFullscreen();
    } else {
      await this.exitFullscreen();
    }
  }

  /**
   * Loading Screen Overlay Management with Progress Bar & Percentage
   */
  public showLoadingProgress(title: string, status: string, percent: number = 15, isError = false): void {
    this.isClosed = false;
    this.isErrorOverlayActive = isError;
    if (this.hideLoadingTimer !== null) {
      clearTimeout(this.hideLoadingTimer);
      this.hideLoadingTimer = null;
    }
    if (this.containerEl) {
      this.containerEl.classList.remove('hidden');
    }
    if (this.loadingOverlayEl) {
      this.loadingOverlayEl.classList.remove('hidden');
      this.loadingOverlayEl.classList.remove('buffering-mode');
    }
    if (this.loadingSpinnerEl) {
      this.loadingSpinnerEl.style.display = isError ? 'none' : '';
    }
    if (this.loadingActionsEl) {
      if (isError) {
        this.loadingActionsEl.classList.remove('hidden');
        this.loadingActionsEl.style.display = 'flex';
        if (this.loadingSwitchServerBtnEl) {
          const hasServers = (this.currentOptions?.servers?.length || 0) > 1;
          this.loadingSwitchServerBtnEl.classList.toggle('hidden', !hasServers);
        }
      } else {
        this.loadingActionsEl.classList.add('hidden');
      }
    }
    if (this.loadingTitleEl) {
      this.loadingTitleEl.textContent = title || 'Memuat Tayangan';
    }
    if (this.loadingStatusEl) {
      this.loadingStatusEl.textContent = status || 'Menghubungkan...';
    }
    const safePercent = Math.min(100, Math.max(5, Math.round(percent)));
    if (this.loadingBarFillEl) {
      this.loadingBarFillEl.style.width = `${safePercent}%`;
    }
    if (this.loadingPercentEl) {
      this.loadingPercentEl.textContent = `${safePercent}%`;
    }
    if (this.videoEl) {
      this.videoEl.style.opacity = '0';
    }
    this.enterFullscreen();
  }

  public showErrorOverlay(title: string, message: string): void {
    this.showLoadingProgress(title, message, 100, true);
  }

  public updateLoadingProgress(status: string, percent: number): void {
    if (this.isClosed) return;
    if (this.loadingStatusEl) {
      this.loadingStatusEl.textContent = status;
    }
    const safePercent = Math.min(100, Math.max(5, Math.round(percent)));
    if (this.loadingBarFillEl) {
      this.loadingBarFillEl.style.width = `${safePercent}%`;
    }
    if (this.loadingPercentEl) {
      this.loadingPercentEl.textContent = `${safePercent}%`;
    }
  }

  public showLoading(title?: string, status?: string): void {
    if (this.isClosed) return;
    this.showLoadingProgress(title || 'Memuat Video', status || 'Menghubungkan ke siaran...', 35);
  }

  public hideLoading(): void {
    if (this.isErrorOverlayActive) return;
    if (this.loadingBarFillEl) {
      this.loadingBarFillEl.style.width = '100%';
    }
    if (this.loadingPercentEl) {
      this.loadingPercentEl.textContent = '100%';
    }
    if (this.hideLoadingTimer !== null) {
      clearTimeout(this.hideLoadingTimer);
    }
    this.hideLoadingTimer = window.setTimeout(() => {
      this.hideLoadingTimer = null;
      if (this.isErrorOverlayActive) return;
      this.loadingOverlayEl?.classList.add('hidden');
      if (this.videoEl) {
        this.videoEl.style.opacity = '1';
      }
    }, 250);
  }

  /**
   * Kunci Layar (Screen Lock)
   * Hanya menampilkan icon gembok minimalis transparan yang auto-hide jika layar tidak disentuh
   */
  public lockScreen(): void {
    this.isScreenLocked = true;
    this.hideControls();
    this.showUnlockButtonTemporarily();
    this.showToast('Layar Terkunci');
  }

  public unlockScreen(): void {
    this.isScreenLocked = false;
    if (this.unlockHideTimeout !== null) {
      clearTimeout(this.unlockHideTimeout);
      this.unlockHideTimeout = null;
    }
    this.unlockBtnEl?.classList.add('hidden');
    this.unlockBtnEl?.classList.remove('faded-out');
    this.showControls();
    this.showToast('Layar Terbuka');
  }

  public showUnlockButtonTemporarily(): void {
    if (!this.unlockBtnEl) return;
    this.unlockBtnEl.classList.remove('hidden');
    this.unlockBtnEl.classList.remove('faded-out');

    if (this.unlockHideTimeout !== null) {
      clearTimeout(this.unlockHideTimeout);
    }

    this.unlockHideTimeout = window.setTimeout(() => {
      if (this.isScreenLocked && this.unlockBtnEl) {
        this.unlockBtnEl.classList.add('faded-out');
      }
    }, 3000);
  }

  public toggleSubtitlesQuick(): void {
    if (this.activeSubtitleTrackId !== 'off') {
      this.setSubtitleTrack('off');
      this.showToast('Subtitle Dimatikan');
    } else {
      const available = this.getAvailableSubtitleTracks();
      const target = available.find(t => t.id !== 'off');
      if (target) {
        this.setSubtitleTrack(target.id);
        this.showToast(`Subtitle: ${target.label}`);
      } else {
        this.showToast('Tidak ada track subtitle');
      }
    }
  }

  // ==========================================
  // Controls Overlay Visibility Management
  // ==========================================

  public toggleControls(): void {
    if (this.isScreenLocked) return;
    if (this.controlsEl?.classList.contains('controls-hidden')) {
      this.showControls();
    } else {
      this.hideControls();
    }
  }

  public showControls(): void {
    if (this.isScreenLocked) return;
    this.controlsEl?.classList.remove('controls-hidden');
    this.resetControlsTimeout(3000);
  }

  public hideControls(): void {
    if (this.isScrubbing || this.quickSettings?.isOpen()) return;
    this.controlsEl?.classList.add('controls-hidden');
    if (this.controlsHideTimeout !== null) {
      clearTimeout(this.controlsHideTimeout);
      this.controlsHideTimeout = null;
    }
  }

  private resetControlsTimeout(delayMs = 3000): void {
    if (this.controlsHideTimeout !== null) {
      clearTimeout(this.controlsHideTimeout);
    }

    if (this.videoEl && !this.videoEl.paused && !this.isScrubbing) {
      this.controlsHideTimeout = window.setTimeout(() => {
        this.hideControls();
      }, delayMs);
    }
  }

  // ==========================================
  // Video Event Handlers
  // ==========================================

  private onVideoPlay(): void {
    if (this.isClosed || !this.isOpen()) return;
    this.hideLoading();
    this.enterFullscreen();
    this.updatePlayPauseIcon(true);
    this.resetControlsTimeout(3000);
  }

  private onVideoPause(): void {
    if (this.isClosed || !this.isOpen()) return;
    this.updatePlayPauseIcon(false);
    this.showControls();
    this.saveCurrentProgress();
  }

  private onVideoBuffering(isBuffering: boolean): void {
    if (this.isClosed || !this.isOpen()) return;
    if (this.playPauseBtnEl) {
      this.playPauseBtnEl.style.opacity = isBuffering ? '0.6' : '1.0';
    }
    if (isBuffering) {
      this.loadingOverlayEl?.classList.add('buffering-mode');
      this.showLoading('Buffering...', 'Memuat buffer tayangan...');
    } else {
      this.hideLoading();
      this.loadingOverlayEl?.classList.remove('buffering-mode');
    }
  }

  private onVideoTimeUpdate(): void {
    if (this.isClosed || !this.isOpen() || !this.videoEl) return;
    const current = this.videoEl.currentTime;
    const duration = this.videoEl.duration || 0;

    // Update Label Waktu
    if (!this.isScrubbing) {
      if (this.timeCurrentEl) {
        this.timeCurrentEl.textContent = formatTime(current);
      }
      if (this.scrubberEl && duration > 0) {
        const percent = (current / duration) * 100;
        this.scrubberEl.value = percent.toFixed(2);
        if (this.scrubberProgressEl) {
          this.scrubberProgressEl.style.width = `${percent}%`;
        }
      }
    }

    // Render Subtitle
    this.updateSubtitleText(current);

    // Periksa AniSkip (Opening / Ending)
    this.checkAniSkip(current);
  }

  private onVideoDurationChange(): void {
    if (this.isClosed || !this.isOpen()) return;
    if (this.videoEl && this.timeDurationEl) {
      this.timeDurationEl.textContent = formatTime(this.videoEl.duration || 0);
    }
  }

  private onVideoLoadedMetadata(): void {
    if (this.isClosed || !this.isOpen()) return;
    if (this.videoEl && this.timeDurationEl) {
      this.timeDurationEl.textContent = formatTime(this.videoEl.duration || 0);
    }

    // Re-validate AniSkip intervals against actual video duration if available
    const dur = this.videoEl?.duration;
    if (dur && Number.isFinite(dur) && dur > 0 && this.currentOptions?.skipIntervals?.length) {
      const opRaw = this.currentOptions.skipIntervals.find((i) => i.type === 'op') || null;
      const edRaw = this.currentOptions.skipIntervals.find((i) => i.type === 'ed') || null;
      const validated = aniSkipService.validateSkipIntervals(
        {
          op: opRaw ? { startTime: opRaw.startTime, endTime: opRaw.endTime } : null,
          ed: edRaw ? { startTime: edRaw.startTime, endTime: edRaw.endTime } : null
        },
        dur
      );
      const nextIntervals: AniSkipInterval[] = [];
      if (validated?.op) nextIntervals.push({ type: 'op', startTime: validated.op.startTime, endTime: validated.op.endTime });
      if (validated?.ed) nextIntervals.push({ type: 'ed', startTime: validated.ed.startTime, endTime: validated.ed.endTime });
      this.currentOptions.skipIntervals = nextIntervals;
    }

    // Periksa apakah ada riwayat tontonan untuk melanjutkan (Resume Playback)
    this.handleResumePlayback();
  }

  private onVideoEnded(): void {
    if (this.isClosed || !this.isOpen()) return;
    this.saveCurrentProgress();
    filmSeriesService.closeActiveSessions();
    if (this.currentOptions?.hasNextEpisode && this.currentOptions.onNextEpisode) {
      this.showToast('Memutar episode berikutnya...');
      setTimeout(() => {
        if (!this.isClosed && this.isOpen()) {
          this.currentOptions?.onNextEpisode?.();
        }
      }, 1500);
    }
  }

  private onVideoError(e: Event): void {
    if (this.isClosed || !this.isOpen()) return;
    console.error('Terjadi kesalahan pada elemen video:', e);
    this.showErrorOverlay('Gagal Memuat Video', 'Server siaran tidak merespons atau sedang sibuk. Silakan ganti server atau tutup pemutar.');
  }

  private updatePlayPauseIcon(isPlaying: boolean): void {
    const bottomPlayIcon = document.getElementById('icon-bottom-play');
    const bottomPauseIcon = document.getElementById('icon-bottom-pause');
    if (isPlaying) {
      this.playIconEl?.classList.add('hidden');
      this.pauseIconEl?.classList.remove('hidden');
      bottomPlayIcon?.classList.add('hidden');
      bottomPauseIcon?.classList.remove('hidden');
    } else {
      this.playIconEl?.classList.remove('hidden');
      this.pauseIconEl?.classList.add('hidden');
      bottomPlayIcon?.classList.remove('hidden');
      bottomPauseIcon?.classList.add('hidden');
    }
  }

  // ==========================================
  // AniSkip Logic
  // ==========================================

  private checkAniSkip(currentTime: number): void {
    const intervals = this.currentOptions?.skipIntervals;
    if (!intervals || intervals.length === 0) {
      this.aniskipBtnEl?.classList.add('hidden');
      return;
    }

    const opInv = intervals.find((i) => i.type === 'op');
    const edInv = intervals.find((i) => i.type === 'ed');
    if (opInv && currentTime < opInv.startTime - 2) {
      this.hasAutoSkippedOp = false;
    }
    if (edInv && currentTime < edInv.startTime - 2) {
      this.hasAutoSkippedEd = false;
    }

    const currentInterval = intervals.find(
      (inv) => currentTime >= inv.startTime && currentTime < inv.endTime
    );

    if (currentInterval) {
      const alreadyAutoSkipped = currentInterval.type === 'op' ? this.hasAutoSkippedOp : this.hasAutoSkippedEd;
      if (this.autoAniSkipEnabled && !alreadyAutoSkipped) {
        if (currentInterval.type === 'op') this.hasAutoSkippedOp = true;
        else this.hasAutoSkippedEd = true;
        if (this.videoEl) {
          const dur = this.videoEl.duration;
          let target = currentInterval.endTime + 0.2;
          if (dur && Number.isFinite(dur) && dur > 10) {
            target = Math.min(target, dur - 1);
          }
          this.videoEl.currentTime = target;
          this.aniskipBtnEl?.classList.add('hidden');
          this.showToast(currentInterval.type === 'op' ? 'Melewati Opening (AniSkip)' : 'Melewati Ending (AniSkip)');
        }
      } else {
        // Tampilkan tombol mengambang AniSkip
        if (this.aniskipBtnEl) {
          const label = currentInterval.type === 'op' ? 'Lewati Intro (AniSkip) \u2192' : 'Lewati Ending (AniSkip) \u2192';
          this.aniskipBtnEl.textContent = label;
          this.aniskipBtnEl.classList.remove('hidden');
        }
      }
    } else {
      this.aniskipBtnEl?.classList.add('hidden');
    }
  }

  private triggerAniSkipManual(): void {
    if (!this.videoEl || !this.currentOptions?.skipIntervals) return;
    const current = this.videoEl.currentTime;
    const currentInterval = this.currentOptions.skipIntervals.find(
      (inv) => current >= inv.startTime && current < inv.endTime
    );

    if (currentInterval) {
      this.videoEl.currentTime = currentInterval.endTime + 0.2;
      this.aniskipBtnEl?.classList.add('hidden');
      this.showToast('Melewati segmen (AniSkip)');
    }
  }

  // ==========================================
  // Resume Playback & History Storage
  // ==========================================

  private handleResumePlayback(): void {
    if (!this.videoEl || !this.currentOptions?.episodeUrl) return;

    const saved = historyStorage.getProgress(this.currentOptions.episodeUrl);
    if (saved && saved.currentTime > 10 && !saved.completed) {
      const maxSeek = (this.videoEl.duration || 0) - 15;
      if (maxSeek > 0 && saved.currentTime < maxSeek) {
        this.videoEl.currentTime = saved.currentTime;
        this.showToast(`Melanjutkan dari ${formatTime(saved.currentTime)}`);
      }
    }
  }

  private saveCurrentProgress(): void {
    if (!this.videoEl || !this.currentOptions?.episodeUrl) return;

    const currentTime = this.videoEl.currentTime || 0;
    const duration = this.videoEl.duration || 0;
    if (duration <= 0) return;

    historyStorage.saveProgress({
      episodeUrl: this.currentOptions.episodeUrl,
      animeSlug: this.currentOptions.animeSlug || 'unknown',
      animeTitle: this.currentOptions.title || 'Video',
      episodeTitle: this.currentOptions.subtitle || 'Episode',
      currentTime,
      duration,
      poster: this.currentOptions.poster,
      source: this.currentOptions.source,
    });
  }

  private startHistoryTimer(): void {
    this.stopHistoryTimer();
    this.historySaveInterval = window.setInterval(() => {
      this.saveCurrentProgress();
    }, 5000);
  }

  private stopHistoryTimer(): void {
    if (this.historySaveInterval !== null) {
      clearInterval(this.historySaveInterval);
      this.historySaveInterval = null;
    }
  }

  // ==========================================
  // Subtitle Management
  // ==========================================

  public async importSubtitleFile(file: File): Promise<void> {
    try {
      const text = await file.text();
      this.externalSubtitles = parseSubtitleText(text);
      this.activeSubtitleTrackId = 'external';
      this.showToast(`Subtitle dimuat: ${file.name}`);
    } catch (e) {
      console.error('Gagal membaca file subtitle:', e);
      this.showToast('Gagal memproses file subtitle.');
    }
  }

  public setSubtitleTrack(trackId: string): void {
    this.activeSubtitleTrackId = trackId;

    // Bersihkan track bawaan jika ada
    if (this.videoEl?.textTracks) {
      for (let i = 0; i < this.videoEl.textTracks.length; i++) {
        const track = this.videoEl.textTracks[i];
        track.mode = track.label === trackId ? 'showing' : 'disabled';
      }
    }

    if (trackId === 'off') {
      if (this.subtitleDisplayEl) this.subtitleDisplayEl.textContent = '';
      this.showToast('Subtitle Dinonaktifkan');
    } else {
      subtitleSettingsManager.applyToDisplay();
      if (trackId === 'external') {
        this.showToast('Subtitle Eksternal Aktif');
      } else {
        this.showToast(`Subtitle: ${trackId}`);
      }
    }
  }

  private updateSubtitleText(currentTime: number): void {
    if (!this.subtitleDisplayEl) return;

    if (this.activeSubtitleTrackId === 'external' && this.externalSubtitles.length > 0) {
      const text = getActiveSubtitleText(this.externalSubtitles, currentTime, this.subtitleOffsetSeconds);
      this.subtitleDisplayEl.textContent = text;
    } else if (this.activeSubtitleTrackId === 'off') {
      this.subtitleDisplayEl.textContent = '';
    }
  }

  private getAvailableSubtitleTracks(): SubtitleTrackItem[] {
    const list: SubtitleTrackItem[] = [];

    if (this.externalSubtitles.length > 0) {
      list.push({ id: 'external', label: 'File Subtitle Eksternal' });
    }

    if (this.videoEl?.textTracks) {
      for (let i = 0; i < this.videoEl.textTracks.length; i++) {
        const track = this.videoEl.textTracks[i];
        list.push({
          id: track.label || `track-${i}`,
          label: track.label || `Track ${i + 1}`,
        });
      }
    }

    return list;
  }

  // ==========================================
  // HLS Stream Info Helpers
  // ==========================================

  private getHlsQualityLevels(): QualityLevel[] {
    if (!this.hls || !this.hls.levels) return [];
    return this.hls.levels.map((lvl: Level, index: number) => ({
      index,
      height: lvl.height || 0,
      bitrate: lvl.bitrate,
      label: lvl.name || `${lvl.height}p`,
    }));
  }

  private setHlsQuality(levelIndex: number): void {
    if (!this.hls) return;
    this.hls.currentLevel = levelIndex;
    if (levelIndex === -1) {
      this.showToast('Kualitas diatur ke Otomatis');
    } else if (this.hls.levels[levelIndex]) {
      this.showToast(`Kualitas: ${this.hls.levels[levelIndex].height}p`);
    }
  }

  private getHlsAudioTracks(): AudioTrackItem[] {
    if (!this.hls || !this.hls.audioTracks) return [];
    return this.hls.audioTracks.map((track, index: number) => ({
      index,
      name: track.name || track.lang || `Audio ${index + 1}`,
      lang: track.lang,
    }));
  }

  // ==========================================
  // Toast Notification Helper
  // ==========================================

  private showToast(message: string): void {
    if (!this.toastContainerEl) {
      this.toastContainerEl = document.getElementById('toast-container');
      if (!this.toastContainerEl) return;
    }

    const toast = document.createElement('div');
    toast.className = 'toast-message';
    toast.textContent = message;
    toast.style.cssText = `
      background: rgba(24, 24, 24, 0.94);
      backdrop-filter: blur(8px);
      -webkit-backdrop-filter: blur(8px);
      border: 1px solid rgba(255, 255, 255, 0.2);
      color: #ffffff;
      padding: 10px 18px;
      border-radius: 9999px;
      font-size: 13px;
      font-weight: 600;
      box-shadow: 0 4px 14px rgba(0, 0, 0, 0.6);
      margin-bottom: 10px;
      animation: fadeInToast 0.2s ease-out;
    `;

    this.toastContainerEl.appendChild(toast);

    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.3s ease';
      setTimeout(() => {
        if (toast.parentNode) toast.parentNode.removeChild(toast);
      }, 300);
    }, 2200);
  }
}

// Export singleton instance dan kelas
export const mobilePlayer = new MobilePlayer();
