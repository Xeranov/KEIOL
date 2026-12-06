/**
 * YouTube Controls UI Manager
 * Handles Scrubber with hover preview, Volume slider, Autohide timers,
 * Fullscreen, PiP, Theater mode, Settings popovers, and Speed selection up to 4x.
 */
class ControlsManager {
  constructor(player) {
    this.player = player;

    // DOM Elements
    this.controlsBar = document.getElementById('controlsBar');
    this.playerTopBar = document.getElementById('playerTopBar');
    this.playerTopTitle = document.getElementById('playerTopTitle');
    this.playerTopEpisode = document.getElementById('playerTopEpisode');
    this.btnPlayerBack = document.getElementById('btnPlayerBack');
    this.videoWrapper = document.getElementById('videoWrapper');
    this.progressBarContainer = document.getElementById('progressBarContainer');
    this.progressPlayed = document.getElementById('progressPlayed');
    this.progressBuffer = document.getElementById('progressBuffer');
    this.progressHover = document.getElementById('progressHover');
    this.scrubKnob = document.getElementById('scrubKnob');
    this.scrubberTooltip = document.getElementById('scrubberTooltip');

    this.timeDisplay = document.getElementById('timeDisplay');
    this.currentTimeDisplay = document.getElementById('currentTime');
    this.totalDurationDisplay = document.getElementById('totalDuration');
    this.showRemainingTime = false;

    // Transport buttons
    this.btnPlayPause = document.getElementById('btnPlayPause');
    this.iconPlay = document.getElementById('iconPlay');
    this.iconPause = document.getElementById('iconPause');
    this.iconReplay = document.getElementById('iconReplay');

    this.btnRewind10 = document.getElementById('btnRewind10');
    this.btnForward10 = document.getElementById('btnForward10');

    // Volume
    this.btnVolume = document.getElementById('btnVolume');
    this.iconVolumeHigh = document.getElementById('iconVolumeHigh');
    this.iconVolumeLow = document.getElementById('iconVolumeLow');
    this.iconVolumeMute = document.getElementById('iconVolumeMute');
    this.volumeSlider = document.getElementById('volumeSlider');

    // Action buttons
    this.btnSpeedQuick = document.getElementById('btnSpeedQuick');
    this.speedBadgeText = document.getElementById('speedBadgeText');
    this.btnSubtitles = document.getElementById('btnSubtitles');
    this.subtitlesActiveBar = document.getElementById('subtitlesActiveBar');
    this.btnSettings = document.getElementById('btnSettings');
    this.btnMiniplayer = document.getElementById('btnMiniplayer');
    this.btnFullscreen = document.getElementById('btnFullscreen');
    this.iconEnterFullscreen = document.getElementById('iconEnterFullscreen');
    this.iconExitFullscreen = document.getElementById('iconExitFullscreen');

    // Settings popover
    this.settingsMenu = document.getElementById('settingsMenu');
    this.settingsMainView = document.getElementById('settingsMainView');
    this.settingsSpeedView = document.getElementById('settingsSpeedView');
    this.settingsAudioView = document.getElementById('settingsAudioView');
    this.settingsSubView = document.getElementById('settingsSubView');
    this.settingsSeekView = document.getElementById('settingsSeekView');

    this.btnSettingsSpeed = document.getElementById('btnSettingsSpeed');
    this.settingsCurrentSpeedText = document.getElementById('settingsCurrentSpeedText');
    this.btnBackFromSpeed = document.getElementById('btnBackFromSpeed');
    this.speedOptionsList = document.getElementById('speedOptionsList');
    this.customSpeedSlider = document.getElementById('customSpeedSlider');
    this.customSpeedVal = document.getElementById('customSpeedVal');

    this.btnSettingsSeek = document.getElementById('btnSettingsSeek');
    this.settingsCurrentSeekText = document.getElementById('settingsCurrentSeekText');
    this.btnBackFromSeek = document.getElementById('btnBackFromSeek');
    this.seekOptionsList = document.getElementById('seekOptionsList');

    // Seek interval configuration (default 10s, options: 5, 10, 15, 20, 25, 30s)
    this.seekInterval = parseInt(localStorage.getItem('keiol_pref_seek') || localStorage.getItem('xplayer_seek_interval'), 10) || 10;

    this.btnSettingsAudio = document.getElementById('btnSettingsAudio');
    this.settingsCurrentAudioText = document.getElementById('settingsCurrentAudioText');
    this.btnBackFromAudio = document.getElementById('btnBackFromAudio');
    this.audioOptionsList = document.getElementById('audioOptionsList');

    this.btnSettingsSubs = document.getElementById('btnSettingsSubs');
    this.settingsCurrentSubText = document.getElementById('settingsCurrentSubText');
    this.btnBackFromSub = document.getElementById('btnBackFromSub');
    this.subOptionsList = document.getElementById('subOptionsList');

    this.btnSettingsStats = document.getElementById('btnSettingsStats');
    this.statsPanel = document.getElementById('statsPanel');
    this.statsBody = document.getElementById('statsBody');
    this.btnCloseStats = document.getElementById('btnCloseStats');

    // Toast & HUD
    this.toastMessage = document.getElementById('toastMessage');
    this.volumeHud = document.getElementById('volumeHud');
    this.volumeHudFill = document.getElementById('volumeHudFill');
    this.volumeHudText = document.getElementById('volumeHudText');
    this.volumeHudIcon = document.getElementById('volumeHudIcon');

    // Brightness HUD & Settings
    this.brightnessHud = document.getElementById('brightnessHud');
    this.brightnessHudFill = document.getElementById('brightnessHudFill');
    this.brightnessHudText = document.getElementById('brightnessHudText');
    this.brightnessHudTimer = null;
    this.btnSettingsBrightness = document.getElementById('btnSettingsBrightness');
    this.settingsBrightnessView = document.getElementById('settingsBrightnessView');
    this.btnBackFromBrightness = document.getElementById('btnBackFromBrightness');
    this.settingsCurrentBrightnessText = document.getElementById('settingsCurrentBrightnessText');
    this.brightnessOptionsList = document.getElementById('brightnessOptionsList');
    this.customBrightnessSlider = document.getElementById('customBrightnessSlider');
    this.customBrightnessValueText = document.getElementById('customBrightnessValueText');

    // Lock Feature
    this.btnLockPlayer = document.getElementById('btnLockPlayer');
    this.iconLockOpen = document.getElementById('iconLockOpen');
    this.iconLockClosed = document.getElementById('iconLockClosed');
    this.floatingLockBadge = document.getElementById('floatingLockBadge');
    this.btnFloatingUnlock = document.getElementById('btnFloatingUnlock');
    this.isLocked = false;
    this.floatingLockTimer = null;

    // Autoplay, Quality, and Skip Intro Elements
    this.btnAutoplayToggle = document.getElementById('btnAutoplayToggle');
    this.isAutoplayEnabled = localStorage.getItem('vidplayer_autoplay') !== 'false';

    this.btnSettingsQuality = document.getElementById('btnSettingsQuality');
    this.settingsCurrentQualityText = document.getElementById('settingsCurrentQualityText');
    this.btnBackFromQuality = document.getElementById('btnBackFromQuality');
    this.settingsQualityView = document.getElementById('settingsQualityView');
    this.qualityOptionsList = document.getElementById('qualityOptionsList');
    this.btnQualityDirect = document.getElementById('btnQualityDirect');
    this.qualityDirectBadgeText = document.getElementById('qualityDirectBadgeText');

    this.btnSettingsServer = document.getElementById('btnSettingsServer');
    this.settingsCurrentServerText = document.getElementById('settingsCurrentServerText');
    this.btnBackFromServer = document.getElementById('btnBackFromServer');
    this.settingsServerView = document.getElementById('settingsServerView');
    this.serverOptionsList = document.getElementById('serverOptionsList');
    this.btnServerDirect = document.getElementById('btnServerDirect');
    this.serverDirectBadgeText = document.getElementById('serverDirectBadgeText');

    this.btnSettingsAutoSkip = document.getElementById('btnSettingsAutoSkip');
    this.settingsAutoSkipStatus = document.getElementById('settingsAutoSkipStatus');
    this.btnSkipIntroOverlay = document.getElementById('btnSkipIntroOverlay');
    this.btnSkipIntroControls = document.getElementById('btnSkipIntroControls');
    this.txtSkipIntroLabel = document.getElementById('txtSkipIntroLabel');
    this.isAutoSkipIntro = localStorage.getItem('vidplayer_autoskip_intro') !== 'false';
    this.hasAutoSkippedCurrentMedia = false;
    this.skipIntroDuration = parseInt(localStorage.getItem('vidplayer_skip_intro_duration') || '85', 10) || 85;

    // Autohide state
    this.autohideTimer = null;
    this.isControlsFaded = false;
    this.isDraggingScrubber = false;

    this.initScrubber();
    this.initTransport();
    this.initVolume();
    this.initLock();
    this.initSettingsMenu();
    this.initSpeedOptions();
    this.initSeekOptions();
    this.initBrightnessControls();
    this.initAutoplayToggle();
    this.initAutoSkipIntro();
    this.updateSkipIntroDuration(this.skipIntroDuration);
    this.initQualityControls();
    this.initServerControls();
    this.initAutohide();
    this.initPlayerEvents();
    this.initStats();
  }

  /* ==========================================================================
     Scrubber / Progress Bar
     ========================================================================== */
  initScrubber() {
    const handleMove = (clientX) => {
      const rect = this.progressBarContainer.getBoundingClientRect();
      const pos = Math.max(0, Math.min(clientX - rect.left, rect.width));
      const fraction = rect.width > 0 ? (pos / rect.width) : 0;
      const duration = this.player.getDuration();
      const hoverTime = duration * fraction;

      // Update hover line
      this.progressHover.style.width = `${fraction * 100}%`;

      // Position tooltip
      this.scrubberTooltip.textContent = this.formatTime(hoverTime);
      this.scrubberTooltip.style.left = `${pos}px`;
      this.scrubberTooltip.classList.remove('hidden');

      return fraction;
    };

    this.progressBarContainer.addEventListener('mousemove', (e) => {
      handleMove(e.clientX);
    });

    this.progressBarContainer.addEventListener('mouseleave', () => {
      if (!this.isDraggingScrubber) {
        this.progressHover.style.width = '0%';
        this.scrubberTooltip.classList.add('hidden');
      }
    });

    this.progressBarContainer.addEventListener('mousedown', (e) => {
      this.isDraggingScrubber = true;
      this.progressBarContainer.classList.add('dragging');
      const fraction = handleMove(e.clientX);
      this.player.seekPercent(fraction);

      const onMouseMove = (moveEvent) => {
        if (this.isDraggingScrubber) {
          const moveFrac = handleMove(moveEvent.clientX);
          this.progressPlayed.style.width = `${moveFrac * 100}%`;
          this.scrubKnob.style.left = `${moveFrac * 100}%`;
          this.currentTimeDisplay.textContent = this.formatTime(this.player.getDuration() * moveFrac);
        }
      };

      const onMouseUp = (upEvent) => {
        if (this.isDraggingScrubber) {
          this.isDraggingScrubber = false;
          this.progressBarContainer.classList.remove('dragging');
          const finalFrac = handleMove(upEvent.clientX);
          this.player.seekPercent(finalFrac);
          window.removeEventListener('mousemove', onMouseMove);
          window.removeEventListener('mouseup', onMouseUp);
        }
      };

      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });

    // Keyboard accessibility for scrubber (Arrow Left / Right seeks)
    this.progressBarContainer.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') {
        this.player.seekRelative(-5);
        e.preventDefault();
      } else if (e.key === 'ArrowRight') {
        this.player.seekRelative(5);
        e.preventDefault();
      }
    });
  }

  /* ==========================================================================
     Transport Controls (Play, Pause, Replay, 10s Seek)
     ========================================================================== */
  initTransport() {
    this.btnPlayPause.addEventListener('click', () => {
      this.player.togglePlayPause();
      this.btnPlayPause.blur();
    });

    this.btnRewind10.addEventListener('click', () => {
      this.player.seekRelative(-this.seekInterval);
      window.gesturesEngine.showSeekRipple('left', this.seekInterval);
      this.btnRewind10.blur();
    });

    this.btnForward10.addEventListener('click', () => {
      this.player.seekRelative(this.seekInterval);
      window.gesturesEngine.showSeekRipple('right', this.seekInterval);
      this.btnForward10.blur();
    });

    this.btnNextEpisode = document.getElementById('btnNextEpisode');
    if (this.btnNextEpisode) {
      this.btnNextEpisode.addEventListener('click', () => {
        window.dispatchEvent(new CustomEvent('player:playnextepisode'));
        this.btnNextEpisode.blur();
      });
    }

    this.btnMiniplayer.addEventListener('click', async () => {
      try {
        if (document.pictureInPictureElement) {
          await document.exitPictureInPicture();
        } else if (document.pictureInPictureEnabled) {
          await this.player.video.requestPictureInPicture();
        }
      } catch (err) {
        console.warn('PiP error:', err);
      }
      this.btnMiniplayer.blur();
    });

    this.btnFullscreen.addEventListener('click', () => {
      this.toggleFullscreen();
      this.btnFullscreen.blur();
    });

    window.addEventListener('controls:togglefullscreen', () => {
      this.toggleFullscreen();
    });

    if (this.timeDisplay) {
      this.timeDisplay.addEventListener('click', () => {
        this.showRemainingTime = !this.showRemainingTime;
        this.updateTimeDisplay();
      });
    }
  }

  async toggleFullscreen() {
    if (window.electronAPI) {
      const isFull = await window.electronAPI.isFullScreen();
      await window.electronAPI.setFullScreen(!isFull);
      this.updateFullscreenIcon(!isFull);
    } else {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(() => {});
        this.updateFullscreenIcon(true);
      } else {
        document.exitFullscreen().catch(() => {});
        this.updateFullscreenIcon(false);
      }
    }
  }

  updateFullscreenIcon(isFull) {
    if (isFull) {
      if (this.iconEnterFullscreen) this.iconEnterFullscreen.classList.add('hidden');
      if (this.iconExitFullscreen) this.iconExitFullscreen.classList.remove('hidden');
      if (this.btnFullscreen) this.btnFullscreen.title = 'Keluar dari Layar Penuh (f)';
    } else {
      if (this.iconEnterFullscreen) this.iconEnterFullscreen.classList.remove('hidden');
      if (this.iconExitFullscreen) this.iconExitFullscreen.classList.add('hidden');
      if (this.btnFullscreen) this.btnFullscreen.title = 'Layar Penuh (f)';
    }
    this.isHoveringControls = false;
    if (typeof this.resetTimer === 'function') {
      this.resetTimer();
    }
  }

  /* ==========================================================================
     Volume Control
     ========================================================================== */
  initVolume() {
    this.btnVolume.addEventListener('click', () => {
      this.player.toggleMute();
      this.btnVolume.blur();
    });

    this.volumeSlider.addEventListener('input', (e) => {
      this.player.setVolume(parseFloat(e.target.value));
    });

    // Scroll wheel on volume container or video adjusts volume (or brightness with Shift)
    this.videoWrapper.addEventListener('wheel', (e) => {
      if (this.isLocked) return;
      if (e.target.closest('#settingsMenu') || e.target.closest('#shortcutsModal')) return;
      e.preventDefault();

      if (e.shiftKey) {
        // Shift + Wheel adjusts Brightness
        const delta = e.deltaY < 0 ? 0.05 : -0.05;
        const newBright = this.player.adjustBrightness(delta);
        this.showBrightnessHud(newBright);
        return;
      }

      // Normal wheel adjusts Volume
      const delta = e.deltaY < 0 ? 0.05 : -0.05;
      const newVol = this.player.adjustVolume(delta);
      this.showVolumeHud(newVol);
    }, { passive: false });
  }

  updateVolumeUI(vol, muted) {
    this.volumeSlider.value = muted ? 0 : vol;

    if (muted || vol === 0) {
      this.iconVolumeHigh.classList.add('hidden');
      this.iconVolumeLow.classList.add('hidden');
      this.iconVolumeMute.classList.remove('hidden');
    } else if (vol < 0.5) {
      this.iconVolumeHigh.classList.add('hidden');
      this.iconVolumeLow.classList.remove('hidden');
      this.iconVolumeMute.classList.add('hidden');
    } else {
      this.iconVolumeHigh.classList.remove('hidden');
      this.iconVolumeLow.classList.add('hidden');
      this.iconVolumeMute.classList.add('hidden');
    }
  }

  showVolumeHud(vol) {
    const pct = Math.round(vol * 100);
    this.volumeHudText.textContent = pct > 100 ? `${pct}% (Boost)` : `${pct}%`;
    const fillPercent = Math.min(100, Math.round((vol / 2.0) * 100));
    this.volumeHudFill.style.width = `${fillPercent}%`;

    if (pct > 100) {
      this.volumeHud.classList.add('is-boosted');
    } else {
      this.volumeHud.classList.remove('is-boosted');
    }

    const iconSvg = vol === 0
      ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm4.13-9L19.36 4.27l-9 9L4.27 3 3 4.27l4.73 4.73H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73 4.27 3z"/></svg>'
      : '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>';

    this.volumeHudIcon.innerHTML = iconSvg;
    this.volumeHud.classList.remove('hidden');

    clearTimeout(this.volumeHudTimer);
    this.volumeHudTimer = setTimeout(() => {
      this.volumeHud.classList.add('hidden');
    }, 1200);
  }

  showToast(text) {
    this.toastMessage.textContent = text;
    this.toastMessage.classList.remove('hidden');

    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage.classList.add('hidden');
    }, 1200);
  }

  /* ==========================================================================
     Lock Player Feature
     ========================================================================== */
  initLock() {
    if (this.btnLockPlayer) {
      this.btnLockPlayer.addEventListener('click', () => {
        this.toggleLock();
        this.btnLockPlayer.blur();
      });
    }

    if (this.btnFloatingUnlock) {
      this.btnFloatingUnlock.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setLock(false);
      });
    }
  }

  toggleLock() {
    this.setLock(!this.isLocked);
  }

  setLock(locked) {
    this.isLocked = !!locked;
    if (this.isLocked) {
      this.closeSettings();
      clearTimeout(this.autohideTimer);
      if (this.videoWrapper) {
        this.videoWrapper.classList.add('is-player-locked');
        this.videoWrapper.classList.remove('cursor-hidden');
      }
      if (this.controlsBar) this.controlsBar.classList.add('faded', 'locked');
      if (this.iconLockOpen) this.iconLockOpen.classList.add('hidden');
      if (this.iconLockClosed) this.iconLockClosed.classList.remove('hidden');
      if (this.btnLockPlayer) this.btnLockPlayer.title = 'Buka Kunci Player';
      if (this.floatingLockBadge) this.floatingLockBadge.classList.add('hidden');

      this.showToast('Player Terkunci (Klik layar untuk membuka)');
    } else {
      if (this.videoWrapper) this.videoWrapper.classList.remove('is-player-locked');
      if (this.controlsBar) this.controlsBar.classList.remove('locked', 'faded');
      if (this.iconLockOpen) this.iconLockOpen.classList.remove('hidden');
      if (this.iconLockClosed) this.iconLockClosed.classList.add('hidden');
      if (this.btnLockPlayer) this.btnLockPlayer.title = 'Kunci Kontrol Player';
      if (this.floatingLockBadge) this.floatingLockBadge.classList.add('hidden');
      this.isControlsFaded = false;
      this.showToast('Kunci Player Dibuka');
    }
  }

  showUnlockButtonBriefly() {
    if (!this.isLocked || !this.floatingLockBadge) return;
    this.floatingLockBadge.classList.remove('hidden');
    clearTimeout(this.floatingLockTimer);
    this.floatingLockTimer = setTimeout(() => {
      if (this.isLocked && this.floatingLockBadge) {
        this.floatingLockBadge.classList.add('hidden');
      }
    }, 3000);
  }

  /* ==========================================================================
     Speed Controls (up to 4.0x) & Settings Menu
     ========================================================================== */
  initSpeedOptions() {
    // YouTube standard presets extended up to 4.0x
    const speedPresets = [0.25, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 2.5, 3.0, 3.5, 4.0];
    this.speedOptionsList.innerHTML = '';

    speedPresets.forEach(speed => {
      const btn = document.createElement('button');
      btn.className = 'speed-option-btn';
      btn.dataset.speed = speed;
      btn.innerHTML = `
        <span>${speed === 1.0 ? 'Normal' : speed + 'x'}</span>
        <span class="speed-check-icon ${speed === 1.0 ? '' : 'hidden'}">✓</span>
      `;

      btn.addEventListener('click', () => {
        this.player.setPlaybackRate(speed);
        this.updateSpeedUI(speed);
        this.showToast(`Kecepatan: ${speed}x`);
      });

      this.speedOptionsList.appendChild(btn);
    });

    // Custom speed slider
    this.customSpeedSlider.addEventListener('input', (e) => {
      const speed = parseFloat(e.target.value);
      this.customSpeedVal.textContent = `${speed.toFixed(2)}x`;
      this.player.setPlaybackRate(speed);
      this.updateSpeedUI(speed);
    });
  }

  updateSpeedUI(speed) {
    const isNormal = speed === 1.0;
    const speedStr = isNormal ? '1x' : `${speed}x`;

    this.speedBadgeText.textContent = speedStr;
    this.settingsCurrentSpeedText.textContent = isNormal ? 'Normal' : `${speed}x`;
    this.customSpeedVal.textContent = `${speed.toFixed(2)}x`;
    this.customSpeedSlider.value = speed;

    // Highlight matching button in list
    const buttons = this.speedOptionsList.querySelectorAll('.speed-option-btn');
    buttons.forEach(btn => {
      const btnSpeed = parseFloat(btn.dataset.speed);
      const isMatch = Math.abs(btnSpeed - speed) < 0.01;
      btn.classList.toggle('active', isMatch);
      const check = btn.querySelector('.speed-check-icon');
      if (check) check.classList.toggle('hidden', !isMatch);
    });
  }

  initSettingsMenu() {
    this.btnSettings.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleSettings();
    });

    this.btnSpeedQuick.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openSpeedSubmenu();
    });

    // Submenu navigations
    this.btnSettingsSpeed.addEventListener('click', () => {
      this.showSubView(this.settingsSpeedView);
    });

    this.btnBackFromSpeed.addEventListener('click', () => {
      this.showSubView(this.settingsMainView);
    });

    this.btnSettingsAudio.addEventListener('click', () => {
      this.renderAudioTracks();
      this.showSubView(this.settingsAudioView);
    });

    this.btnBackFromAudio.addEventListener('click', () => {
      this.showSubView(this.settingsMainView);
    });

    this.btnSettingsSubs.addEventListener('click', () => {
      this.renderSubtitleTracks();
      this.showSubView(this.settingsSubView);
    });

    this.btnBackFromSub.addEventListener('click', () => {
      this.showSubView(this.settingsMainView);
    });

    this.btnSettingsSeek.addEventListener('click', () => {
      this.showSubView(this.settingsSeekView);
    });

    this.btnBackFromSeek.addEventListener('click', () => {
      this.showSubView(this.settingsMainView);
    });

    if (this.btnSettingsBrightness) {
      this.btnSettingsBrightness.addEventListener('click', () => {
        this.renderBrightnessOptions();
        this.showSubView(this.settingsBrightnessView);
      });
    }

    if (this.btnBackFromBrightness) {
      this.btnBackFromBrightness.addEventListener('click', () => {
        this.showSubView(this.settingsMainView);
      });
    }

    this.btnSettingsStats.addEventListener('click', () => {
      this.toggleStats();
    });

    if (this.btnSettingsQuality) {
      this.btnSettingsQuality.addEventListener('click', () => {
        this.renderQualityOptions();
        this.showSubView(this.settingsQualityView);
      });
    }

    if (this.btnBackFromQuality) {
      this.btnBackFromQuality.addEventListener('click', () => {
        this.showSubView(this.settingsMainView);
      });
    }

    if (this.btnSettingsServer) {
      this.btnSettingsServer.addEventListener('click', () => {
        this.renderServerOptions();
        this.showSubView(this.settingsServerView);
      });
    }

    if (this.btnBackFromServer) {
      this.btnBackFromServer.addEventListener('click', () => {
        this.showSubView(this.settingsMainView);
      });
    }

    if (this.btnSettingsAutoSkip) {
      this.btnSettingsAutoSkip.addEventListener('click', () => {
        this.toggleAutoSkipIntro();
      });
    }

    // Close settings when clicking outside
    window.addEventListener('click', (e) => {
      if (
        !this.settingsMenu.contains(e.target) &&
        !this.btnSettings.contains(e.target) &&
        !this.btnSpeedQuick.contains(e.target) &&
        !(this.btnQualityDirect && this.btnQualityDirect.contains(e.target)) &&
        !(this.btnServerDirect && this.btnServerDirect.contains(e.target))
      ) {
        this.closeSettings();
      }
    });

    // Subtitle CC button
    this.btnSubtitles.addEventListener('click', () => {
      this.toggleSubtitlesCC();
      this.btnSubtitles.blur();
    });
  }

  initSeekOptions() {
    const intervals = [5, 10, 15, 20, 25, 30];
    if (!this.seekOptionsList) return;
    this.seekOptionsList.innerHTML = '';

    intervals.forEach(sec => {
      const btn = document.createElement('button');
      btn.className = 'seek-option-btn';
      btn.dataset.sec = sec;
      const isSelected = sec === this.seekInterval;
      btn.innerHTML = `
        <span>${sec} detik</span>
        <span class="seek-check-icon ${isSelected ? '' : 'hidden'}">✓</span>
      `;

      btn.addEventListener('click', () => {
        this.setSeekInterval(sec);
        this.showToast(`Durasi lompat: ${sec} detik`);
      });

      this.seekOptionsList.appendChild(btn);
    });

    this.updateSeekUI(this.seekInterval);
  }

  setSeekInterval(sec) {
    this.seekInterval = sec;
    localStorage.setItem('xplayer_seek_interval', sec.toString());
    localStorage.setItem('keiol_pref_seek', sec.toString());
    this.updateSeekUI(sec);
  }

  updateSeekUI(sec) {
    if (this.settingsCurrentSeekText) {
      this.settingsCurrentSeekText.textContent = `${sec}s`;
    }

    const rewindText = this.btnRewind10 ? this.btnRewind10.querySelector('text') : null;
    const forwardText = this.btnForward10 ? this.btnForward10.querySelector('text') : null;
    if (rewindText) rewindText.textContent = sec;
    if (forwardText) forwardText.textContent = sec;

    if (this.btnRewind10) this.btnRewind10.title = `Mundur ${sec} detik (j)`;
    if (this.btnForward10) this.btnForward10.title = `Maju ${sec} detik (l)`;

    if (this.seekOptionsList) {
      const buttons = this.seekOptionsList.querySelectorAll('.seek-option-btn');
      buttons.forEach(btn => {
        const val = parseInt(btn.dataset.sec, 10);
        const match = val === sec;
        btn.classList.toggle('active', match);
        const icon = btn.querySelector('.seek-check-icon');
        if (icon) icon.classList.toggle('hidden', !match);
      });
    }
  }

  /* ==========================================================================
     Brightness Controls (50% to 200%)
     ========================================================================== */
  initBrightnessControls() {
    if (this.customBrightnessSlider) {
      this.customBrightnessSlider.addEventListener('input', (e) => {
        const val = parseFloat(e.target.value);
        this.player.setBrightness(val);
        this.updateBrightnessUI(val);
      });
    }

    this.renderBrightnessOptions();
    this.updateBrightnessUI(this.player.getBrightness ? this.player.getBrightness() : 1.0);
  }

  renderBrightnessOptions() {
    if (!this.brightnessOptionsList) return;
    const presets = [
      { label: '50% (Meredup)', value: 0.5 },
      { label: '75%', value: 0.75 },
      { label: '100% (Normal)', value: 1.0 },
      { label: '125% (Booster)', value: 1.25 },
      { label: '150% (Booster)', value: 1.5 },
      { label: '175% (Booster)', value: 1.75 },
      { label: '200% (Maksimal Boost)', value: 2.0 }
    ];

    this.brightnessOptionsList.innerHTML = '';
    const current = this.player.getBrightness ? this.player.getBrightness() : 1.0;

    presets.forEach(p => {
      const btn = document.createElement('button');
      btn.className = 'speed-option-btn';
      btn.dataset.brightness = p.value;
      const isMatch = Math.abs(current - p.value) < 0.02;
      btn.innerHTML = `
        <span>${p.label}</span>
        <span class="speed-check-icon ${isMatch ? '' : 'hidden'}">✓</span>
      `;

      btn.addEventListener('click', () => {
        this.player.setBrightness(p.value);
        this.updateBrightnessUI(p.value);
        this.showToast(`Kecerahan: ${Math.round(p.value * 100)}%`);
      });

      this.brightnessOptionsList.appendChild(btn);
    });
  }

  updateBrightnessUI(val) {
    const pct = Math.round(val * 100);
    const text = pct === 100 ? '100% (Normal)' : (pct > 100 ? `${pct}% (Boost)` : `${pct}%`);
    if (this.settingsCurrentBrightnessText) {
      this.settingsCurrentBrightnessText.textContent = text;
    }
    if (this.customBrightnessValueText) {
      this.customBrightnessValueText.textContent = `${pct}%`;
    }
    if (this.customBrightnessSlider) {
      this.customBrightnessSlider.value = val;
    }

    if (this.brightnessOptionsList) {
      const buttons = this.brightnessOptionsList.querySelectorAll('.speed-option-btn');
      buttons.forEach(btn => {
        const btnVal = parseFloat(btn.dataset.brightness);
        const isMatch = Math.abs(btnVal - val) < 0.02;
        btn.classList.toggle('active', isMatch);
        const check = btn.querySelector('.speed-check-icon');
        if (check) check.classList.toggle('hidden', !isMatch);
      });
    }
  }

  showBrightnessHud(val) {
    if (!this.brightnessHud) return;
    const pct = Math.round(val * 100);
    if (this.brightnessHudText) {
      this.brightnessHudText.textContent = pct > 100 ? `${pct}% (Boost)` : `${pct}%`;
    }
    if (this.brightnessHudFill) {
      const fillPct = Math.min(100, Math.max(0, Math.round((val / 2.0) * 100)));
      this.brightnessHudFill.style.width = `${fillPct}%`;
    }
    if (pct > 100) {
      this.brightnessHud.classList.add('is-boosted');
    } else {
      this.brightnessHud.classList.remove('is-boosted');
    }

    this.brightnessHud.classList.remove('hidden');
    clearTimeout(this.brightnessHudTimer);
    this.brightnessHudTimer = setTimeout(() => {
      this.brightnessHud.classList.add('hidden');
    }, 1200);
  }

  openSettings() {
    if (this.settingsMenu) {
      this.settingsMenu.classList.remove('hidden');
    }
  }

  toggleSettings() {
    if (this.settingsMenu.classList.contains('hidden')) {
      this.showSubView(this.settingsMainView);
      this.settingsMenu.classList.remove('hidden');
    } else {
      this.closeSettings();
    }
  }

  openSpeedSubmenu() {
    this.showSubView(this.settingsSpeedView);
    this.settingsMenu.classList.remove('hidden');
  }

  closeSettings() {
    this.settingsMenu.classList.add('hidden');
  }

  showSubView(viewEl) {
    [
      this.settingsMainView,
      this.settingsSpeedView,
      this.settingsAudioView,
      this.settingsSubView,
      this.settingsSeekView,
      this.settingsBrightnessView,
      this.settingsQualityView,
      this.settingsServerView
    ].forEach(v => {
      if (v) v.classList.add('hidden');
    });
    if (viewEl) viewEl.classList.remove('hidden');
  }

  initQualityControls() {
    if (this.btnQualityDirect) {
      this.btnQualityDirect.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = this.settingsMenu && !this.settingsMenu.classList.contains('hidden') &&
          this.settingsQualityView && !this.settingsQualityView.classList.contains('hidden');
        if (isOpen) {
          this.closeSettings();
          return;
        }
        this.renderQualityOptions();
        this.showSubView(this.settingsQualityView);
        this.openSettings();
      });
    }

    window.addEventListener('player:qualitiesupdated', (e) => {
      const { availableQualities, currentQuality } = e.detail;
      this.cachedQualities = Array.isArray(availableQualities) ? availableQualities : [];
      this.cachedQuality = currentQuality || 'Auto';
      const displayQuality = currentQuality || 'Auto';
      if (this.settingsCurrentQualityText) {
        this.settingsCurrentQualityText.textContent = displayQuality;
      }
      if (this.qualityDirectBadgeText) {
        this.qualityDirectBadgeText.textContent = displayQuality;
      }
      if (this.btnSettingsQuality) {
        if (Array.isArray(availableQualities) && availableQualities.length > 0) {
          this.btnSettingsQuality.classList.remove('hidden');
        } else {
          this.btnSettingsQuality.classList.add('hidden');
        }
      }
      if (this.btnQualityDirect) {
        if (Array.isArray(availableQualities) && availableQualities.length > 0) {
          this.btnQualityDirect.classList.remove('hidden');
        } else {
          this.btnQualityDirect.classList.add('hidden');
        }
      }
    });

    window.addEventListener('player:qualitychanged', (e) => {
      const { quality } = e.detail;
      const displayQuality = quality || 'Auto';
      if (this.settingsCurrentQualityText) {
        this.settingsCurrentQualityText.textContent = displayQuality;
      }
      if (this.qualityDirectBadgeText) {
        this.qualityDirectBadgeText.textContent = displayQuality;
      }
      this.showToast(`Kualitas video: ${displayQuality}`);
    });

    window.addEventListener('player:toast', (e) => {
      if (e.detail && e.detail.message) {
        this.showToast(e.detail.message);
      }
    });
  }

  renderQualityOptions() {
    if (!this.qualityOptionsList) return;
    this.qualityOptionsList.innerHTML = '';
    const qualities = (this.player.availableQualities && this.player.availableQualities.length > 0)
      ? this.player.availableQualities
      : (this.cachedQualities || []);

    if (qualities.length === 0) {
      this.qualityOptionsList.innerHTML = '<div style="padding: 12px; color: var(--text-muted); font-size: 12px;">Hanya resolusi default / lokal</div>';
      return;
    }

    qualities.forEach(q => {
      const isCurrent = (this.player.currentQuality === q.quality) || (!this.player.currentQuality && q.isDefault);
      const btn = document.createElement('button');
      btn.className = `quality-option-btn ${isCurrent ? 'active' : ''}`;
      btn.innerHTML = `
        <span>${q.label || q.quality}</span>
        ${isCurrent ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>' : ''}
      `;

      btn.addEventListener('click', async () => {
        this.closeSettings();
        this.showToast(`Mengubah kualitas ke ${q.quality}...`);
        await this.player.switchQuality(q.streamUrl, q.quality, q);
      });

      this.qualityOptionsList.appendChild(btn);
    });
  }

  initServerControls() {
    if (this.btnServerDirect) {
      this.btnServerDirect.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = this.settingsMenu && !this.settingsMenu.classList.contains('hidden') &&
          this.settingsServerView && !this.settingsServerView.classList.contains('hidden');
        if (isOpen) {
          this.closeSettings();
          return;
        }
        this.renderServerOptions();
        this.showSubView(this.settingsServerView);
        this.openSettings();
      });
    }

    window.addEventListener('player:serversupdated', (e) => {
      const { availableServers, currentServer } = e.detail || {};
      this.cachedServers = Array.isArray(availableServers) ? availableServers : [];
      this.cachedServer = currentServer || '';
      const hasServers = Array.isArray(availableServers) && availableServers.length > 0;
      const displayServer = currentServer || (hasServers ? availableServers[0].name : 'Auto');
      const shortServer = displayServer.replace(/\s*\([^)]*\)/, '').trim() || 'Server';

      if (this.settingsCurrentServerText) {
        this.settingsCurrentServerText.textContent = displayServer;
      }
      if (this.serverDirectBadgeText) {
        this.serverDirectBadgeText.textContent = shortServer;
      }
      if (this.btnSettingsServer) {
        this.btnSettingsServer.classList.toggle('hidden', !hasServers);
      }
      if (this.btnServerDirect) {
        this.btnServerDirect.classList.toggle('hidden', !hasServers);
      }
    });

    window.addEventListener('player:serverchanged', (e) => {
      const { server } = e.detail || {};
      const displayServer = server || 'Auto';
      const shortServer = displayServer.replace(/\s*\([^)]*\)/, '').trim() || 'Server';
      if (this.settingsCurrentServerText) {
        this.settingsCurrentServerText.textContent = displayServer;
      }
      if (this.serverDirectBadgeText) {
        this.serverDirectBadgeText.textContent = shortServer;
      }
      this.showToast(`Server aktif: ${displayServer}`);
    });
  }

  renderServerOptions() {
    if (!this.serverOptionsList) return;
    this.serverOptionsList.innerHTML = '';
    const servers = (this.player.availableServers && this.player.availableServers.length > 0)
      ? this.player.availableServers
      : (this.cachedServers || []);

    if (servers.length === 0) {
      this.serverOptionsList.innerHTML = '<div style="padding: 12px; color: var(--text-muted); font-size: 12px;">Tidak ada server alternatif tersedia</div>';
      return;
    }

    const srcKey = this.player.remoteStreamOptions?.source || 'anime';
    const rankedList = window.ServerAffinityHelper
      ? window.ServerAffinityHelper.rankServers(srcKey, servers)
      : servers;

    rankedList.forEach(srv => {
      const isCurrent = (this.player.currentServer && this.player.currentServer === srv.name) ||
        (!this.player.currentServer && srv.isDefault);
      const btn = document.createElement('button');
      btn.className = `quality-option-btn ${isCurrent ? 'active' : ''}`;
      const recBadge = srv.isRecommended ? '<span class="server-affinity-badge">Lancar</span>' : '';
      btn.innerHTML = `
        <span>${srv.label || srv.name}${recBadge}</span>
        ${isCurrent ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z"/></svg>' : ''}
      `;

      btn.addEventListener('click', async () => {
        this.closeSettings();
        this.showToast(`Menghubungkan ke server ${srv.name}...`);
        await this.player.switchServer(srv);
      });

      this.serverOptionsList.appendChild(btn);
    });
  }

  /* ==========================================================================
     YouTube-Style Autoplay Toggle
     ========================================================================== */
  initAutoplayToggle() {
    this.updateAutoplayUI();
    if (this.btnAutoplayToggle) {
      this.btnAutoplayToggle.addEventListener('click', () => {
        this.toggleAutoplay();
        this.btnAutoplayToggle.blur();
      });
    }
  }

  toggleAutoplay() {
    this.isAutoplayEnabled = !this.isAutoplayEnabled;
    localStorage.setItem('vidplayer_autoplay', this.isAutoplayEnabled ? 'true' : 'false');
    this.updateAutoplayUI();
    this.showToast(`Putar otomatis: ${this.isAutoplayEnabled ? 'Aktif' : 'Nonaktif'}`);
    window.dispatchEvent(new CustomEvent('player:autoplaytoggle', { detail: { enabled: this.isAutoplayEnabled } }));
  }

  updateAutoplayUI() {
    if (!this.btnAutoplayToggle) return;
    const playIcon = this.btnAutoplayToggle.querySelector('.yt-switch-play-icon');
    const pauseIcon = this.btnAutoplayToggle.querySelector('.yt-switch-pause-icon');

    if (this.isAutoplayEnabled) {
      this.btnAutoplayToggle.classList.add('active');
      this.btnAutoplayToggle.title = 'Putar otomatis episode berikutnya aktif';
      if (playIcon) playIcon.classList.remove('hidden');
      if (pauseIcon) pauseIcon.classList.add('hidden');
    } else {
      this.btnAutoplayToggle.classList.remove('active');
      this.btnAutoplayToggle.title = 'Putar otomatis episode berikutnya nonaktif';
      if (playIcon) playIcon.classList.add('hidden');
      if (pauseIcon) pauseIcon.classList.remove('hidden');
    }
  }

  /* ==========================================================================
     Auto-Skip Intro & Floating Skip Button
     ========================================================================== */
  initAutoSkipIntro() {
    this.updateAutoSkipUI();
    if (this.btnSettingsAutoSkip) {
      this.btnSettingsAutoSkip.addEventListener('click', () => {
        this.toggleAutoSkipIntro();
      });
    }

    if (this.btnSkipIntroOverlay) {
      this.btnSkipIntroOverlay.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.hasAutoSkippedOP = true;
        this.triggerSkipIntro(true);
      });
    }

    if (this.btnSkipIntroControls) {
      this.btnSkipIntroControls.addEventListener('click', (e) => {
        e.stopPropagation();
        e.preventDefault();
        this.triggerSkipIntro(true);
      });
    }

    window.addEventListener('player:medialoaded', () => {
      this.hasAutoSkippedCurrentMedia = false;
      this.hasAutoSkippedOP = false;
      this.hasAutoSkippedED = false;
      if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
    });
  }

  toggleAutoSkipIntro() {
    this.isAutoSkipIntro = !this.isAutoSkipIntro;
    localStorage.setItem('vidplayer_autoskip_intro', this.isAutoSkipIntro ? 'true' : 'false');
    this.updateAutoSkipUI();
    this.showToast(`Auto-Skip Intro: ${this.isAutoSkipIntro ? 'Aktif' : 'Nonaktif'}`);
  }

  updateAutoSkipUI() {
    if (this.settingsAutoSkipStatus) {
      this.settingsAutoSkipStatus.textContent = this.isAutoSkipIntro ? 'Aktif' : 'Nonaktif';
    }
  }

  triggerSkipIntro(forceFallback = false) {
    const intervals = this.player.getSkipIntervals();
    const duration = this.player.getDuration() || (this.player.video ? this.player.video.duration : 0);
    const currentTime = this.player.getCurrentTime() || 0;
    const wasPlaying = this.player.video && !this.player.video.paused;

    const ensurePlaying = () => {
      if (wasPlaying && this.player.video) {
        // Jangan sampai tombol skip intro mengepause video
        this.player.video.play().catch(() => {});
        setTimeout(() => {
          if (this.player.video && this.player.video.paused) {
            this.player.video.play().catch(() => {});
          }
        }, 50);
      }
    };

    // 1. Sedang berada di dalam atau sebelum rentang Opening (OP)
    if (intervals?.op && currentTime < intervals.op.endTime) {
      let target = intervals.op.endTime;
      if (duration > 10) target = Math.min(target, duration - 2);
      this.player.seek(target);
      this.showToast('Intro anime dilewati');
      if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
      ensurePlaying();
      return;
    }

    // 2. Sedang berada di dalam atau tepat sebelum rentang Ending (ED)
    if (intervals?.ed && currentTime >= (intervals.ed.startTime - 15) && currentTime < intervals.ed.endTime) {
      let target = intervals.ed.endTime;
      if (duration > 10) target = Math.min(target, duration - 2);
      this.player.seek(target);
      this.showToast('Ending anime dilewati');
      if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
      ensurePlaying();
      return;
    }

    // 3. Intro telah selesai, dan pengguna sedang menonton badan episode (hanya jika ada data OP & bukan force fallback)
    if (!forceFallback && intervals?.op && currentTime >= intervals.op.endTime && (!intervals.ed || currentTime < intervals.ed.startTime)) {
      this.showToast('Intro sudah terlewati');
      return;
    }

    // 4. Fallback / Universal skip sesuai durasi yang diatur (default 85s)
    const skipSec = this.skipIntroDuration || 85;
    let target = currentTime + skipSec;
    if (duration > 10) target = Math.min(target, duration - 2);
    this.player.seek(target);
    this.showToast(`Intro anime dilewati (+${skipSec}s)`);
    if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
    ensurePlaying();
  }

  updateSkipIntroDuration(sec) {
    const val = parseInt(sec, 10) || 85;
    this.skipIntroDuration = val;
    try {
      localStorage.setItem('vidplayer_skip_intro_duration', val.toString());
    } catch (e) {}

    const textEl = this.btnSkipIntroControls?.querySelector('.skip-intro-text');
    if (textEl) {
      textEl.textContent = `${val}s`;
    }
  }

  handleTimeUpdateForSkip(currentTime) {
    const intervals = this.player.getSkipIntervals();
    const duration = this.player.getDuration() || (this.player.video ? this.player.video.duration : 0);

    // Reset auto-skip flags jika pengguna memutar mundur sebelum rentang intro/ending
    if (intervals?.op && currentTime < (intervals.op.startTime - 2)) {
      this.hasAutoSkippedOP = false;
    }
    if (intervals?.ed && currentTime < (intervals.ed.startTime - 2)) {
      this.hasAutoSkippedED = false;
    }

    // 1. Cek rentang Opening (OP)
    if (intervals?.op) {
      const { startTime, endTime } = intervals.op;
      if (currentTime >= startTime && currentTime < endTime) {
        if (this.txtSkipIntroLabel) this.txtSkipIntroLabel.textContent = 'Lewati Intro';
        if (this.isAutoSkipIntro && !this.hasAutoSkippedOP) {
          this.hasAutoSkippedOP = true;
          let target = endTime;
          if (duration > 10) target = Math.min(target, duration - 2);
          this.player.seek(target);
          this.showToast('Intro anime dilewati (Auto-Skip)');
          if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
        } else {
          if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.remove('hidden');
        }
        return;
      }
    }

    // 2. Cek rentang Ending (ED)
    if (intervals?.ed) {
      const { startTime, endTime } = intervals.ed;
      if (currentTime >= startTime && currentTime < endTime) {
        if (this.txtSkipIntroLabel) this.txtSkipIntroLabel.textContent = 'Lewati Ending';
        if (this.isAutoSkipIntro && !this.hasAutoSkippedED) {
          this.hasAutoSkippedED = true;
          let target = endTime;
          if (duration > 10) target = Math.min(target, duration - 2);
          this.player.seek(target);
          this.showToast('Ending anime dilewati (Auto-Skip)');
          if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('hidden');
        } else {
          if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.remove('hidden');
        }
        return;
      }
    }

    // 3. Jika di luar rentang intro dan ending, atau anime tidak memiliki data intro pasti, sembunyikan tombol
    if (this.btnSkipIntroOverlay && !this.btnSkipIntroOverlay.classList.contains('hidden')) {
      this.btnSkipIntroOverlay.classList.add('hidden');
    }
  }

  renderAudioTracks() {
    this.audioOptionsList.innerHTML = '';
    const audioStreams = this.player.mediaInfo?.audioStreams || [];

    if (audioStreams.length === 0) {
      this.audioOptionsList.innerHTML = '<div style="padding: 12px; color: var(--text-muted); font-size: 12px;">Hanya trek audio default</div>';
      return;
    }

    audioStreams.forEach((stream, idx) => {
      const btn = document.createElement('button');
      btn.className = `audio-option-btn ${this.player.selectedAudioTrack === idx ? 'active' : ''}`;
      btn.innerHTML = `
        <span>${stream.title || stream.language || `Track ${idx + 1}`}</span>
        <span class="${this.player.selectedAudioTrack === idx ? '' : 'hidden'}">✓</span>
      `;
      btn.addEventListener('click', () => {
        this.player.selectAudioTrack(idx);
        this.settingsCurrentAudioText.textContent = stream.language || `Track ${idx + 1}`;
        this.renderAudioTracks();
      });
      this.audioOptionsList.appendChild(btn);
    });
  }

  renderSubtitleTracks() {
    this.subOptionsList.innerHTML = '';
    const subStreams = this.player.mediaInfo?.subtitleStreams || [];
    const trackEl = this.player.video.querySelector('track');

    // YouTube-Style Options Button at Top
    const btnSubSettings = document.createElement('button');
    btnSubSettings.className = 'sub-option-btn sub-settings-launcher-btn';
    btnSubSettings.style.cssText = 'border-bottom: 1px solid rgba(255,255,255,0.12); margin-bottom: 6px; padding-bottom: 8px; font-weight: 600; color: #3ea6ff;';
    btnSubSettings.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
          <path d="M19.14 12.94c.04-.3.06-.61.06-.94 0-.32-.02-.64-.07-.94l2.03-1.58c.18-.14.23-.41.12-.61l-1.92-3.32c-.12-.22-.37-.29-.59-.22l-2.39.96c-.5-.38-1.03-.7-1.62-.94l-.36-2.54c-.04-.24-.24-.41-.48-.41h-3.84c-.24 0-.43.17-.47.41l-.36 2.54c-.59.24-1.13.57-1.62.94l-2.39-.96c-.22-.08-.47 0-.59.22L2.74 8.87c-.12.21-.08.47.12.61l2.03 1.58c-.05.3-.09.63-.09.94s.02.64.07.94l-2.03 1.58c-.18.14-.23.41-.12.61l1.92 3.32c.12.22.37.29.59.22l2.39-.96c.5.38 1.03.7 1.62.94l.36 2.54c.05.24.24.41.48.41h3.84c.24 0 .44-.17.47-.41l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96c.22.08.47 0 .59-.22l1.92-3.32c.12-.22.07-.47-.12-.61l-2.01-1.58zM12 15.6c-1.98 0-3.6-1.62-3.6-3.6s1.62-3.6 3.6-3.6 3.6 1.62 3.6 3.6-1.62 3.6-3.6 3.6z"/>
        </svg>
        <span>Opsi Subtitle</span>
      </div>
      <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>
    `;
    btnSubSettings.addEventListener('click', () => {
      this.closeSettings();
      if (window.subtitleSettingsManager) {
        window.subtitleSettingsManager.openModal();
      }
    });
    this.subOptionsList.appendChild(btnSubSettings);

    // Off button
    const isOff = this.player.selectedSubTrack === -1 || (trackEl && trackEl.track.mode === 'disabled');
    const btnOff = document.createElement('button');
    btnOff.className = `sub-option-btn ${isOff ? 'active' : ''}`;
    btnOff.innerHTML = `
      <span>Nonaktif</span>
      <span class="${isOff ? '' : 'hidden'}">✓</span>
    `;
    btnOff.addEventListener('click', () => {
      if (trackEl) trackEl.track.mode = 'disabled';
      this.player.selectSubtitleTrack(-1);
      this.updateSubtitleUI(false);
      this.renderSubtitleTracks();
    });
    this.subOptionsList.appendChild(btnOff);

    // External Subtitle Track (e.g. from Idlix)
    if (trackEl && trackEl.src) {
      const isExtActive = !isOff && (this.player.selectedSubTrack === 0 || this.player.selectedSubTrack === 'external');
      const btnExt = document.createElement('button');
      btnExt.className = `sub-option-btn ${isExtActive ? 'active' : ''}`;
      btnExt.innerHTML = `
        <span>${trackEl.label || 'Bahasa Indonesia (Eksternal)'}</span>
        <span class="${isExtActive ? '' : 'hidden'}">✓</span>
      `;
      btnExt.addEventListener('click', () => {
        trackEl.track.mode = 'hidden';
        this.player.selectedSubTrack = 0;
        this.updateSubtitleUI(true, trackEl.label || 'Bahasa Indonesia');
        this.renderSubtitleTracks();
      });
      this.subOptionsList.appendChild(btnExt);
    }

    // Embedded subtitle tracks
    subStreams.forEach((sub, idx) => {
      const btn = document.createElement('button');
      btn.className = `sub-option-btn ${this.player.selectedSubTrack === idx ? 'active' : ''}`;
      btn.innerHTML = `
        <span>${sub.title || sub.language || `Subtitle ${idx + 1}`}</span>
        <span class="${this.player.selectedSubTrack === idx ? '' : 'hidden'}">✓</span>
      `;
      btn.addEventListener('click', () => {
        this.player.selectSubtitleTrack(idx);
        this.updateSubtitleUI(true, sub.language || `Sub ${idx + 1}`);
        this.renderSubtitleTracks();
      });
      this.subOptionsList.appendChild(btn);
    });
  }

  toggleSubtitlesCC() {
    const trackEl = this.player.video.querySelector('track');
    const subStreams = this.player.mediaInfo?.subtitleStreams || [];
    const subContainer = document.getElementById('subtitleDisplay');

    if (this.player.selectedSubTrack === -1 && !trackEl) {
      if (subStreams.length > 0) {
        this.player.selectSubtitleTrack(0);
        this.updateSubtitleUI(true, subStreams[0].language || 'Track 1');
      } else {
        this.showToast('Tidak ada track subtitle');
      }
    } else if (this.subtitlesActiveBar.classList.contains('hidden')) {
      // Turn ON
      if (trackEl) trackEl.track.mode = 'hidden';
      this.player.selectedSubTrack = 0;
      if (subContainer) subContainer.classList.remove('hidden');
      this.updateSubtitleUI(true, trackEl?.label || 'Bahasa Indonesia');
    } else {
      // Turn OFF
      if (trackEl) trackEl.track.mode = 'disabled';
      this.player.selectedSubTrack = -1;
      if (subContainer) {
        subContainer.classList.add('hidden');
        subContainer.innerHTML = '';
      }
      this.updateSubtitleUI(false);
    }
  }

  updateSubtitleUI(active, label = '') {
    if (active) {
      this.subtitlesActiveBar.classList.remove('hidden');
      this.settingsCurrentSubText.textContent = label || 'Aktif';
      this.showToast(`Subtitle: ${label || 'Aktif'}`);
    } else {
      this.subtitlesActiveBar.classList.add('hidden');
      this.settingsCurrentSubText.textContent = 'Nonaktif';
      this.showToast('Subtitle: Nonaktif');
    }
  }

  /* ==========================================================================
     Autohide Controls on Inactivity
     ========================================================================== */
  showControls() {
    if (this.controlsBar) {
      this.controlsBar.classList.remove('faded');
      this.controlsBar.style.opacity = '';
      this.controlsBar.style.pointerEvents = '';
    }
    if (this.playerTopBar) this.playerTopBar.classList.remove('faded');
    if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.remove('faded');
    if (this.videoWrapper) {
      this.videoWrapper.classList.remove('cursor-hidden');
    }
    document.body.classList.remove('cursor-hidden');
    if (this.iframeMouseCatcher) {
      this.iframeMouseCatcher.classList.remove('active');
    }
    this.isControlsFaded = false;
  }

  initAutohide() {
    this.isHoveringControls = false;
    this.iframeMouseCatcher = document.getElementById('iframeMouseCatcher');

    const onEnterControls = () => {
      this.isHoveringControls = true;
      this.showControls();
      clearTimeout(this.autohideTimer);
    };

    const onLeaveControls = (e) => {
      if (e && e.relatedTarget && this.controlsBar && this.controlsBar.contains(e.relatedTarget)) {
        return;
      }
      this.isHoveringControls = false;
      resetTimer();
    };

    if (this.controlsBar) {
      this.controlsBar.addEventListener('mouseenter', onEnterControls);
      this.controlsBar.addEventListener('mouseleave', onLeaveControls);
      this.controlsBar.addEventListener('mousemove', onEnterControls);
      this.controlsBar.addEventListener('pointerenter', onEnterControls);
      this.controlsBar.addEventListener('pointerdown', onEnterControls);
    }
    if (this.playerTopBar) {
      this.playerTopBar.addEventListener('mouseenter', onEnterControls);
      this.playerTopBar.addEventListener('mouseleave', onLeaveControls);
    }

    const resetTimer = (e) => {
      if (this.isLocked) {
        if (this.videoWrapper) {
          this.videoWrapper.classList.remove('cursor-hidden');
        }
        document.body.classList.remove('cursor-hidden');
        return;
      }

      // Proximity detection: if cursor is near bottom (within 80px) or over controls / menus
      let isNearControls = false;
      if (e && typeof e.clientY === 'number') {
        const distFromBottom = window.innerHeight - e.clientY;
        if (distFromBottom <= 80) {
          isNearControls = true;
        }
      }
      if (e && e.target && typeof e.target.closest === 'function') {
        if (e.target.closest('#controlsBar') || e.target.closest('#settingsMenu') || e.target.closest('#statsPanel')) {
          isNearControls = true;
        }
      }

      // Dynamically toggle isHoveringControls so moving away into the video resets it
      this.isHoveringControls = isNearControls;

      this.showControls();
      clearTimeout(this.autohideTimer);

      const isPaused = !this.player.video || this.player.video.paused;
      const isSettingsOpen = this.settingsMenu && !this.settingsMenu.classList.contains('hidden');
      const isStatsOpen = this.statsPanel && !this.statsPanel.classList.contains('hidden');

      // Only autohide when video is playing and not hovering on controls or interacting with menus
      if (!isPaused && !this.isDraggingScrubber && !this.isHoveringControls && !isSettingsOpen && !isStatsOpen) {
        this.autohideTimer = setTimeout(() => {
          const stillPaused = !this.player.video || this.player.video.paused;
          const stillSettingsOpen = this.settingsMenu && !this.settingsMenu.classList.contains('hidden');
          const stillStatsOpen = this.statsPanel && !this.statsPanel.classList.contains('hidden');

          if (!stillPaused && !this.isDraggingScrubber && !this.isHoveringControls && !stillSettingsOpen && !stillStatsOpen) {
            if (this.controlsBar) {
              this.controlsBar.classList.add('faded');
            }
            if (this.playerTopBar) this.playerTopBar.classList.add('faded');
            if (this.btnSkipIntroOverlay) this.btnSkipIntroOverlay.classList.add('faded');
            if (this.videoWrapper) this.videoWrapper.classList.add('cursor-hidden');
            document.body.classList.add('cursor-hidden');
            if (this.iframeMouseCatcher && this.player.playbackMode === 'iframe') {
              this.iframeMouseCatcher.classList.add('active');
            }
            this.isControlsFaded = true;
          }
        }, 2500);
      }
    };

    this.resetTimer = resetTimer;

    // Attach listeners with capture on window and document so no child element can eat events
    ['mousemove', 'pointermove', 'mousedown', 'pointerdown', 'wheel', 'touchstart', 'touchmove', 'keydown'].forEach(evt => {
      window.addEventListener(evt, resetTimer, { capture: true, passive: true });
    });
    document.addEventListener('mousemove', resetTimer, { capture: true, passive: true });
    document.addEventListener('pointermove', resetTimer, { capture: true, passive: true });

    const playerStage = document.getElementById('playerView');
    if (playerStage) {
      playerStage.addEventListener('mousemove', resetTimer, { passive: true });
      playerStage.addEventListener('pointermove', resetTimer, { passive: true });
    }
    if (this.videoWrapper) {
      this.videoWrapper.addEventListener('mousemove', resetTimer, { passive: true });
      this.videoWrapper.addEventListener('pointermove', resetTimer, { passive: true });
      this.videoWrapper.addEventListener('mouseenter', resetTimer, { passive: true });
    }
    if (this.player && this.player.video) {
      this.player.video.addEventListener('mousemove', resetTimer, { passive: true });
      this.player.video.addEventListener('pointermove', resetTimer, { passive: true });
    }
    if (this.iframeMouseCatcher) {
      this.iframeMouseCatcher.addEventListener('mousemove', resetTimer, { passive: true });
      this.iframeMouseCatcher.addEventListener('pointermove', resetTimer, { passive: true });
    }

    window.addEventListener('player:statechange', resetTimer);
    window.addEventListener('player:medialoaded', resetTimer);
  }

  setTopBarInfo(title, episode = '') {
    const titleEl = document.getElementById('videoTitleDisplay');
    if (titleEl) {
      titleEl.textContent = title ? (episode ? `${title} • ${episode}` : title) : '';
    }
    if (this.playerTopTitle) this.playerTopTitle.textContent = title || '';
    if (this.playerTopEpisode) {
      this.playerTopEpisode.textContent = episode ? `• ${episode}` : '';
    }
  }

  /* ==========================================================================
     Stats for Nerds
     ========================================================================== */
  initStats() {
    this.btnCloseStats.addEventListener('click', () => {
      this.statsPanel.classList.add('hidden');
    });

    setInterval(() => {
      if (!this.statsPanel.classList.contains('hidden')) {
        this.updateStatsContent();
      }
    }, 1000);
  }

  toggleStats() {
    this.statsPanel.classList.toggle('hidden');
    const isShown = !this.statsPanel.classList.contains('hidden');
    document.getElementById('settingsStatsStatus').textContent = isShown ? 'Aktif' : 'Nonaktif';
    if (isShown) {
      this.updateStatsContent();
      this.closeSettings();
    }
  }

  updateStatsContent() {
    const info = this.player.mediaInfo;
    const v = this.player.video;
    const dur = this.player.getDuration();
    const cur = this.player.getCurrentTime();

    let bufferedEnd = 0;
    if (v.buffered.length > 0) {
      bufferedEnd = v.buffered.end(v.buffered.length - 1);
    }

    this.statsBody.innerHTML = `
      <div class="stats-row"><span class="stats-label">Mode Playback:</span><span class="stats-val">${this.player.playbackMode.toUpperCase()}</span></div>
      <div class="stats-row"><span class="stats-label">Resolusi:</span><span class="stats-val">${info?.video ? `${info.video.width}x${info.video.height}` : 'N/A'}</span></div>
      <div class="stats-row"><span class="stats-label">Video Codec:</span><span class="stats-val">${info?.video?.codec || 'N/A'}</span></div>
      <div class="stats-row"><span class="stats-label">FPS:</span><span class="stats-val">${info?.video?.fps || 'N/A'}</span></div>
      <div class="stats-row"><span class="stats-label">Audio Codec:</span><span class="stats-val">${info?.audioStreams?.[this.player.selectedAudioTrack]?.codec || 'N/A'}</span></div>
      <div class="stats-row"><span class="stats-label">Kecepatan:</span><span class="stats-val">${v.playbackRate}x</span></div>
      <div class="stats-row"><span class="stats-label">Buffer Health:</span><span class="stats-val">${Math.max(0, bufferedEnd - v.currentTime).toFixed(1)}s</span></div>
      <div class="stats-row"><span class="stats-label">Dropped Frames:</span><span class="stats-val">${v.getVideoPlaybackQuality ? v.getVideoPlaybackQuality().droppedVideoFrames : 0}</span></div>
    `;
  }

  /* ==========================================================================
     Player Events Sync
     ========================================================================== */
  initPlayerEvents() {
    window.addEventListener('player:statechange', (e) => {
      const isPlaying = e.detail.isPlaying;
      if (isPlaying) {
        this.iconPlay.classList.add('hidden');
        this.iconPause.classList.remove('hidden');
        this.iconReplay.classList.add('hidden');
        this.btnPlayPause.title = 'Jeda (k / Spasi)';
        this.btnPlayPause.setAttribute('aria-label', 'Jeda');
      } else {
        this.iconPlay.classList.remove('hidden');
        this.iconPause.classList.add('hidden');
        this.iconReplay.classList.add('hidden');
        this.btnPlayPause.title = 'Putar (k / Spasi)';
        this.btnPlayPause.setAttribute('aria-label', 'Putar');
      }
    });

    window.addEventListener('player:timeupdate', (e) => {
      const { currentTime, duration, progress } = e.detail;
      if (!this.isDraggingScrubber) {
        this.progressPlayed.style.width = `${progress * 100}%`;
        this.scrubKnob.style.left = `${progress * 100}%`;
        this.updateTimeDisplay(currentTime, duration);
        this.progressBarContainer.setAttribute('aria-valuenow', Math.round(progress * 100));
      }
      this.handleTimeUpdateForSkip(currentTime);
    });

    window.addEventListener('player:bufferupdate', (e) => {
      this.progressBuffer.style.width = `${e.detail.fraction * 100}%`;
    });

    window.addEventListener('player:volumechange', (e) => {
      this.updateVolumeUI(e.detail.volume, e.detail.muted);
    });

    window.addEventListener('player:brightnesschange', (e) => {
      this.updateBrightnessUI(e.detail.brightness);
    });

    window.addEventListener('player:ratechange', (e) => {
      this.updateSpeedUI(e.detail.rate);
    });

    window.addEventListener('player:ended', () => {
      this.iconPlay.classList.add('hidden');
      this.iconPause.classList.add('hidden');
      this.iconReplay.classList.remove('hidden');
      this.btnPlayPause.title = 'Putar Ulang';
      this.btnPlayPause.setAttribute('aria-label', 'Putar Ulang');
    });
  }

  updateTimeDisplay(curTime, durTime) {
    if (curTime !== undefined) this.lastCurrentTime = curTime;
    if (durTime !== undefined) this.lastDuration = durTime;

    const cur = curTime !== undefined ? curTime : (this.lastCurrentTime !== undefined ? this.lastCurrentTime : this.player.getCurrentTime());
    const dur = durTime !== undefined ? durTime : (this.lastDuration !== undefined ? this.lastDuration : this.player.getDuration());
    this.currentTimeDisplay.textContent = this.formatTime(cur);

    if (this.showRemainingTime) {
      const remaining = Math.max(0, dur - cur);
      this.totalDurationDisplay.textContent = `-${this.formatTime(remaining)}`;
      if (this.timeDisplay) this.timeDisplay.title = 'Waktu tersisa (klik untuk beralih ke total durasi)';
    } else {
      this.totalDurationDisplay.textContent = this.formatTime(dur);
      if (this.timeDisplay) this.timeDisplay.title = 'Total durasi (klik untuk beralih ke sisa waktu)';
    }
  }

  formatTime(totalSec) {
    if (isNaN(totalSec) || totalSec <= 0) return '0:00';
    const secNum = Math.floor(totalSec);
    const hours = Math.floor(secNum / 3600);
    const minutes = Math.floor((secNum % 3600) / 60);
    const seconds = secNum % 60;

    const formattedSec = seconds < 10 ? `0${seconds}` : `${seconds}`;

    if (hours > 0) {
      const formattedMin = minutes < 10 ? `0${minutes}` : `${minutes}`;
      return `${hours}:${formattedMin}:${formattedSec}`;
    }
    return `${minutes}:${formattedSec}`;
  }
}

window.controlsManager = new ControlsManager(window.playerCore);

