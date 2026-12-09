/**
 * KEIOL Mobile - YouTube Style Touch Gesture Engine
 * Handles single-tap, double-tap seek, 2X hold-to-boost, vertical swipe (brightness/volume), and pinch-to-zoom
 */

export interface GestureCallbacks {
  onSingleTap: () => void;
  onDoubleTapLeft: () => void;
  onDoubleTapRight: () => void;
  onBoostStart: () => void;
  onBoostEnd: () => void;
  onBrightnessChange: (brightness: number) => void; // 0.2 - 1.5
  onVolumeChange: (volume: number) => void;         // 0.0 - 1.0
  onPinchZoom: (mode: 'fit' | 'fill') => void;
  onLockedTap?: () => void;
  getCurrentBrightness: () => number;
  getCurrentVolume: () => number;
}

export interface GestureOptions {
  surfaceElement: HTMLElement;
  isLocked: () => boolean;
  callbacks: GestureCallbacks;
  rippleLeftElement?: HTMLElement | null;
  rippleRightElement?: HTMLElement | null;
  boostIndicatorElement?: HTMLElement | null;
  swipeIndicatorElement?: HTMLElement | null;
  swipeIconElement?: HTMLElement | null;
  swipeBarFillElement?: HTMLElement | null;
}

const SUN_ICON_SVG = `
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
    <circle cx="12" cy="12" r="5"></circle>
    <line x1="12" y1="1" x2="12" y2="3"></line>
    <line x1="12" y1="21" x2="12" y2="23"></line>
    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line>
    <line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line>
    <line x1="1" y1="12" x2="3" y2="12"></line>
    <line x1="21" y1="12" x2="23" y2="12"></line>
    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line>
    <line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line>
  </svg>
`;

const VOLUME_HIGH_SVG = `
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"></path>
  </svg>
`;

const VOLUME_MUTE_SVG = `
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
    <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"></polygon>
    <line x1="23" y1="9" x2="17" y2="15"></line>
    <line x1="17" y1="9" x2="23" y2="15"></line>
  </svg>
`;

export class PlayerGestures {
  private surface: HTMLElement;
  private isLocked: () => boolean;
  private callbacks: GestureCallbacks;

  private rippleLeft: HTMLElement | null;
  private rippleRight: HTMLElement | null;
  private boostIndicator: HTMLElement | null;
  private swipeIndicator: HTMLElement | null;
  private swipeIcon: HTMLElement | null;
  private swipeBarFill: HTMLElement | null;

  // Gesture State
  private touchStartX = 0;
  private touchStartY = 0;
  private touchStartTime = 0;
  private hasMoved = false;

  // Single / Double tap tracking
  private lastTapTimestamp = 0;
  private lastTapX = 0;
  private singleTapTimeout: number | null = null;
  private rippleTimerLeft: number | null = null;
  private rippleTimerRight: number | null = null;

  // Long press / 2X Boost tracking
  private longPressTimeout: number | null = null;
  private isBoosting = false;

  // Vertical Drag tracking (Brightness & Volume)
  private dragMode: 'brightness' | 'volume' | null = null;
  private isDraggingVertical = false;
  private dragStartLevel = 0;
  private swipeHideTimer: number | null = null;

  // Pinch to Zoom tracking
  private isPinching = false;
  private initialPinchDistance = 0;

  // Bound Event Listeners for clean cleanup
  private onTouchStartBound: (e: TouchEvent) => void;
  private onTouchMoveBound: (e: TouchEvent) => void;
  private onTouchEndBound: (e: TouchEvent) => void;
  private onTouchCancelBound: (e: TouchEvent) => void;

  constructor(options: GestureOptions) {
    this.surface = options.surfaceElement;
    this.isLocked = options.isLocked;
    this.callbacks = options.callbacks;

    this.rippleLeft = options.rippleLeftElement || document.getElementById('ripple-left');
    this.rippleRight = options.rippleRightElement || document.getElementById('ripple-right');
    this.boostIndicator = options.boostIndicatorElement || document.getElementById('boost-indicator');
    this.swipeIndicator = options.swipeIndicatorElement || document.getElementById('swipe-indicator');
    this.swipeIcon = options.swipeIconElement || document.getElementById('swipe-icon');
    this.swipeBarFill = options.swipeBarFillElement || document.getElementById('swipe-bar-fill');

    this.onTouchStartBound = this.onTouchStart.bind(this);
    this.onTouchMoveBound = this.onTouchMove.bind(this);
    this.onTouchEndBound = this.onTouchEnd.bind(this);
    this.onTouchCancelBound = this.onTouchCancel.bind(this);

    this.attach();
  }

  private attach(): void {
    this.surface.addEventListener('touchstart', this.onTouchStartBound, { passive: false });
    this.surface.addEventListener('touchmove', this.onTouchMoveBound, { passive: false });
    this.surface.addEventListener('touchend', this.onTouchEndBound, { passive: false });
    this.surface.addEventListener('touchcancel', this.onTouchCancelBound, { passive: false });
  }

  public destroy(): void {
    this.surface.removeEventListener('touchstart', this.onTouchStartBound);
    this.surface.removeEventListener('touchmove', this.onTouchMoveBound);
    this.surface.removeEventListener('touchend', this.onTouchEndBound);
    this.surface.removeEventListener('touchcancel', this.onTouchCancelBound);

    this.clearAllTimers();
  }

  private clearAllTimers(): void {
    if (this.singleTapTimeout !== null) {
      clearTimeout(this.singleTapTimeout);
      this.singleTapTimeout = null;
    }
    if (this.longPressTimeout !== null) {
      clearTimeout(this.longPressTimeout);
      this.longPressTimeout = null;
    }
    if (this.rippleTimerLeft !== null) {
      clearTimeout(this.rippleTimerLeft);
      this.rippleTimerLeft = null;
    }
    if (this.rippleTimerRight !== null) {
      clearTimeout(this.rippleTimerRight);
      this.rippleTimerRight = null;
    }
    if (this.swipeHideTimer !== null) {
      clearTimeout(this.swipeHideTimer);
      this.swipeHideTimer = null;
    }
  }

  private onTouchStart(e: TouchEvent): void {
    if (this.isLocked()) {
      this.callbacks.onLockedTap?.();
      return;
    }

    // Pinch to zoom (2 fingers)
    if (e.touches.length === 2) {
      this.cancelTapAndLongPress();
      this.isPinching = true;
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      this.initialPinchDistance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      return;
    }

    if (e.touches.length !== 1) return;

    const touch = e.touches[0];
    this.touchStartX = touch.clientX;
    this.touchStartY = touch.clientY;
    this.touchStartTime = Date.now();
    this.hasMoved = false;
    this.isDraggingVertical = false;

    const rect = this.surface.getBoundingClientRect();
    const relativeX = touch.clientX - rect.left;
    const width = rect.width || window.innerWidth;

    // Tentukan mode gesture vertikal berdasarkan 35% sisi kiri atau 35% sisi kanan
    if (relativeX <= width * 0.35) {
      this.dragMode = 'brightness';
      this.dragStartLevel = this.callbacks.getCurrentBrightness();
    } else if (relativeX >= width * 0.65) {
      this.dragMode = 'volume';
      this.dragStartLevel = this.callbacks.getCurrentVolume();
    } else {
      this.dragMode = null;
    }

    // Mulai timer long press untuk mode 2X speed boost (>300ms)
    this.longPressTimeout = window.setTimeout(() => {
      if (!this.hasMoved && !this.isDraggingVertical && !this.isPinching) {
        this.triggerBoostStart();
      }
    }, 320);
  }

  private onTouchMove(e: TouchEvent): void {
    if (this.isLocked()) return;

    // Pinch to zoom gesture
    if (this.isPinching && e.touches.length === 2) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const currentDistance = Math.hypot(t1.clientX - t2.clientX, t1.clientY - t2.clientY);
      if (this.initialPinchDistance > 0) {
        const ratio = currentDistance / this.initialPinchDistance;
        if (ratio > 1.25) {
          this.callbacks.onPinchZoom('fill');
          this.initialPinchDistance = currentDistance; // debounce
        } else if (ratio < 0.8) {
          this.callbacks.onPinchZoom('fit');
          this.initialPinchDistance = currentDistance; // debounce
        }
      }
      return;
    }

    if (e.touches.length !== 1) return;

    const touch = e.touches[0];
    const dx = touch.clientX - this.touchStartX;
    const dy = touch.clientY - this.touchStartY;
    const distance = Math.hypot(dx, dy);

    if (distance > 10) {
      this.hasMoved = true;
      if (!this.isBoosting && this.longPressTimeout !== null) {
        clearTimeout(this.longPressTimeout);
        this.longPressTimeout = null;
      }
    }

    // Jika sedang dalam 2X boost mode, abaikan drag vertikal
    if (this.isBoosting) return;

    // Deteksi drag vertikal (Brightness / Volume)
    if (this.dragMode && Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx) * 1.3) {
      e.preventDefault();
      this.isDraggingVertical = true;
      this.cancelTapAndLongPress();

      const rect = this.surface.getBoundingClientRect();
      const surfaceHeight = rect.height || window.innerHeight;
      
      // Menggeser ke atas (dy negatif) menambah nilai, ke bawah mengurangi
      const deltaRatio = -dy / (surfaceHeight * 0.7);

      if (this.dragMode === 'brightness') {
        // Brightness range: 0.2 - 1.5
        const newBrightness = Math.min(1.5, Math.max(0.2, this.dragStartLevel + deltaRatio * 1.3));
        this.callbacks.onBrightnessChange(newBrightness);
        this.renderSwipeIndicator('brightness', (newBrightness - 0.2) / 1.3);
      } else if (this.dragMode === 'volume') {
        // Volume range: 0.0 - 1.0
        const newVolume = Math.min(1.0, Math.max(0.0, this.dragStartLevel + deltaRatio));
        this.callbacks.onVolumeChange(newVolume);
        this.renderSwipeIndicator('volume', newVolume);
      }
    }
  }

  private onTouchEnd(e: TouchEvent): void {
    if (this.isLocked()) return;

    if (this.isPinching) {
      if (e.touches.length < 2) {
        this.isPinching = false;
      }
      return;
    }

    // Akhiri mode 2X speed boost jika aktif
    if (this.isBoosting) {
      this.triggerBoostEnd();
      this.resetTouchState();
      return;
    }

    if (this.longPressTimeout !== null) {
      clearTimeout(this.longPressTimeout);
      this.longPressTimeout = null;
    }

    // Jika baru saja drag vertikal, sembunyikan indikator setelah jeda
    if (this.isDraggingVertical) {
      this.isDraggingVertical = false;
      this.dragMode = null;
      this.scheduleHideSwipeIndicator();
      this.resetTouchState();
      return;
    }

    // Periksa apakah ini interaksi tap (waktu singkat dan sedikit pergerakan)
    const duration = Date.now() - this.touchStartTime;
    if (!this.hasMoved && duration < 300) {
      this.handleTap(this.touchStartX);
    }

    this.resetTouchState();
  }

  private onTouchCancel(_e: TouchEvent): void {
    if (this.isBoosting) {
      this.triggerBoostEnd();
    }
    this.cancelTapAndLongPress();
    this.isDraggingVertical = false;
    this.isPinching = false;
    this.scheduleHideSwipeIndicator();
    this.resetTouchState();
  }

  private resetTouchState(): void {
    this.hasMoved = false;
    this.dragMode = null;
  }

  private cancelTapAndLongPress(): void {
    if (this.singleTapTimeout !== null) {
      clearTimeout(this.singleTapTimeout);
      this.singleTapTimeout = null;
    }
    if (this.longPressTimeout !== null) {
      clearTimeout(this.longPressTimeout);
      this.longPressTimeout = null;
    }
  }

  /**
   * Manajemen Single Tap vs Double Tap dengan ripple visual
   */
  private handleTap(clientX: number): void {
    const now = Date.now();
    const timeSinceLastTap = now - this.lastTapTimestamp;
    const rect = this.surface.getBoundingClientRect();
    const relativeX = clientX - rect.left;
    const width = rect.width || window.innerWidth;

    // Cek apakah ketukan terjadi dalam window double tap (<280ms)
    if (timeSinceLastTap < 280 && Math.abs(clientX - this.lastTapX) < 80) {
      // Ini adalah Double Tap!
      if (this.singleTapTimeout !== null) {
        clearTimeout(this.singleTapTimeout);
        this.singleTapTimeout = null;
      }
      this.lastTapTimestamp = 0; // Reset agar tidak memicu triple tap

      if (relativeX < width * 0.48) {
        // Double tap sisi kiri: Mundur 10 detik
        this.callbacks.onDoubleTapLeft();
        this.triggerRipple('left');
      } else if (relativeX > width * 0.52) {
        // Double tap sisi kanan: Maju 10 detik
        this.callbacks.onDoubleTapRight();
        this.triggerRipple('right');
      } else {
        // Area tengah: default single tap toggle
        this.callbacks.onSingleTap();
      }
    } else {
      // Ketukan pertama: simpan timestamp dan jadwalkan single tap
      this.lastTapTimestamp = now;
      this.lastTapX = clientX;

      this.singleTapTimeout = window.setTimeout(() => {
        this.callbacks.onSingleTap();
        this.singleTapTimeout = null;
      }, 280);
    }
  }

  /**
   * Memicu animasi ripple visual bulat pada double-tap seek
   */
  private triggerRipple(side: 'left' | 'right'): void {
    const targetEl = side === 'left' ? this.rippleLeft : this.rippleRight;
    if (!targetEl) return;

    targetEl.classList.remove('hidden');
    targetEl.classList.remove('active');
    // Trigger reflow untuk me-restart animasi CSS
    void targetEl.offsetWidth;
    targetEl.classList.add('active');

    if (side === 'left') {
      if (this.rippleTimerLeft !== null) clearTimeout(this.rippleTimerLeft);
      this.rippleTimerLeft = window.setTimeout(() => {
        targetEl.classList.remove('active');
        targetEl.classList.add('hidden');
        this.rippleTimerLeft = null;
      }, 550);
    } else {
      if (this.rippleTimerRight !== null) clearTimeout(this.rippleTimerRight);
      this.rippleTimerRight = window.setTimeout(() => {
        targetEl.classList.remove('active');
        targetEl.classList.add('hidden');
        this.rippleTimerRight = null;
      }, 550);
    }
  }

  /**
   * Memicu mode 2X Speed Boost (Popup disembunyikan agar tidak mengganggu)
   */
  private triggerBoostStart(): void {
    this.isBoosting = true;
    this.callbacks.onBoostStart();

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(35);
      } catch (_e) {
        // Abaikan jika tidak didukung
      }
    }
  }

  /**
   * Mengakhiri mode 2X Speed Boost
   */
  private triggerBoostEnd(): void {
    this.isBoosting = false;
    this.callbacks.onBoostEnd();

    if (this.boostIndicator) {
      this.boostIndicator.classList.add('hidden');
    }
  }

  /**
   * Render bar indikator vertikal untuk swipe kecerahan atau volume
   */
  private renderSwipeIndicator(type: 'brightness' | 'volume', ratio: number): void {
    if (!this.swipeIndicator || !this.swipeIcon || !this.swipeBarFill) return;

    if (this.swipeHideTimer !== null) {
      clearTimeout(this.swipeHideTimer);
      this.swipeHideTimer = null;
    }

    const clampedRatio = Math.max(0, Math.min(1, ratio));

    if (type === 'brightness') {
      this.swipeIndicator.classList.remove('right');
      this.swipeIndicator.classList.add('left');
      this.swipeIcon.innerHTML = SUN_ICON_SVG;
    } else {
      this.swipeIndicator.classList.remove('left');
      this.swipeIndicator.classList.add('right');
      this.swipeIcon.innerHTML = clampedRatio === 0 ? VOLUME_MUTE_SVG : VOLUME_HIGH_SVG;
    }

    this.swipeBarFill.style.height = `${Math.round(clampedRatio * 100)}%`;
    this.swipeIndicator.classList.remove('hidden');
  }

  private scheduleHideSwipeIndicator(): void {
    if (!this.swipeIndicator) return;
    if (this.swipeHideTimer !== null) {
      clearTimeout(this.swipeHideTimer);
    }
    this.swipeHideTimer = window.setTimeout(() => {
      if (this.swipeIndicator) {
        this.swipeIndicator.classList.add('hidden');
      }
      this.swipeHideTimer = null;
    }, 700);
  }
}
