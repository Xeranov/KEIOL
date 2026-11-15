/**
 * Gestures Engine
 * Manages:
 * 1. Hold Spacebar for 2X Speed Boost
 * 2. Hold Left Mouse Click on screen for 2X Speed Boost
 * 3. Double-click on left / right sides of video to seek 10 seconds
 */
class GesturesEngine {
  constructor(player) {
    this.player = player;
    this.videoWrapper = document.getElementById('videoWrapper');
    this.speedBoostPill = document.getElementById('speedBoostPill');
    this.seekRippleLeft = document.getElementById('seekRippleLeft');
    this.seekRippleRight = document.getElementById('seekRippleRight');
    this.centerFeedback = document.getElementById('centerFeedback');
    this.centerFeedbackIcon = document.getElementById('centerFeedbackIcon');

    // Mouse hold state
    this.mouseHoldTimer = null;
    this.isMouseHolding = false;
    this.mouseDownTime = 0;
    this.clickCount = 0;
    this.clickTimer = null;

    // Space hold state
    this.spaceHoldTimer = null;
    this.isSpaceHolding = false;
    this.spaceDownTime = 0;

    this.HOLD_THRESHOLD_MS = 200; // 200ms threshold for 2x speed boost

    this.initMouseGestures();
    this.initSpaceGestures();
    this.initBoostEvents();
  }

  initMouseGestures() {
    this.videoWrapper.addEventListener('mousedown', (e) => {
      // Ignore if player is locked
      if (window.controlsManager && window.controlsManager.isLocked) {
        return;
      }

      // Only respond to primary left-click and ignore clicks on UI controls, buttons, and overlays
      if (e.button !== 0 || e.target.closest('#controlsBar') || e.target.closest('#titleBar') || e.target.closest('#settingsMenu') || e.target.closest('#shortcutsModal') || e.target.closest('button') || e.target.closest('.btn-skip-intro-overlay') || e.target.closest('#subtitleDisplay')) {
        return;
      }

      this.mouseDownTime = Date.now();
      this.isMouseHolding = false;

      // Start hold timer
      clearTimeout(this.mouseHoldTimer);
      this.mouseHoldTimer = setTimeout(() => {
        // Only boost if video has a valid source and is playing/loaded
        if (this.player.hasMedia()) {
          this.isMouseHolding = true;
          this.player.setBoost2x(true);
        }
      }, this.HOLD_THRESHOLD_MS);
    });

    window.addEventListener('mouseup', (e) => {
      if (e.button !== 0) return;
      if (window.controlsManager && window.controlsManager.isLocked) {
        if (e.target.closest('#videoWrapper')) {
          window.controlsManager.showUnlockButtonBriefly();
        }
        return;
      }

      clearTimeout(this.mouseHoldTimer);

      if (this.isMouseHolding) {
        // Released after holding: exit 2x boost
        this.isMouseHolding = false;
        this.player.setBoost2x(false);
        e.preventDefault();
        return;
      }

      // Check if mouse up was inside video wrapper, ignoring buttons and UI overlays
      if (!e.target.closest('#videoWrapper') || e.target.closest('#controlsBar') || e.target.closest('#titleBar') || e.target.closest('button') || e.target.closest('.btn-skip-intro-overlay') || e.target.closest('#subtitleDisplay')) {
        return;
      }

      const pressDuration = Date.now() - this.mouseDownTime;
      if (pressDuration < this.HOLD_THRESHOLD_MS) {
        this.handleClickOrDouble(e);
      }
    });

    // Handle mouse leaving window or window losing focus while holding
    window.addEventListener('blur', () => {
      clearTimeout(this.mouseHoldTimer);
      clearTimeout(this.spaceHoldTimer);
      if (this.isMouseHolding) {
        this.isMouseHolding = false;
        this.player.setBoost2x(false);
      }
      if (this.isSpaceHolding) {
        this.isSpaceHolding = false;
        this.player.setBoost2x(false);
      }
      this.spaceDownTime = 0;
      this.mouseDownTime = 0;
    });
  }

  handleClickOrDouble(e) {
    if (window.controlsManager && window.controlsManager.isLocked) return;
    this.clickCount++;

    if (this.clickCount === 1) {
      this.clickTimer = setTimeout(() => {
        // Single Click: Toggle Play / Pause
        if (this.clickCount === 1 && this.player.hasMedia()) {
          const isPlaying = this.player.togglePlayPause();
          this.showCenterFeedback(isPlaying ? 'play' : 'pause');
        }
        this.clickCount = 0;
      }, 240);
    } else if (this.clickCount === 2) {
      // Double Click anywhere on video: Toggle Fullscreen / Unfullscreen
      clearTimeout(this.clickTimer);
      this.clickCount = 0;
      window.dispatchEvent(new CustomEvent('controls:togglefullscreen'));
    }
  }

  initSpaceGestures() {
    window.addEventListener('keydown', (e) => {
      if (e.altKey) return;
      if (window.controlsManager && window.controlsManager.isLocked) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      if (!isSpace) return;

      // Only ignore if typing inside input, textarea, or contenteditable
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }

      // Blur focused buttons or interactive controls to prevent native space-click trigger
      if (document.activeElement && (document.activeElement.tagName === 'BUTTON' || document.activeElement.getAttribute('role') === 'button')) {
        document.activeElement.blur();
      }

      e.preventDefault();

      // First keydown event (not keyboard auto-repeat)
      if (!e.repeat && this.spaceDownTime === 0) {
        this.spaceDownTime = Date.now();
        this.isSpaceHolding = false;

        clearTimeout(this.spaceHoldTimer);
        this.spaceHoldTimer = setTimeout(() => {
          if (this.player.hasMedia()) {
            this.isSpaceHolding = true;
            this.player.setBoost2x(true);
          }
        }, this.HOLD_THRESHOLD_MS);
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.altKey) return;
      if (window.controlsManager && window.controlsManager.isLocked) return;

      const isSpace = e.code === 'Space' || e.key === ' ';
      if (!isSpace) return;

      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
        return;
      }

      e.preventDefault();
      clearTimeout(this.spaceHoldTimer);

      if (this.isSpaceHolding) {
        // Exiting hold boost
        this.isSpaceHolding = false;
        this.player.setBoost2x(false);
        this.spaceDownTime = 0;
        return;
      }

      // Quick press (single tap < 200ms) -> Toggle Play / Pause
      if (this.spaceDownTime > 0) {
        const pressDuration = Date.now() - this.spaceDownTime;
        if (pressDuration < this.HOLD_THRESHOLD_MS && this.player.hasMedia()) {
          const isPlaying = this.player.togglePlayPause();
          this.showCenterFeedback(isPlaying ? 'play' : 'pause');
        }
      }

      this.spaceDownTime = 0;
    });
  }

  initBoostEvents() {
    window.addEventListener('player:boost', (e) => {
      clearTimeout(this.boostPillTimer);
      if (e.detail.active) {
        // Show transparent pop-up briefly then auto-fade after 800ms
        this.speedBoostPill.classList.remove('hidden');
        this.boostPillTimer = setTimeout(() => {
          this.speedBoostPill.classList.add('hidden');
        }, 800);
      } else {
        this.speedBoostPill.classList.add('hidden');
      }
    });
  }

  showSeekRipple(direction, seconds = 10) {
    const el = direction === 'left' ? this.seekRippleLeft : this.seekRippleRight;
    const textEl = el.querySelector('.seek-ripple-text');
    if (textEl) {
      textEl.textContent = `${direction === 'left' ? '-' : '+'}${seconds} detik`;
    }
    el.classList.remove('hidden');
    // Force reflow for CSS animation restart
    void el.offsetWidth;
    setTimeout(() => {
      el.classList.add('hidden');
    }, 450);
  }

  showCenterFeedback(type) {
    const iconSvg = type === 'play'
      ? '<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>'
      : '<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>';

    this.centerFeedbackIcon.innerHTML = iconSvg;
    this.centerFeedback.classList.remove('hidden');
    void this.centerFeedback.offsetWidth;

    setTimeout(() => {
      this.centerFeedback.classList.add('hidden');
    }, 450);
  }
}

window.gesturesEngine = new GesturesEngine(window.playerCore);

