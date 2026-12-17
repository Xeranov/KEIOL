/**
 * Core Video Player Engine
 * Handles media loading, adaptive streaming (Direct / Transmux / Transcode),
 * speed control up to 4x, pitch preservation, and audio/subtitle tracks.
 */
const SERVER_AFFINITY_KEY = 'keiol_server_affinity_v1';

class ServerAffinityTracker {
  static _readStore() {
    try {
      const raw = localStorage.getItem(SERVER_AFFINITY_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  }

  static _writeStore(store) {
    try {
      localStorage.setItem(SERVER_AFFINITY_KEY, JSON.stringify(store));
    } catch {}
  }

  static normalizeProviderKey(serverNameOrHost) {
    if (!serverNameOrHost) return '';
    return String(serverNameOrHost)
      .toLowerCase()
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\b(1080p|720p|480p|360p|240p|fullhd|hd|sd)\b/g, ' ')
      .replace(/[^a-z0-9.]+/g, ' ')
      .trim();
  }

  static makeKey(source, serverNameOrHost) {
    const provider = this.normalizeProviderKey(serverNameOrHost);
    if (!provider) return '';
    return `${(source || 'anime').toLowerCase()}:${provider}`;
  }

  static getEntry(source, serverNameOrHost) {
    const key = this.makeKey(source, serverNameOrHost);
    if (!key) return null;
    const store = this._readStore();
    return store[key] || null;
  }

  static getScore(source, srv) {
    const label = typeof srv === 'string' ? srv : (srv?.host || srv?.name || '');
    const entry = this.getEntry(source, label);
    if (!entry) return 0;
    const switches = Number(entry.switches) || 0;
    const successes = Number(entry.successes) || 0;
    const failures = Number(entry.failures) || 0;
    return switches * 3 + successes * 2 - failures * 4;
  }

  static _update(source, serverNameOrHost, mutator) {
    const key = this.makeKey(source, serverNameOrHost);
    if (!key) return;
    const store = this._readStore();
    const cur = store[key] || { switches: 0, successes: 0, failures: 0, lastUsed: 0 };
    mutator(cur);
    cur.lastUsed = Date.now();
    store[key] = cur;
    this._writeStore(store);
  }

  static recordSwitch(source, serverNameOrHost) {
    this._update(source, serverNameOrHost, (e) => {
      e.switches = (e.switches || 0) + 1;
    });
  }

  static recordSuccess(source, serverNameOrHost) {
    this._update(source, serverNameOrHost, (e) => {
      e.successes = (e.successes || 0) + 1;
    });
  }

  static recordFailure(source, serverNameOrHost) {
    this._update(source, serverNameOrHost, (e) => {
      e.failures = (e.failures || 0) + 1;
    });
  }

  static rankServers(source, availableServers = [], excludeServerName = '') {
    if (!Array.isArray(availableServers) || availableServers.length === 0) return [];
    const normExclude = this.normalizeProviderKey(excludeServerName);
    const enriched = availableServers.map((srv, idx) => {
      const score = this.getScore(source, srv);
      const entry = this.getEntry(source, srv?.host || srv?.name || '');
      const isExcluded = Boolean(excludeServerName && (srv.name === excludeServerName || (normExclude && this.normalizeProviderKey(srv.host || srv.name) === normExclude && srv.name === excludeServerName)));
      return {
        srv,
        idx,
        score,
        lastUsed: entry?.lastUsed || 0,
        isExcluded
      };
    });

    const sorted = [...enriched].sort((a, b) => {
      if (a.isExcluded !== b.isExcluded) return a.isExcluded ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      if (b.lastUsed !== a.lastUsed) return b.lastUsed - a.lastUsed;
      return a.idx - b.idx;
    });

    const bestPositive = sorted.find(x => !x.isExcluded && x.score > 0);
    return sorted.map(x => ({
      ...x.srv,
      affinityScore: x.score,
      isRecommended: Boolean(bestPositive && x.idx === bestPositive.idx)
    }));
  }

  static pickPreferredServer(source, availableServers = [], explicitPref = '', prefQuality = '') {
    if (!Array.isArray(availableServers) || availableServers.length === 0) return null;
    if (explicitPref) {
      const normExplicit = explicitPref.toLowerCase();
      const matched = availableServers.find(s =>
        (s.host || s.name || '').toLowerCase().includes(normExplicit) &&
        (!prefQuality || (s.quality || '').toLowerCase() === prefQuality.toLowerCase() || s.quality === 'Auto')
      ) || availableServers.find(s =>
        (s.host || s.name || '').toLowerCase().includes(normExplicit)
      );
      if (matched && this.getScore(source, matched) >= -2) {
        return matched;
      }
    }

    const ranked = this.rankServers(source, availableServers);
    if (ranked.length > 0 && ranked[0].isRecommended && ranked[0].affinityScore >= 2) {
      if (prefQuality) {
        const sameProviderWithQual = ranked.find(s =>
          this.normalizeProviderKey(s.host || s.name) === this.normalizeProviderKey(ranked[0].host || ranked[0].name) &&
          (s.quality || '').toLowerCase() === prefQuality.toLowerCase()
        );
        if (sameProviderWithQual) return sameProviderWithQual;
      }
      return ranked[0];
    }
    return null;
  }
}

window.ServerAffinityHelper = ServerAffinityTracker;

class VidPlayerCore {
  constructor() {
    this.video = document.getElementById('mainVideo');
    this.iframePlayer = document.getElementById('iframePlayer');
    this.serverPort = 0;
    this.currentFilePath = null;
    this.mediaInfo = null;

    // Playback state
    this.playbackMode = 'direct'; // 'direct' | 'transmux' | 'transcode'
    this.selectedAudioTrack = 0;
    this.selectedSubTrack = -1; // -1 = disabled
    this.isTransmuxSeeking = false;
    this.streamSeekOffset = 0; // Offset in seconds when streaming via FFmpeg
    this.originalSpeedBeforeBoost = 1.0;
    this.isBoostActive = false;
    this.wasPausedBeforeBoost = false;
    const savedSpeed = parseFloat(localStorage.getItem('keiol_pref_speed') || '1.0');
    this.normalPlaybackRate = isNaN(savedSpeed) ? 1.0 : savedSpeed;
    this.availableQualities = [];
    this.currentQuality = null;
    this.currentSkipIntervals = null;
    this.hlsInstance = null;

    // Volume & Audio Booster (up to 200%)
    this.currentVolume = 1.0;
    this.audioCtx = null;
    this.audioSourceNode = null;
    this.gainNode = null;

    // Brightness Booster (50% to 200%)
    const savedBrightness = parseFloat(localStorage.getItem('keiol_pref_brightness') || '1.0');
    this.brightness = isNaN(savedBrightness) ? 1.0 : Math.max(0.5, Math.min(2.0, savedBrightness));
    if (this.brightness !== 1.0) {
      this.video.style.filter = `brightness(${this.brightness})`;
    }

    // Ensure audio pitch is preserved when playing fast (up to 4x)
    if ('preservesPitch' in this.video) {
      this.video.preservesPitch = true;
    } else if ('mozPreservesPitch' in this.video) {
      this.video.mozPreservesPitch = true;
    } else if ('webkitPreservesPitch' in this.video) {
      this.video.webkitPreservesPitch = true;
    }

    this.initListeners();
    if (window.subtitleSettingsManager) {
      window.subtitleSettingsManager.applySettings();
    }
  }

  async init() {
    if (!this.iframePlayer) {
      this.iframePlayer = document.getElementById('iframePlayer');
    }
    if (window.electronAPI && typeof window.electronAPI.getServerPort === 'function') {
      try {
        this.serverPort = await window.electronAPI.getServerPort();
      } catch (e) {
        // Fallback port if server not running yet
      }
    }
    if (!this._beforeUnloadBound) {
      this._beforeUnloadBound = true;
      window.addEventListener('beforeunload', () => this.closeActiveRemoteSession());
    }
  }

  initListeners() {
    this.video.addEventListener('play', () => {
      window.dispatchEvent(new CustomEvent('player:statechange', { detail: { isPlaying: true } }));
    });

    this.video.addEventListener('pause', () => {
      window.dispatchEvent(new CustomEvent('player:statechange', { detail: { isPlaying: false } }));
    });

    this.video.addEventListener('timeupdate', () => {
      const currentTime = this.getCurrentTime();
      const duration = this.getDuration();
      window.dispatchEvent(new CustomEvent('player:timeupdate', {
        detail: { currentTime, duration, progress: duration > 0 ? (currentTime / duration) : 0 }
      }));
    });

    this.video.addEventListener('progress', () => {
      this.updateBufferedRanges();
    });

    this.video.addEventListener('waiting', () => {
      window.dispatchEvent(new CustomEvent('player:buffering', { detail: { isBuffering: true } }));
    });

    this.video.addEventListener('canplay', () => {
      window.dispatchEvent(new CustomEvent('player:buffering', { detail: { isBuffering: false } }));
    });

    this.video.addEventListener('loadedmetadata', () => {
      if (this.video.duration && isFinite(this.video.duration) && this.video.duration > 0) {
        if (!this.mediaInfo || !this.mediaInfo.duration || this.mediaInfo.duration <= 0) {
          if (this.mediaInfo) this.mediaInfo.duration = Math.round(this.video.duration);
        }
        window.dispatchEvent(new CustomEvent('player:timeupdate', {
          detail: {
            currentTime: this.getCurrentTime(),
            duration: this.getDuration(),
            progress: this.getDuration() > 0 ? (this.getCurrentTime() / this.getDuration()) : 0
          }
        }));
      }
      if (this.currentSkipIntervals && this.video.duration > 0) {
        const validated = this.validateSkipIntervals(this.currentSkipIntervals, this.video.duration);
        if (JSON.stringify(validated) !== JSON.stringify(this.currentSkipIntervals)) {
          this.currentSkipIntervals = validated;
          window.dispatchEvent(new CustomEvent('player:skipintervals', { detail: this.currentSkipIntervals }));
        }
      }
    });

    this.video.addEventListener('ratechange', () => {
      if (!this.isBoostActive) {
        this.normalPlaybackRate = this.video.playbackRate;
      }
      window.dispatchEvent(new CustomEvent('player:ratechange', {
        detail: { rate: this.video.playbackRate, isBoost: this.isBoostActive }
      }));
    });

    this.video.addEventListener('volumechange', () => {
      window.dispatchEvent(new CustomEvent('player:volumechange', {
        detail: { volume: this.getVolume(), muted: this.video.muted }
      }));
    });

    this.video.addEventListener('ended', () => {
      this.closeActiveRemoteSession();
      window.dispatchEvent(new CustomEvent('player:ended'));
    });

    this.video.addEventListener('error', (e) => {
      console.error('Video error encountered:', e);
      // If direct play fails, automatically attempt fallback to fast transmux
      if (this.playbackMode === 'direct' && this.currentFilePath) {
        console.warn('Direct play failed, falling back to transmux stream...');
        this.setPlaybackMode('transmux');
        this.reloadStreamAt(this.getCurrentTime());
      } else if (this.playbackMode === 'transmux' && this.currentFilePath) {
        console.warn('Transmux failed, falling back to full transcode stream...');
        this.setPlaybackMode('transcode');
        this.reloadStreamAt(this.getCurrentTime());
      } else {
        const err = this.video.error;
        let codeName = 'MEDIA_ERR_UNKNOWN (0)';
        let codeNum = 0;
        let detailMsg = 'Format atau codec media tidak dapat diputar langsung.';
        if (err) {
          codeNum = err.code;
          switch (err.code) {
            case 1:
              codeName = 'MEDIA_ERR_ABORTED (1)';
              detailMsg = 'Pengambilan media dibatalkan oleh pengguna atau sistem.';
              break;
            case 2:
              codeName = 'MEDIA_ERR_NETWORK (2)';
              detailMsg = 'Terjadi kesalahan jaringan atau server streaming menolak akses (403/404).';
              break;
            case 3:
              codeName = 'MEDIA_ERR_DECODE (3)';
              detailMsg = 'Terjadi kesalahan decoding atau stream media korup.';
              break;
            case 4:
              codeName = 'MEDIA_ERR_SRC_NOT_SUPPORTED (4)';
              detailMsg = 'Format/sumber media tidak didukung, server menolak izin akses (403 Forbidden / Expired), atau codec tidak kompatibel.';
              break;
            default:
              codeName = `MEDIA_ERR_OTHER (${err.code})`;
              detailMsg = err.message || 'Terjadi kesalahan pada media player.';
          }
        }
        if (this.isSwitchingQuality) {
          console.warn('Mengabaikan modal error fatal saat proses rollback kualitas sedang berlangsung');
          return;
        }

        window.dispatchEvent(new CustomEvent('player:error', {
          detail: {
            message: detailMsg,
            code: codeNum,
            codeName: codeName,
            src: this.video.src
          }
        }));
      }
    });
  }

  /**
   * Load and probe media file
   */
  async loadFile(filePath) {
    this.closeActiveRemoteSession();
    this.currentFilePath = filePath;
    this.streamSeekOffset = 0;
    this.isTransmuxSeeking = false;

    window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: true } }));

    try {
      // Jika file berupa arsip (.rar, .zip, .7z), otomatis ekstrak dan putar video pertama
      if (window.electronAPI && typeof window.electronAPI.isArchive === 'function') {
        try {
          const isArc = await window.electronAPI.isArchive(filePath);
          if (isArc) {
            const rawName = filePath.split(/[\\/]/).pop();
            window.dispatchEvent(new CustomEvent('player:medialoaded', {
              detail: { fileName: `📦 Mengekstrak ${rawName}...`, mediaInfo: { duration: 0 }, playbackMode: 'direct' }
            }));

            const extractResult = await window.electronAPI.extractArchive(filePath, null, { deleteArchiveAfter: true });
            if (extractResult && extractResult.firstVideoPath) {
              filePath = extractResult.firstVideoPath;
              this.currentFilePath = filePath;
            } else {
              throw new Error('Tidak ditemukan file video (.mp4, .mkv) di dalam arsip batch.');
            }
          }
        } catch (arcErr) {
          console.warn('Gagal memeriksa/mengekstrak arsip:', arcErr);
        }
      }

      if (window.electronAPI) {
        this.mediaInfo = await window.electronAPI.probeFile(filePath);
        this.playbackMode = this.mediaInfo.playbackMode || 'direct';
      } else {
        this.mediaInfo = { duration: 0, playbackMode: 'direct', audioStreams: [], subtitleStreams: [] };
        this.playbackMode = 'direct';
      }

      this.selectedAudioTrack = 0;
      this.selectedSubTrack = -1;

      // Update UI title and badge
      const fileName = filePath.split(/[\\/]/).pop();
      window.dispatchEvent(new CustomEvent('player:medialoaded', {
        detail: { fileName, mediaInfo: this.mediaInfo, playbackMode: this.playbackMode }
      }));

      // Ensure iframe player is deactivated and main video is visible for local files
      if (this.iframePlayer) {
        this.iframePlayer.classList.add('hidden');
        this.iframePlayer.src = 'about:blank';
      }
      if (this.video) {
        this.video.classList.remove('hidden');
      }

      // Check chapter markers for Opening/Ending
      if (this.mediaInfo && Array.isArray(this.mediaInfo.chapters)) {
        const opChapter = this.mediaInfo.chapters.find(ch => /OP|Opening|Intro/i.test(ch.title));
        const edChapter = this.mediaInfo.chapters.find(ch => /ED|Ending/i.test(ch.title));
        if (opChapter || edChapter) {
          this.currentSkipIntervals = {
            op: opChapter ? { startTime: opChapter.startTime, endTime: opChapter.endTime } : null,
            ed: edChapter ? { startTime: edChapter.startTime, endTime: edChapter.endTime } : null
          };
        } else {
          this.currentSkipIntervals = null;
        }
      } else {
        this.currentSkipIntervals = null;
      }

      // Jika file lokal tidak memiliki chapter OP/ED, lookup ke AniSkip berdasarkan judul anime & episode
      if (!this.currentSkipIntervals && window.electronAPI && typeof window.electronAPI.getAnimeSkipTimes === 'function') {
        try {
          const rawBase = fileName.replace(/\.[^.]+$/, '');
          const stripped = rawBase
            .replace(/\[[^\]]+\]/g, ' ')
            .replace(/\([^\)]+\)/g, ' ')
            .replace(/\b(?:1080p|720p|480p|360p|2160p|x264|x265|hevc|web-dl|bdrip|bluray|10bit|aac|flac)\b/gi, ' ')
            .trim();

          const matchTitle = stripped.match(/^([^-–—_]+?)(?:\s*[-–—_]\s*|\s+[sS]\d+|\s+(?:Season|S)\s*\d+)/i);
          const cleanName = matchTitle ? matchTitle[1].trim() : stripped.replace(/[-–—_]\s*\d+.*$/, '').trim();

          let epNum = 1;
          if (typeof window.electronAPI.aniskipExtractEpisodeNumber === 'function') {
            epNum = await window.electronAPI.aniskipExtractEpisodeNumber(rawBase, cleanName);
          } else {
            epNum = this.extractEpisodeNumber(rawBase, cleanName);
          }

          if (cleanName) {
            const skipRes = await window.electronAPI.getAnimeSkipTimes(cleanName, epNum).catch(() => null);
            if (skipRes && skipRes.found) {
              const dur = this.mediaInfo?.duration || this.video?.duration || null;
              this.currentSkipIntervals = this.validateSkipIntervals({ op: skipRes.op, ed: skipRes.ed }, dur);
            }
          }
        } catch (e) {
          // Abaikan error AniSkip lookup untuk file lokal
        }
      }

      this.availableQualities = [];
      this.currentQuality = null;
      window.dispatchEvent(new CustomEvent('player:skipintervals', { detail: this.currentSkipIntervals }));

      // Set video source
      this.setupVideoSource(0);

      await this.video.play().catch(() => {
        // Autoplay policy or paused on start
      });

    } catch (err) {
      console.error('Failed to load file:', err);
      window.dispatchEvent(new CustomEvent('player:error', {
        detail: { message: `Gagal membaca file video: ${err.message}` }
      }));
    } finally {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
    }
  }

  setupVideoSource(seekSec = 0) {
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    const encodedPath = encodeURIComponent(this.currentFilePath);

    if (this.playbackMode === 'direct') {
      this.streamSeekOffset = 0;
      this.video.src = `http://127.0.0.1:${this.serverPort}/file?path=${encodedPath}`;
      if (seekSec > 0) {
        this.video.currentTime = seekSec;
      }
    } else {
      // Transmux or Transcode mode via FFmpeg stream
      this.streamSeekOffset = seekSec;
      const audioIdx = this.selectedAudioTrack;
      const mode = this.playbackMode;
      const url = `http://127.0.0.1:${this.serverPort}/stream?path=${encodedPath}&seek=${seekSec}&mode=${mode}&audio=${audioIdx}&t=${Date.now()}`;
      this.video.src = url;
    }

    this.video.playbackRate = this.normalPlaybackRate;
  }

  reloadStreamAt(seekSec) {
    const wasPlaying = !this.video.paused;
    this.setupVideoSource(seekSec);
    if (wasPlaying) {
      this.video.play().catch(() => {});
    }
  }

  getCurrentTime() {
    if (this.playbackMode === 'direct') {
      return this.video.currentTime;
    }
    return this.streamSeekOffset + this.video.currentTime;
  }

  getDuration() {
    if (this.mediaInfo && this.mediaInfo.duration > 0) {
      return this.mediaInfo.duration;
    }
    if (this.video && this.video.duration && isFinite(this.video.duration) && this.video.duration > 0) {
      return this.video.duration;
    }
    return 0;
  }

  seek(targetSeconds) {
    const maxDur = this.getDuration();
    const clamped = Math.max(0, Math.min(targetSeconds, maxDur));

    if (this.playbackMode === 'direct' || this.hlsInstance) {
      this.video.currentTime = clamped;
    } else {
      // Transmux / Transcode stream: request new stream starting from clamped timestamp
      this.reloadStreamAt(clamped);
    }
  }

  seekRelative(deltaSeconds) {
    this.seek(this.getCurrentTime() + deltaSeconds);
  }

  seekPercent(fraction) {
    const dur = this.getDuration();
    if (dur > 0) {
      this.seek(dur * fraction);
    }
  }

  togglePlayPause() {
    if (this.video.paused || this.video.ended) {
      this.video.play().catch(() => {});
      return true;
    } else {
      this.video.pause();
      return false;
    }
  }

  /**
   * Set permanent playback speed (0.25x up to 4.0x)
   */
  setPlaybackRate(speed) {
    const clamped = Math.max(0.25, Math.min(4.0, speed));
    this.normalPlaybackRate = clamped;
    if (!this.isBoostActive) {
      this.video.playbackRate = clamped;
    }
    return clamped;
  }

  adjustPlaybackRate(delta) {
    const newSpeed = Math.round((this.normalPlaybackRate + delta) * 100) / 100;
    return this.setPlaybackRate(newSpeed);
  }

  /**
   * Activate / Deactivate 2x Speed Boost (Hold Space or Hold Left Click)
   */
  setBoost2x(active) {
    if (this.isBoostActive === active) return;

    if (active) {
      this.isBoostActive = true;
      this.originalSpeedBeforeBoost = this.video.playbackRate || 1.0;
      this.wasPausedBeforeBoost = this.video.paused;
      this.video.playbackRate = 2.0;
      if (this.wasPausedBeforeBoost) {
        this.video.play().catch(() => {});
      }
      window.dispatchEvent(new CustomEvent('player:boost', { detail: { active: true, rate: 2.0 } }));
    } else {
      this.isBoostActive = false;
      this.video.playbackRate = this.originalSpeedBeforeBoost || 1.0;
      if (this.wasPausedBeforeBoost) {
        this.video.pause();
        this.wasPausedBeforeBoost = false;
      }
      window.dispatchEvent(new CustomEvent('player:boost', { detail: { active: false, rate: this.originalSpeedBeforeBoost || 1.0 } }));
    }
  }

  ensureAudioBooster() {
    if (this.audioCtx && this.gainNode) {
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
      return;
    }
    try {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextClass) return;
      this.audioCtx = new AudioContextClass();
      this.audioSourceNode = this.audioCtx.createMediaElementSource(this.video);
      this.gainNode = this.audioCtx.createGain();
      this.audioSourceNode.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
      if (this.audioCtx.state === 'suspended') {
        this.audioCtx.resume().catch(() => {});
      }
    } catch (err) {
      console.warn('[Player] Audio booster error:', err);
    }
  }

  setVolume(vol) {
    const clamped = Math.max(0, Math.min(2.0, Math.round(vol * 100) / 100));
    this.currentVolume = clamped;

    if (clamped > 1.0) {
      this.ensureAudioBooster();
      this.video.volume = 1.0;
      if (this.gainNode) {
        this.gainNode.gain.value = clamped;
      }
    } else {
      this.video.volume = clamped;
      if (this.gainNode) {
        this.gainNode.gain.value = 1.0;
      }
    }

    if (clamped > 0 && this.video.muted) {
      this.video.muted = false;
    }

    window.dispatchEvent(new CustomEvent('player:volumechange', {
      detail: { volume: clamped, muted: this.video.muted }
    }));
    return clamped;
  }

  getVolume() {
    return this.currentVolume !== undefined ? this.currentVolume : this.video.volume;
  }

  adjustVolume(delta) {
    return this.setVolume(this.getVolume() + delta);
  }

  toggleMute() {
    this.video.muted = !this.video.muted;
    window.dispatchEvent(new CustomEvent('player:volumechange', {
      detail: { volume: this.getVolume(), muted: this.video.muted }
    }));
    return this.video.muted;
  }

  /**
   * Brightness Booster (50% to 200%)
   */
  setBrightness(val) {
    const clamped = Math.max(0.5, Math.min(2.0, Math.round(val * 100) / 100));
    this.brightness = clamped;
    this.video.style.filter = `brightness(${clamped})`;
    try {
      localStorage.setItem('keiol_pref_brightness', clamped.toString());
    } catch (e) {}
    window.dispatchEvent(new CustomEvent('player:brightnesschange', {
      detail: { brightness: clamped }
    }));
    return clamped;
  }

  getBrightness() {
    return this.brightness !== undefined ? this.brightness : 1.0;
  }

  adjustBrightness(delta) {
    return this.setBrightness(this.getBrightness() + delta);
  }

  stepFrame(direction) {
    // 1 frame forward or backward (assumes ~30fps, 1/30 = 0.033s)
    if (!this.video.paused) {
      this.video.pause();
    }
    const frameTime = 1 / (this.mediaInfo?.video?.fps || 30);
    this.seekRelative(direction * frameTime);
  }

  selectAudioTrack(trackIndex) {
    this.selectedAudioTrack = trackIndex;
    if (this.playbackMode !== 'direct') {
      this.reloadStreamAt(this.getCurrentTime());
    }
  }

  async selectSubtitleTrack(subIndex) {
    this.selectedSubTrack = subIndex;
    const subContainer = document.getElementById('subtitleDisplay');
    const existingTrack = this.video.querySelector('track');
    if (existingTrack) existingTrack.remove();

    if (subIndex < 0) {
      subContainer.classList.add('hidden');
      subContainer.textContent = '';
      return;
    }

    // Load extracted WebVTT track from localhost media server
    const encodedPath = encodeURIComponent(this.currentFilePath);
    const subUrl = `http://127.0.0.1:${this.serverPort}/subtitle?path=${encodedPath}&track=${subIndex}`;

    const trackEl = document.createElement('track');
    trackEl.kind = 'subtitles';
    trackEl.label = `Track ${subIndex + 1}`;
    trackEl.srclang = 'id';
    trackEl.src = subUrl;
    trackEl.default = true;

    trackEl.addEventListener('cuechange', () => {
      const cue = trackEl.track.activeCues && trackEl.track.activeCues[0];
      this.renderSubtitleCue(subContainer, cue);
    });

    this.video.appendChild(trackEl);
    trackEl.track.mode = 'hidden'; // Custom rendering in subtitleDisplay overlay
  }

  loadExternalSubtitle(fileObj) {
    const url = URL.createObjectURL(fileObj);
    const subContainer = document.getElementById('subtitleDisplay');
    const existingTrack = this.video.querySelector('track');
    if (existingTrack) existingTrack.remove();

    const trackEl = document.createElement('track');
    trackEl.kind = 'subtitles';
    trackEl.label = fileObj.name;
    trackEl.src = url;
    trackEl.default = true;

    trackEl.addEventListener('cuechange', () => {
      const cue = trackEl.track.activeCues && trackEl.track.activeCues[0];
      this.renderSubtitleCue(subContainer, cue);
    });

    this.video.appendChild(trackEl);
    trackEl.track.mode = 'hidden';
  }

  async loadExternalSubtitleFromUrl(url, label = 'Bahasa Indonesia') {
    const existingTrack = this.video.querySelector('track');
    if (existingTrack) existingTrack.remove();

    const subContainer = document.getElementById('subtitleDisplay');

    try {
      const res = await fetch(url);
      const vttText = await res.text();
      const blob = new Blob([vttText], { type: 'text/vtt' });
      const blobUrl = URL.createObjectURL(blob);

      const trackEl = document.createElement('track');
      trackEl.kind = 'subtitles';
      trackEl.label = label;
      trackEl.srclang = 'id';
      trackEl.src = blobUrl;
      trackEl.default = true;

      trackEl.addEventListener('cuechange', () => {
        const cue = trackEl.track.activeCues && trackEl.track.activeCues[0];
        this.renderSubtitleCue(subContainer, cue);
      });

      this.video.appendChild(trackEl);
      trackEl.track.mode = 'hidden';
    } catch (err) {
      console.warn('Failed to load subtitle from URL:', err);
    }
  }

  renderSubtitleCue(subContainer, cue) {
    if (!subContainer) return;
    if (!cue) {
      subContainer.classList.add('hidden');
      subContainer.innerHTML = '';
      return;
    }

    subContainer.innerHTML = '';

    // Prefer native VTTCue DocumentFragment parsing if supported
    if (typeof cue.getCueAsHTML === 'function') {
      try {
        const frag = cue.getCueAsHTML();
        if (frag && frag.childNodes && frag.childNodes.length > 0) {
          const lineWrapper = document.createElement('span');
          lineWrapper.className = 'subtitle-line';
          lineWrapper.appendChild(frag);
          subContainer.appendChild(lineWrapper);
          subContainer.classList.remove('hidden');
          if (window.subtitleSettingsManager) window.subtitleSettingsManager.applySettings();
          return;
        }
      } catch (e) {
        console.warn('[Player] getCueAsHTML error:', e);
      }
    }

    // Fallback: Safe formatting of rich text tags (<i>, <b>, <u>, <em>, <strong>, <font color="...">)
    const formatted = this.formatSubtitleRichText(cue.text || '');
    const lines = formatted.split(/\r?\n|<br\s*\/?>/gi).filter(l => l.trim().length > 0);
    if (lines.length > 0) {
      subContainer.innerHTML = lines.map(line => `<span class="subtitle-line">${line}</span>`).join('<br>');
    } else {
      subContainer.innerHTML = `<span class="subtitle-line">${formatted}</span>`;
    }
    subContainer.classList.remove('hidden');
    if (window.subtitleSettingsManager) window.subtitleSettingsManager.applySettings();
  }

  formatSubtitleRichText(raw) {
    if (!raw) return '';
    // Escape HTML entities first to prevent unwanted injections
    let text = raw
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Unescape safe subtitle formatting tags (e.g. <i>, <b>, <u>, <em>, <font color="...">)
    text = text
      .replace(/&lt;(\/?(i|b|u|em|strong|s|strike|br))&gt;/gi, '<$1>')
      .replace(/&lt;font\s+color=["']?([^"'>&]+)["']?&gt;/gi, '<span style="color:$1">')
      .replace(/&lt;\/font&gt;/gi, '</span>')
      .replace(/&lt;c\.([a-zA-Z0-9_-]+)&gt;/gi, '<span class="$1">')
      .replace(/&lt;\/c&gt;/gi, '</span>');

    return text;
  }

  /**
   * Load and stream online video directly (e.g. Otakudesu direct MP4 stream)
   */
  async loadRemoteStream(streamUrl, options = {}) {
    this.closeActiveRemoteSession();
    this.currentFilePath = null;
    this.remoteStreamUrl = streamUrl;
    this.remoteStreamOptions = options;
    this.streamSeekOffset = 0;
    this.isTransmuxSeeking = false;
    this.playbackMode = 'direct';

    if (!this.serverPort && window.electronAPI && typeof window.electronAPI.getServerPort === 'function') {
      try {
        this.serverPort = await window.electronAPI.getServerPort();
      } catch (e) {}
    }

    window.dispatchEvent(new CustomEvent('player:loading', {
      detail: { isLoading: true, message: `Menghubungkan stream ${options.title || ''}...`.trim() }
    }));

    try {
      this.mediaInfo = {
        duration: 0,
        playbackMode: 'direct',
        audioStreams: [{ index: 0, title: 'Audio Stream', language: 'jpn' }],
        subtitleStreams: []
      };

      if (typeof options.duration === 'number' && options.duration > 0) {
        this.mediaInfo.duration = Math.round(options.duration);
      } else if (typeof options.runtime === 'number' && options.runtime > 0) {
        this.mediaInfo.duration = Math.round(options.runtime * 60);
      }

      this.selectedAudioTrack = 0;
      this.selectedSubTrack = -1;

      const title = options.title || 'Online Stream';
      this.availableQualities = options.availableQualities || [];
      this.currentQuality = options.currentQuality || (this.availableQualities.find(q => q.isDefault)?.quality || '720p');
      this.availableServers = options.availableServers || [];
      this.currentServer = options.currentServer || (this.availableServers.find(s => s.isDefault)?.name || '');

      // Redundant validation & non-blocking auto-fetch of skip intervals if animeTitle is provided
      if (options.skipIntervals) {
        this.currentSkipIntervals = this.validateSkipIntervals(options.skipIntervals);
      } else if (options.animeTitle && window.electronAPI && typeof window.electronAPI.getAnimeSkipTimes === 'function') {
        const epNum = this.extractEpisodeNumber(options.episodeTitle || options.title || '', options.animeTitle);
        window.electronAPI.getAnimeSkipTimes(options.animeTitle, epNum).then(skipRes => {
          if (skipRes && skipRes.found) {
            this.setSkipIntervals({ op: skipRes.op, ed: skipRes.ed });
          }
        }).catch(() => {});
        this.currentSkipIntervals = null;
      } else {
        this.currentSkipIntervals = null;
      }

      window.dispatchEvent(new CustomEvent('player:medialoaded', {
        detail: { fileName: title, mediaInfo: this.mediaInfo, playbackMode: 'direct' }
      }));

      window.dispatchEvent(new CustomEvent('player:skipintervals', { detail: this.currentSkipIntervals }));
      window.dispatchEvent(new CustomEvent('player:qualitiesupdated', {
        detail: {
          availableQualities: this.availableQualities,
          currentQuality: this.currentQuality
        }
      }));
      window.dispatchEvent(new CustomEvent('player:serversupdated', {
        detail: {
          availableServers: this.availableServers,
          currentServer: this.currentServer
        }
      }));

      // Cek apakah mode streaming adalah iframe embed (anime lawas seperti Death Note, Toradora, Clannad, dll.)
      let effectiveStreamUrl = streamUrl;
      let isIframeStream = options.streamType === 'iframe' ||
        (!streamUrl && options.embedUrl) ||
        (options.embedUrl && streamUrl === options.embedUrl);

      // Coba unwrap direct media (<video src> atau <source src>) dari embedUrl jika direct stream belum tersedia
      if (isIframeStream && options.source !== 'lk21' && (options.embedUrl || streamUrl)) {
        try {
          const unpacked = await this.resolveDirectMediaFromEmbed(options.embedUrl || streamUrl);
          if (unpacked) {
            effectiveStreamUrl = unpacked;
            isIframeStream = false;
          }
        } catch (e) {}
      }

      if (isIframeStream) {
        this.playbackMode = 'iframe';
        if (this.currentServer && this.remoteStreamOptions?.source) {
          ServerAffinityTracker.recordSuccess(this.remoteStreamOptions.source, this.currentServer);
        }
        if (this.video) {
          this.video.pause();
          this.video.removeAttribute('src');
          this.video.load();
          this.video.classList.add('hidden');
        }
        if (this.iframePlayer) {
          this.iframePlayer.classList.remove('hidden');
          this.iframePlayer.src = options.embedUrl || streamUrl;
        }
        window.dispatchEvent(new CustomEvent('player:medialoaded', {
          detail: { fileName: title, mediaInfo: this.mediaInfo, playbackMode: 'iframe' }
        }));
        return;
      } else {
        if (this.iframePlayer) {
          this.iframePlayer.classList.add('hidden');
          this.iframePlayer.src = 'about:blank';
        }
        if (this.video) {
          this.video.classList.remove('hidden');
        }
      }

      if (this.hlsInstance) {
        this.hlsInstance.destroy();
        this.hlsInstance = null;
      }

      // Cek apakah stream utama merupakan MKV, HLS (.m3u8 / master.txt), atau memerlukan remux
      const isMkv = options.isMkv || /\.mkv/i.test(effectiveStreamUrl);
      const isHls = options.isHls || options.streamType === 'hls' || /(?:\.m3u8|\/(?:master|playlist|index)\.txt(?:$|\?))/i.test(effectiveStreamUrl);

      if (isHls && window.Hls && window.Hls.isSupported()) {
        const hls = new window.Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 90,
          fragLoadingTimeOut: 30000,
          manifestLoadingTimeOut: 30000,
          levelLoadingTimeOut: 30000,
          fragLoadingMaxRetry: 6,
          manifestLoadingMaxRetry: 6,
          levelLoadingMaxRetry: 6
        });
        this.hlsInstance = hls;

        hls.loadSource(effectiveStreamUrl);
        hls.attachMedia(this.video);

        hls.on(window.Hls.Events.MANIFEST_PARSED, (event, data) => {
          if (data && data.levels && data.levels.length > 0) {
            let maxLevelIdx = 0;
            let maxHeight = 0;
            const qualities = data.levels.map((lvl, idx) => {
              const parsedNameHeight = (lvl.name && parseInt(lvl.name, 10)) ||
                (lvl.attrs?.NAME && parseInt(lvl.attrs.NAME, 10)) || 0;
              const height = lvl.height || parsedNameHeight || (lvl.bitrate > 2000000 ? 720 : (lvl.bitrate > 1000000 ? 480 : 360));
              if (height > maxHeight) {
                maxHeight = height;
                maxLevelIdx = idx;
              }
              const label = height >= 2160 ? `${height}p 4K UHD` : (height >= 1080 ? `${height}p Full HD` : (height >= 720 ? `${height}p HD` : `${height}p`));
              return {
                quality: `${height}p`,
                label,
                levelIndex: idx,
                bitrate: lvl.bitrate
              };
            });

            // Add Auto (adaptive) option
            const allQualities = [
              ...qualities,
              {
                quality: 'Auto',
                label: 'Otomatis (Auto)',
                levelIndex: -1,
                isAuto: true
              }
            ];

            // Autoplay preferred or highest resolution
            const prefQual = this.remoteStreamOptions?.preferredQuality;
            let chosenIdx = maxLevelIdx;
            if (prefQual) {
              const prefIdx = qualities.findIndex(q => q.quality.toLowerCase() === String(prefQual).toLowerCase());
              if (prefIdx !== -1) chosenIdx = prefIdx;
            }
            hls.currentLevel = chosenIdx;
            if (qualities[chosenIdx]) {
              qualities[chosenIdx].isDefault = true;
            }

            this.availableQualities = allQualities;
            this.currentQuality = qualities[chosenIdx]?.quality || `${maxHeight}p`;

            window.dispatchEvent(new CustomEvent('player:qualitiesupdated', {
              detail: {
                availableQualities: this.availableQualities,
                currentQuality: this.currentQuality
              }
            }));
            window.dispatchEvent(new CustomEvent('player:qualitychanged', {
              detail: { quality: this.currentQuality }
            }));
          }

          if (options.startTime && options.startTime > 0) {
            this.video.currentTime = options.startTime;
          }
          if (this.currentServer && options.source) {
            ServerAffinityTracker.recordSuccess(options.source, this.currentServer);
          }
          this.video.playbackRate = this.normalPlaybackRate;
          this.video.play().catch(() => {});
        });

        hls.on(window.Hls.Events.LEVEL_LOADED, (event, data) => {
          if (data.details && data.details.totalduration > 0) {
            this.mediaInfo.duration = Math.round(data.details.totalduration);
            window.dispatchEvent(new CustomEvent('player:timeupdate', {
              detail: {
                currentTime: this.getCurrentTime(),
                duration: this.mediaInfo.duration,
                progress: this.mediaInfo.duration > 0 ? (this.getCurrentTime() / this.mediaInfo.duration) : 0
              }
            }));
          }
        });

        hls.on(window.Hls.Events.ERROR, (event, data) => {
          if (data.fatal) {
            switch (data.type) {
              case window.Hls.ErrorTypes.NETWORK_ERROR:
                console.warn('[Hls] Fatal network error, recovering...', data);
                hls.startLoad();
                break;
              case window.Hls.ErrorTypes.MEDIA_ERROR:
                console.warn('[Hls] Fatal media error, recovering...', data);
                hls.recoverMediaError();
                break;
              default:
                console.error('[Hls] Unrecoverable fatal error:', data);
                hls.destroy();
                this.hlsInstance = null;
                window.dispatchEvent(new CustomEvent('player:error', {
                  detail: {
                    message: `Stream HLS dari server ${this.currentServer || 'utama'} gagal diputar (${data?.details || 'fatal error'}).`,
                    codeName: `HLS_FATAL_${data?.details || 'ERROR'}`
                  }
                }));
                break;
            }
          } else if (data.details === window.Hls?.ErrorDetails?.BUFFER_STALLED_ERROR) {
            console.warn('[Hls] Buffer stalled, resuming startLoad()...');
            hls.startLoad();
          }
        });
      } else {
        const requiresRemux = isMkv;
        const initialSrc = requiresRemux
          ? `http://127.0.0.1:${this.serverPort}/stream?path=${encodeURIComponent(effectiveStreamUrl)}&mode=transmux&audio=0`
          : effectiveStreamUrl;

        this.video.src = initialSrc;
        this.video.playbackRate = this.normalPlaybackRate;

        const recordRemoteOk = () => {
          if (this.currentServer && this.remoteStreamOptions?.source) {
            ServerAffinityTracker.recordSuccess(this.remoteStreamOptions.source, this.currentServer);
          }
        };
        this.video.addEventListener('loadeddata', recordRemoteOk, { once: true });

        if (options.startTime && options.startTime > 0) {
          const seekTarget = options.startTime;
          const applySeek = () => {
            try {
              this.video.currentTime = Math.min(seekTarget, this.video.duration || seekTarget);
            } catch (e) {}
          };
          if (this.video.readyState >= 1) {
            applySeek();
          } else {
            this.video.addEventListener('loadedmetadata', applySeek, { once: true });
          }
        }

        await this.video.play().catch(() => {});
      }
    } catch (err) {
      console.error('Failed to load remote stream:', err);
      window.dispatchEvent(new CustomEvent('player:error', {
        detail: {
          message: `Gagal memuat streaming video: ${err.message}`,
          codeName: 'STREAM_LOAD_ERROR'
        }
      }));
    } finally {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
    }
  }

  setSkipIntervals(intervals) {
    this.currentSkipIntervals = this.validateSkipIntervals(intervals, this.video?.duration || null);
    window.dispatchEvent(new CustomEvent('player:skipintervals', { detail: this.currentSkipIntervals }));
  }

  getSkipIntervals() {
    if (!this.currentSkipIntervals) return null;
    return this.validateSkipIntervals(this.currentSkipIntervals, this.video?.duration || this.mediaInfo?.duration || null);
  }

  /**
   * Redundant Validation System for Anime Skip Intervals
   * Validates intervals against sensible OP/ED duration bounds (~80-100s, 30s-130s),
   * start time bounds, non-overlap, and actual video duration.
   */
  validateSkipIntervals(intervals, videoDuration = null) {
    if (!intervals || typeof intervals !== 'object') return null;

    const validDuration = (typeof videoDuration === 'number' && !isNaN(videoDuration) && videoDuration > 0)
      ? videoDuration
      : null;

    let validOp = null;
    let validEd = null;

    // Validate Opening (OP)
    if (intervals.op && typeof intervals.op.startTime === 'number' && typeof intervals.op.endTime === 'number') {
      const start = Math.max(0, intervals.op.startTime);
      const end = intervals.op.endTime;
      const duration = end - start;

      const isSensibleDuration = duration >= 20 && duration <= 185;
      const isSensibleStart = start >= 0 && start <= 720;
      const fitsVideo = !validDuration || (end <= (validDuration - 5) && duration < (validDuration * 0.6));

      if (isSensibleDuration && isSensibleStart && fitsVideo) {
        const effectiveEnd = validDuration ? Math.min(end, validDuration - 2) : end;
        validOp = {
          startTime: Math.round(start * 10) / 10,
          endTime: Math.round(effectiveEnd * 10) / 10
        };
      }
    }

    // Validate Ending (ED)
    if (intervals.ed && typeof intervals.ed.startTime === 'number' && typeof intervals.ed.endTime === 'number') {
      const start = Math.max(0, intervals.ed.startTime);
      const end = intervals.ed.endTime;
      const duration = end - start;

      const isSensibleDuration = duration >= 20 && duration <= 185;
      const fitsVideo = !validDuration || (start >= (validDuration * 0.35) && start < validDuration);

      if (isSensibleDuration && fitsVideo) {
        if (!validOp || start >= validOp.endTime) {
          const effectiveEnd = validDuration ? Math.min(end, validDuration - 1) : end;
          if (effectiveEnd > start) {
            validEd = {
              startTime: Math.round(start * 10) / 10,
              endTime: Math.round(effectiveEnd * 10) / 10
            };
          }
        }
      }
    }

    if (!validOp && !validEd) return null;
    return { op: validOp, ed: validEd };
  }

  /**
   * Resolves episode number from string, stripping known animeTitle first
   * so anime with numbers (e.g. Mob Psycho 100, 86, Steins;Gate 0) do not collide.
   */
  extractEpisodeNumber(rawString, animeTitle = '') {
    if (!rawString) return 1;

    let target = rawString;
    if (animeTitle) {
      const cleanAnime = animeTitle
        .replace(/\[[^\]]*\]/g, '')
        .replace(/Subtitle\s+Indonesia/gi, '')
        .replace(/Sub\s+Indo/gi, '')
        .replace(/\b(?:BD|Batch|OVA|Movie|Special|TAMAT|Complete|End)\b/gi, '')
        .replace(/Season\s+\d+/gi, '')
        .replace(/S\d+/gi, '')
        .trim();
      if (cleanAnime) {
        const escaped = cleanAnime.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        target = target.replace(new RegExp(escaped, 'gi'), ' ');
      }
    }

    target = target.replace(/\((?:Episode|Eps?\.?)\s*\d+\s*[–—\-]\s*\d+\)/gi, '');
    target = target.replace(/\[[^\]]*\]/g, ' ');
    target = target.replace(/\((?:1080p|720p|480p|360p|x264|x265|hevc|bdrip)[^)]*\)/gi, ' ');
    target = target.replace(/\b(?:1080p|720p|480p|360p|2160p|x264|x265|hevc|10bit|aac|flac)\b/gi, ' ');

    const explicitMatch = target.match(/(?:Episode|Eps?\.?|Ep\.?)\s*(\d{1,4})/i);
    if (explicitMatch) return parseInt(explicitMatch[1], 10);

    const seMatch = target.match(/[sS]\d+[eE](\d{1,4})/i);
    if (seMatch) return parseInt(seMatch[1], 10);

    const eMatch = target.match(/(?:^|[\s_–—\-])[eE](\d{1,4})(?:[\s_–—\.]|$)/i);
    if (eMatch) return parseInt(eMatch[1], 10);

    const dashMatches = [...target.matchAll(/[-–—_]\s*(\d{1,4})(?:v\d)?(?=[\s_–—\.]|\.mkv|\.mp4|$)/gi)];
    if (dashMatches.length > 0) {
      const lastMatch = dashMatches[dashMatches.length - 1];
      const num = parseInt(lastMatch[1], 10);
      if (num >= 0 && num !== 1080 && num !== 720 && num !== 480 && num !== 360 && num !== 2160) {
        return num;
      }
    }

    const trailingMatch = target.match(/\s+(\d{1,4})\s*(?:\.[a-z0-9]+)?$/i);
    if (trailingMatch) return parseInt(trailingMatch[1], 10);

    const genericMatches = target.match(/\b(\d{1,4})\b/g);
    if (genericMatches) {
      for (let i = genericMatches.length - 1; i >= 0; i--) {
        const val = parseInt(genericMatches[i], 10);
        if (val >= 0 && val < 2000 && val !== 1080 && val !== 720 && val !== 480 && val !== 360) {
          return val;
        }
      }
    }

    return 1;
  }

  /**
   * Helper untuk meng-unwrap direct media URL (<video src> atau <source src>) dari embed iframe
   */
  async resolveDirectMediaFromEmbed(embedUrl) {
    if (!embedUrl) return null;
    if (window.electronAPI && typeof window.electronAPI.otakudesuResolveStreamUrl === 'function') {
      try {
        const resolved = await window.electronAPI.otakudesuResolveStreamUrl(embedUrl);
        if (resolved) return resolved;
      } catch (e) {}
    }
    return null;
  }

  async switchQuality(newStreamUrl, qualityLabel, qualityObj = null) {
    if (!qualityLabel) return;

    const qObj = qualityObj || (this.availableQualities || []).find(q => q.quality === qualityLabel);

    // If native HLS.js is active and this quality maps to an HLS level index, switch level directly!
    if (this.hlsInstance && qObj && typeof qObj.levelIndex === 'number') {
      this.hlsInstance.currentLevel = qObj.levelIndex;
      this.currentQuality = qualityLabel;
      if (this.remoteStreamOptions && (this.remoteStreamOptions.source === 'otakudesu' || this.remoteStreamOptions.source === 'anichin')) {
        try { localStorage.setItem('keiol_pref_anime_quality', qualityLabel); } catch (e) {}
      }
      window.dispatchEvent(new CustomEvent('player:qualitychanged', {
        detail: { quality: qualityLabel }
      }));
      window.dispatchEvent(new CustomEvent('player:qualitiesupdated', {
        detail: { availableQualities: this.availableQualities, currentQuality: this.currentQuality }
      }));
      return;
    }

    let resolvedUrl = newStreamUrl;
    let resolvedStreamType = qObj?.streamType || null;
    let resolvedIsMkv = qObj?.isMkv || false;

    // Lazy resolution for Otakudesu mirror qualities that were deferred to avoid slow episode startup
    if (!resolvedUrl && qObj?.mirrorPayload && window.electronAPI && typeof window.electronAPI.otakudesuResolveMirrorServer === 'function') {
      window.dispatchEvent(new CustomEvent('player:loading', {
        detail: { isLoading: true, message: `Menyiapkan resolusi ${qualityLabel}...` }
      }));
      try {
        const resolved = await window.electronAPI.otakudesuResolveMirrorServer(qObj.mirrorPayload);
        if (resolved && resolved.streamUrl) {
          resolvedUrl = resolved.streamUrl;
          resolvedStreamType = resolved.streamType;
          resolvedIsMkv = Boolean(resolved.isMkv);
          qObj.streamUrl = resolvedUrl;
          qObj.streamType = resolvedStreamType;
          qObj.isMkv = resolvedIsMkv;
        }
      } catch (err) {
        window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
        window.dispatchEvent(new CustomEvent('player:toast', {
          detail: { message: `Resolusi ${qualityLabel} tidak tersedia (${err.message})` }
        }));
        return;
      }
    }

    if (!resolvedUrl || resolvedUrl === this.remoteStreamUrl) {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
      return;
    }

    if (this.remoteStreamOptions && (this.remoteStreamOptions.source === 'otakudesu' || this.remoteStreamOptions.source === 'anichin')) {
      try { localStorage.setItem('keiol_pref_anime_quality', qualityLabel); } catch (e) {}
    }

    const savedTime = this.getCurrentTime ? this.getCurrentTime() : (this.video ? this.video.currentTime : 0);
    const wasPlaying = this.video ? !this.video.paused : false;
    const previousSrc = this.video ? this.video.src : null;
    const previousRemoteUrl = this.remoteStreamUrl;
    const previousQuality = this.currentQuality;

    if (!this.serverPort && window.electronAPI && typeof window.electronAPI.getServerPort === 'function') {
      try {
        this.serverPort = await window.electronAPI.getServerPort();
      } catch (e) {}
    }
    this.isSwitchingQuality = true;

    window.dispatchEvent(new CustomEvent('player:loading', {
      detail: { isLoading: true, message: `Beralih ke kualitas ${qualityLabel}...` }
    }));

    // Destroy existing HLS.js instance cleanly before switching to another stream URL
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }

    // Jika resolusi yang dipilih berupa iframe embed atau HLS (.m3u8), gunakan loadRemoteStream agar ditangani iframe / Hls.js dengan benar
    const isIframeTarget = resolvedStreamType === 'iframe' || resolvedUrl.includes('/dstream/') || resolvedUrl.includes('/embed/');
    const isHlsTarget = resolvedStreamType === 'hls' || /(?:\.m3u8|\/(?:master|playlist|index)\.txt(?:$|\?))/i.test(resolvedUrl);
    if (isIframeTarget || isHlsTarget) {
      this.isSwitchingQuality = false;
      return this.loadRemoteStream(resolvedUrl, {
        ...this.remoteStreamOptions,
        streamType: isIframeTarget ? 'iframe' : 'hls',
        embedUrl: isIframeTarget ? resolvedUrl : this.remoteStreamOptions?.embedUrl,
        availableQualities: this.availableQualities,
        currentQuality: qualityLabel,
        availableServers: this.availableServers,
        currentServer: this.currentServer,
        startTime: savedTime
      });
    }

    // Cek apakah resolusi yang dipilih berupa format MKV yang memerlukan remux FFmpeg
    const isMkv = resolvedIsMkv || /\.mkv/i.test(resolvedUrl);
    const targetUrl = isMkv
      ? `http://127.0.0.1:${this.serverPort}/stream?path=${encodeURIComponent(resolvedUrl)}&mode=transmux&audio=0`
      : resolvedUrl;

    try {
      this.remoteStreamUrl = resolvedUrl;
      this.currentQuality = qualityLabel;
      if (this.remoteStreamOptions) {
        this.remoteStreamOptions.currentQuality = qualityLabel;
      }

      // Handler pembatalan/rollback aman jika stream kualitas baru gagal dimuat (misal 403 atau offline)
      const onSwitchError = (e) => {
        this.video.removeEventListener('loadedmetadata', restoreTimeHandler);
        console.warn(`Gagal memuat kualitas ${qualityLabel}, mengembalikan ke ${previousQuality}...`);
        if (previousSrc) {
          this.remoteStreamUrl = previousRemoteUrl;
          this.currentQuality = previousQuality;
          this.video.src = previousSrc;
          this.video.currentTime = savedTime;
          if (wasPlaying) this.video.play().catch(() => {});
        }
        setTimeout(() => {
          this.isSwitchingQuality = false;
        }, 300);
        window.dispatchEvent(new CustomEvent('player:toast', {
          detail: { message: `Kualitas ${qualityLabel} gagal dimuat. Mengembalikan ke kualitas sebelumnya.` }
        }));
      };

      this.video.addEventListener('error', onSwitchError, { once: true });

      const restoreTimeHandler = () => {
        this.video.removeEventListener('error', onSwitchError);
        this.isSwitchingQuality = false;
        if (savedTime > 0) {
          try {
            this.video.currentTime = Math.min(savedTime, this.video.duration || savedTime);
          } catch (e) {}
        }
        if (wasPlaying) {
          this.video.play().catch(() => {});
        }
      };

      this.video.addEventListener('loadedmetadata', restoreTimeHandler, { once: true });

      this.video.src = targetUrl;

      window.dispatchEvent(new CustomEvent('player:qualitychanged', {
        detail: { quality: qualityLabel, streamUrl: targetUrl }
      }));
    } catch (err) {
      console.error('Failed to switch quality:', err);
      window.dispatchEvent(new CustomEvent('player:error', {
        detail: {
          message: `Gagal mengubah kualitas: ${err.message}`,
          codeName: 'QUALITY_SWITCH_ERROR'
        }
      }));
    } finally {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
    }
  }

  /**
   * Beralih server streaming (Otakudesu / Anichin) sambil mempertahankan posisi waktu pemutaran
   */
  async switchServer(serverObj) {
    if (!serverObj) return;
    const savedTime = this.getCurrentTime ? this.getCurrentTime() : 0;
    const srvSource = serverObj.source || this.remoteStreamOptions?.source || 'anime';
    ServerAffinityTracker.recordSwitch(srvSource, serverObj.host || serverObj.name);

    window.dispatchEvent(new CustomEvent('player:loading', {
      detail: { isLoading: true, message: `Menghubungkan ke server ${serverObj.name}...` }
    }));

    try {
      if (serverObj.source === 'lk21' && serverObj.slug && window.lk21Manager) {
        const switched = await window.lk21Manager.startStreamPlayback(
          serverObj.slug,
          serverObj.contentType || this.remoteStreamOptions?.contentType || 'movie',
          serverObj.title || this.remoteStreamOptions?.title || 'LK21 Stream',
          serverObj.mediaObj || window.lk21Manager.currentPlaying?.mediaObj || null,
          serverObj.episodeObj || window.lk21Manager.currentPlaying?.episodeObj || null,
          savedTime,
          serverObj.serverName || serverObj.id || 'p2p'
        );
        if (switched) {
          window.dispatchEvent(new CustomEvent('player:serverchanged', {
            detail: { server: serverObj.name }
          }));
        }
        return;
      }

      let targetUrl = serverObj.streamUrl || null;
      let targetType = serverObj.streamType || null;
      let targetEmbed = serverObj.embedUrl || null;
      let targetQualities = null;
      let targetQuality = serverObj.quality || this.currentQuality || 'Auto';

      if (serverObj.source === 'anichin' && (serverObj.embedUrl || serverObj.hash) && !targetUrl) {
        if (window.electronAPI && typeof window.electronAPI.anichinResolveServer === 'function') {
          const resolveArg = serverObj.embedUrl || {
            hash: serverObj.hash,
            refererUrl: serverObj.refererUrl,
            name: serverObj.name
          };
          const resolved = await window.electronAPI.anichinResolveServer(resolveArg, serverObj.name);
          if (resolved && resolved.streamUrl) {
            targetUrl = resolved.streamUrl;
            targetType = resolved.streamType;
            targetEmbed = resolved.embedUrl || targetEmbed;
            if (resolved.embedUrl) {
              serverObj.embedUrl = resolved.embedUrl;
            }
            if (Array.isArray(resolved.availableQualities) && resolved.availableQualities.length > 0) {
              targetQualities = resolved.availableQualities;
            }
          }
        }
      } else if (serverObj.mirrorPayload && !targetUrl) {
        if (window.electronAPI && typeof window.electronAPI.otakudesuResolveMirrorServer === 'function') {
          const resolved = await window.electronAPI.otakudesuResolveMirrorServer(serverObj.mirrorPayload);
          if (resolved && resolved.streamUrl) {
            targetUrl = resolved.streamUrl;
            targetType = resolved.streamType;
            targetEmbed = resolved.embedUrl;
            targetQuality = resolved.quality || targetQuality;
          }
        }
      } else if (serverObj.pixeldrainUrl && !targetUrl) {
        if (window.electronAPI && typeof window.electronAPI.otakudesuResolveMirrorServer === 'function') {
          const resolved = await window.electronAPI.otakudesuResolveMirrorServer({
            pixeldrainUrl: serverObj.pixeldrainUrl,
            quality: serverObj.quality,
            name: serverObj.name
          });
          if (resolved && resolved.streamUrl) {
            targetUrl = resolved.streamUrl;
            targetType = resolved.streamType;
          }
        }
      } else if (!targetUrl && targetEmbed) {
        if (window.electronAPI && typeof window.electronAPI.otakudesuResolveMirrorServer === 'function') {
          const resolved = await window.electronAPI.otakudesuResolveMirrorServer({
            embedUrl: targetEmbed,
            quality: serverObj.quality,
            name: serverObj.name
          });
          if (resolved && resolved.streamUrl) {
            targetUrl = resolved.streamUrl;
            targetType = resolved.streamType;
          }
        }
      }

      if (!targetUrl && !targetEmbed) {
        throw new Error('Server tidak merespons atau tautan tidak aktif.');
      }

      serverObj.streamUrl = targetUrl || targetEmbed;
      serverObj.streamType = targetType || 'iframe';

      this.availableServers = (this.availableServers || []).map(s => ({
        ...s,
        isDefault: s.id === serverObj.id || s.name === serverObj.name
      }));
      this.currentServer = serverObj.name;

      try {
        localStorage.setItem('keiol_pref_anime_server', serverObj.host || serverObj.name);
      } catch (e) {}

      await this.loadRemoteStream(targetUrl || targetEmbed, {
        ...this.remoteStreamOptions,
        streamType: targetType || (targetUrl && /(?:\.m3u8|\/(?:master|playlist|index)\.txt(?:$|\?))/i.test(targetUrl) ? 'hls' : 'direct'),
        embedUrl: targetEmbed || null,
        availableQualities: targetQualities || this.availableQualities,
        currentQuality: targetQuality,
        availableServers: this.availableServers,
        currentServer: serverObj.name,
        startTime: savedTime
      });

      window.dispatchEvent(new CustomEvent('player:serverchanged', {
        detail: { server: serverObj.name }
      }));
    } catch (err) {
      console.error('Failed to switch server:', err);
      ServerAffinityTracker.recordFailure(srvSource, serverObj.host || serverObj.name);
      window.dispatchEvent(new CustomEvent('player:error', {
        detail: {
          message: `Server ${serverObj.name} gagal dimuat: ${err.message}`,
          codeName: 'SERVER_SWITCH_FAILED'
        }
      }));
    } finally {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
    }
  }

  hasMedia() {
    return Boolean(this.currentFilePath || this.remoteStreamUrl);
  }

  setPlaybackMode(mode) {
    this.playbackMode = mode;
    window.dispatchEvent(new CustomEvent('player:modechange', { detail: { mode } }));
  }

  closeActiveRemoteSession() {
    const opts = this.remoteStreamOptions;
    if (opts && opts.source === 'idlix' && opts.contentType && opts.contentId) {
      const sid = `${opts.contentType}:${opts.contentId}`;
      if (window.electronAPI && typeof window.electronAPI.idlixCloseStreamSession === 'function') {
        window.electronAPI.idlixCloseStreamSession(opts.contentType, opts.contentId).catch(() => {});
      }
      if (this.serverPort) {
        fetch(`http://127.0.0.1:${this.serverPort}/idlix-hls/close-session?sid=${encodeURIComponent(sid)}`, {
          keepalive: true
        }).catch(() => {});
      }
    }
    this.remoteStreamOptions = null;
  }

  /**
   * Stop video playback completely and unload source
   */
  stop() {
    this.closeActiveRemoteSession();
    if (this.video) {
      this.video.pause();
      this.video.removeAttribute('src');
      this.video.load();
      this.video.classList.remove('hidden');
    }
    if (this.iframePlayer) {
      this.iframePlayer.classList.add('hidden');
      this.iframePlayer.src = 'about:blank';
    }
    this.currentFilePath = null;
    this.remoteStreamUrl = null;
    this.mediaInfo = null;
    this.availableQualities = [];
    this.currentQuality = null;
    this.availableServers = [];
    this.currentServer = null;
    this.currentSkipIntervals = null;
    window.dispatchEvent(new CustomEvent('player:serversupdated', { detail: { availableServers: [], currentServer: '' } }));
    if (this.hlsInstance) {
      this.hlsInstance.destroy();
      this.hlsInstance = null;
    }
    this.isBoostActive = false;
    this.streamSeekOffset = 0;
    this.playbackMode = 'direct';
    window.dispatchEvent(new CustomEvent('player:statechange', { detail: { isPlaying: false } }));
    window.dispatchEvent(new CustomEvent('player:buffering', { detail: { isBuffering: false } }));
    window.dispatchEvent(new CustomEvent('player:stopped'));
  }

  updateBufferedRanges() {
    if (this.video.buffered.length > 0 && this.getDuration() > 0) {
      const bufferedEnd = this.streamSeekOffset + this.video.buffered.end(this.video.buffered.length - 1);
      const fraction = Math.min(1, bufferedEnd / this.getDuration());
      window.dispatchEvent(new CustomEvent('player:bufferupdate', { detail: { fraction } }));
    }
  }
}

window.playerCore = new VidPlayerCore();

