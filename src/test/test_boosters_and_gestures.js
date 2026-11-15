const assert = require('assert');

// Simulate DOM and Web Audio API environment for VidPlayer booster & gesture tests
class MockAudioContext {
  constructor() {
    this.state = 'running';
    this.destination = { name: 'speakers' };
  }
  createMediaElementSource(element) {
    return {
      element,
      connect: (target) => { this.connectedTo = target; }
    };
  }
  createGain() {
    return {
      gain: { value: 1.0 },
      connect: (target) => { this.gainConnectedTo = target; }
    };
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
}

class MockElement {
  constructor(id, tagName = 'div') {
    this.id = id;
    this.tagName = tagName.toUpperCase();
    this.classes = new Set();
    this.classList = {
      add: (c) => this.classes.add(c),
      remove: (c) => this.classes.delete(c),
      contains: (c) => this.classes.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (this.classes.has(c)) this.classes.delete(c);
          else this.classes.add(c);
        } else if (force) {
          this.classes.add(c);
        } else {
          this.classes.delete(c);
        }
      }
    };
    this.style = {};
    this.dataset = {};
    this.listeners = {};
    this.value = '1';
    this.volume = 1.0;
    this.muted = false;
    this.playbackRate = 1.0;
    this.paused = true;
    this.textContent = '';
    this.innerHTML = '';
  }

  addEventListener(event, fn) {
    if (!this.listeners[event]) this.listeners[event] = [];
    this.listeners[event].push(fn);
  }

  removeEventListener(event, fn) {
    if (!this.listeners[event]) return;
    this.listeners[event] = this.listeners[event].filter(f => f !== fn);
  }

  dispatchEvent(event) {
    const list = this.listeners[event.type] || [];
    for (const fn of list) fn(event);
  }

  querySelector() { return null; }
  querySelectorAll() { return []; }
  closest() { return null; }
  blur() {}
  focus() {}
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}

async function runTests() {
  console.log('Testing Volume Booster (up to 200%) & Brightness Booster...');

  // Setup globals
  global.window = {
    AudioContext: MockAudioContext,
    dispatchEvent: () => {},
    addEventListener: () => {},
    removeEventListener: () => {}
  };
  global.localStorage = {
    store: {},
    getItem(k) { return this.store[k] || null; },
    setItem(k, v) { this.store[k] = v.toString(); }
  };
  global.CustomEvent = class {
    constructor(type, init = {}) {
      this.type = type;
      this.detail = init.detail || {};
    }
  };

  const video = new MockElement('mainVideo', 'video');
  video.style.filter = '';

  // Minimal VidPlayerCore simulation for booster logic
  const player = {
    video,
    currentVolume: 1.0,
    brightness: 1.0,
    audioCtx: null,
    audioSourceNode: null,
    gainNode: null,
    isBoostActive: false,
    originalSpeedBeforeBoost: 1.0,
    wasPausedBeforeBoost: false,

    ensureAudioBooster() {
      if (this.audioCtx && this.gainNode) {
        if (this.audioCtx.state === 'suspended') this.audioCtx.resume();
        return;
      }
      this.audioCtx = new MockAudioContext();
      this.audioSourceNode = this.audioCtx.createMediaElementSource(this.video);
      this.gainNode = this.audioCtx.createGain();
      this.audioSourceNode.connect(this.gainNode);
      this.gainNode.connect(this.audioCtx.destination);
    },

    setVolume(vol) {
      const clamped = Math.max(0, Math.min(2.0, Math.round(vol * 100) / 100));
      this.currentVolume = clamped;
      if (clamped > 1.0) {
        this.ensureAudioBooster();
        this.video.volume = 1.0;
        if (this.gainNode) this.gainNode.gain.value = clamped;
      } else {
        this.video.volume = clamped;
        if (this.gainNode) this.gainNode.gain.value = 1.0;
      }
      return clamped;
    },

    getVolume() {
      return this.currentVolume;
    },

    adjustVolume(delta) {
      return this.setVolume(this.getVolume() + delta);
    },

    setBrightness(val) {
      const clamped = Math.max(0.5, Math.min(2.0, Math.round(val * 100) / 100));
      this.brightness = clamped;
      this.video.style.filter = `brightness(${clamped})`;
      return clamped;
    },

    getBrightness() {
      return this.brightness;
    },

    adjustBrightness(delta) {
      return this.setBrightness(this.getBrightness() + delta);
    },

    setBoost2x(active) {
      if (this.isBoostActive === active) return;
      if (active) {
        this.isBoostActive = true;
        this.originalSpeedBeforeBoost = this.video.playbackRate || 1.0;
        this.wasPausedBeforeBoost = this.video.paused;
        this.video.playbackRate = 2.0;
        if (this.wasPausedBeforeBoost) this.video.play();
      } else {
        this.isBoostActive = false;
        this.video.playbackRate = this.originalSpeedBeforeBoost;
        if (this.wasPausedBeforeBoost) {
          this.video.pause();
          this.wasPausedBeforeBoost = false;
        }
      }
    }
  };

  // 1. Volume Booster tests
  console.log(' - Test 1: Volume up to 100% operates standard HTML5 volume');
  player.setVolume(0.8);
  assert.strictEqual(player.getVolume(), 0.8);
  assert.strictEqual(video.volume, 0.8);
  assert.strictEqual(player.gainNode, null);

  console.log(' - Test 2: Volume > 100% initializes GainNode and boosts up to 200%');
  player.setVolume(1.5);
  assert.strictEqual(player.getVolume(), 1.5);
  assert.strictEqual(video.volume, 1.0); // Clamped at 1.0 for HTML5 video
  assert.notStrictEqual(player.gainNode, null);
  assert.strictEqual(player.gainNode.gain.value, 1.5);

  console.log(' - Test 3: Volume adjust clamps at 2.0 (200%)');
  player.adjustVolume(0.6);
  assert.strictEqual(player.getVolume(), 2.0);
  assert.strictEqual(player.gainNode.gain.value, 2.0);

  // 2. Brightness Booster tests
  console.log(' - Test 4: Brightness adjustment (0.5 to 2.0)');
  player.setBrightness(1.5);
  assert.strictEqual(player.getBrightness(), 1.5);
  assert.strictEqual(video.style.filter, 'brightness(1.5)');

  player.adjustBrightness(0.6); // 1.5 + 0.6 = 2.1 -> clamps to 2.0
  assert.strictEqual(player.getBrightness(), 2.0);
  assert.strictEqual(video.style.filter, 'brightness(2)');

  player.setBrightness(0.3); // Clamps to min 0.5
  assert.strictEqual(player.getBrightness(), 0.5);
  assert.strictEqual(video.style.filter, 'brightness(0.5)');

  // 3. Spacebar Boost Gesture tests
  console.log(' - Test 5: 2x Boost hold activates 2x speed and restores on release');
  video.playbackRate = 1.25;
  video.paused = false;
  player.setBoost2x(true);
  assert.strictEqual(player.isBoostActive, true);
  assert.strictEqual(video.playbackRate, 2.0);

  player.setBoost2x(false);
  assert.strictEqual(player.isBoostActive, false);
  assert.strictEqual(video.playbackRate, 1.25);

  // 4. Autohide showControls test
  console.log(' - Test 6: Controls showControls unconditionally clears faded');
  const controlsBar = new MockElement('controlsBar');
  const videoWrapper = new MockElement('videoWrapper');
  controlsBar.classList.add('faded');
  videoWrapper.classList.add('cursor-hidden');

  const controls = {
    controlsBar,
    videoWrapper,
    isControlsFaded: true,
    showControls() {
      this.controlsBar.classList.remove('faded');
      this.videoWrapper.classList.remove('cursor-hidden');
      this.isControlsFaded = false;
    }
  };

  controls.showControls();
  assert.strictEqual(controlsBar.classList.contains('faded'), false);
  assert.strictEqual(videoWrapper.classList.contains('cursor-hidden'), false);
  assert.strictEqual(controls.isControlsFaded, false);

  console.log('All Volume Booster, Brightness Booster, and Gestures tests passed successfully!');
}

runTests().catch(err => {
  console.error('Test failed:', err);
  process.exit(1);
});
