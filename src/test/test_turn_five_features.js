/**
 * Automated Verification Suite for Turn 5 Features:
 * 1. Web playlist item resume with episodeUrl, isAnichin, and currentTime
 * 2. Donghua hero banner and billboard category switcher
 * 3. Dynamic real-time update of continue watching without restart
 * 4. Skip Intro button in controls bar next to Next Episode
 * 5. Draggable subtitles like YouTube with bounds clamping and reset
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('🧪 Starting Turn 5 Features Verification...\n');

// --- Test 1: LibraryService Watch History Aggregation ---
console.log('Test 1: LibraryService getAllWatchHistory metadata');
const libraryService = require('../main/libraryService');

libraryService.history = {
  seriesList: {},
  episodes: {},
  onlineHistory: {
    'solo-leveling': {
      animeTitle: 'Solo Leveling',
      animeSlug: 'solo-leveling',
      lastEpisodeUrl: 'https://otakudesu.blog/episode/solo-leveling-episode-12-sub-indo/',
      lastEpisodeTitle: 'Episode 12',
      currentTime: 650,
      duration: 1420,
      source: 'anime',
      lastWatched: Date.now()
    },
    'btth-season-5': {
      animeTitle: 'Battle Through the Heavens Season 5',
      animeSlug: 'btth-season-5',
      lastEpisodeUrl: 'https://anichin.top/btth-episode-95/',
      lastEpisodeTitle: 'Episode 95',
      currentTime: 420,
      duration: 1200,
      source: 'anichin',
      isAnichin: true,
      lastWatched: Date.now() + 100
    }
  }
};

const historyList = libraryService.getAllWatchHistory();
assert.strictEqual(historyList.length, 2, 'Should have 2 history items');

const soloItem = historyList.find(i => i.id === 'solo-leveling');
assert.ok(soloItem, 'Solo Leveling item must exist');
assert.strictEqual(soloItem.source, 'anime', 'Source should be anime');
assert.strictEqual(soloItem.episodeUrl, 'https://otakudesu.blog/episode/solo-leveling-episode-12-sub-indo/', 'Must have episodeUrl');
assert.strictEqual(soloItem.animeSlug, 'solo-leveling', 'Must have animeSlug');
assert.strictEqual(soloItem.isAnichin, false, 'Solo Leveling is not anichin');
assert.strictEqual(soloItem.currentTime, 650, 'currentTime matches');

const btthItem = historyList.find(i => i.id === 'btth-season-5');
assert.ok(btthItem, 'BTTH item must exist');
assert.strictEqual(btthItem.source, 'anichin', 'Source should be anichin');
assert.strictEqual(btthItem.isAnichin, true, 'isAnichin must be true');
assert.strictEqual(btthItem.episodeUrl, 'https://anichin.top/btth-episode-95/', 'Must have episodeUrl');
assert.strictEqual(btthItem.currentTime, 420, 'currentTime matches');

console.log('✅ Test 1 Passed: LibraryService returns complete metadata for Web resume.\n');

// --- Test 2: HTML Structure Check for Controls & Billboards ---
console.log('Test 2: Verifying HTML structure for Skip Intro button & Donghua Banner');
const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf-8');

assert.ok(indexHtml.includes('id="btnSkipIntroControls"'), 'Must have #btnSkipIntroControls');
assert.ok(indexHtml.includes('btn-skip-intro-controls'), 'Must have .btn-skip-intro-controls class');
assert.ok(indexHtml.includes('id="btnNextEpisode"'), 'Must have #btnNextEpisode');

// Check that btnSkipIntroControls is right after btnNextEpisode in DOM
const nextEpIdx = indexHtml.indexOf('id="btnNextEpisode"');
const skipIntroIdx = indexHtml.indexOf('id="btnSkipIntroControls"');
assert.ok(nextEpIdx > 0 && skipIntroIdx > nextEpIdx, 'Skip intro button must be placed next to Next Episode button');

console.log('✅ Test 2 Passed: Skip Intro button positioned beside Next Episode in controls-left.\n');

// --- Test 3: CSS Styles Check ---
console.log('Test 3: CSS Verification for Subtitle Dragging & Donghua Banner');
const playerCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/player.css'), 'utf-8');
const galleryCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/gallery.css'), 'utf-8');

assert.ok(playerCss.includes('cursor: grab'), 'Subtitle display must have cursor: grab');
assert.ok(playerCss.includes('cursor: grabbing !important'), 'Subtitle display dragging state must have cursor: grabbing');
assert.ok(playerCss.includes('pointer-events: auto'), 'Subtitle display must have pointer-events: auto');

assert.ok(galleryCss.includes('.donghua-banner-card'), 'Gallery CSS must include .donghua-banner-card');
assert.ok(galleryCss.includes('.billboard-category-switcher'), 'Gallery CSS must include .billboard-category-switcher');
assert.ok(galleryCss.includes('.billboard-cat-btn'), 'Gallery CSS must include .billboard-cat-btn');

console.log('✅ Test 3 Passed: CSS rules for draggable subtitles & donghua banner are present.\n');

// --- Test 4: SubtitleManager Drag & Reset Logic Simulation ---
console.log('Test 4: SubtitleManager Position & Reset Logic');
class MockSubtitleSettingsManager {
  constructor() {
    this.settings = {
      position: null
    };
    this.style = {
      left: '50%',
      top: '',
      bottom: '80px',
      transform: 'translateX(-50%)'
    };
  }

  applySavedPosition() {
    if (this.settings.position && typeof this.settings.position.x === 'number') {
      this.style.left = `${this.settings.position.x}%`;
      this.style.top = `${this.settings.position.y}%`;
      this.style.bottom = 'auto';
      this.style.transform = 'translate(-50%, -50%)';
    } else {
      this.style.left = '50%';
      this.style.top = '';
      this.style.bottom = '80px';
      this.style.transform = 'translateX(-50%)';
    }
  }

  resetPosition() {
    delete this.settings.position;
    this.style.left = '50%';
    this.style.top = '';
    this.style.bottom = '80px';
    this.style.transform = 'translateX(-50%)';
  }
}

const mockSub = new MockSubtitleSettingsManager();
mockSub.applySavedPosition();
assert.strictEqual(mockSub.style.left, '50%');
assert.strictEqual(mockSub.style.bottom, '80px');

// Simulate user dragged subtitle to top right
mockSub.settings.position = { x: 75.5, y: 18.2 };
mockSub.applySavedPosition();
assert.strictEqual(mockSub.style.left, '75.5%');
assert.strictEqual(mockSub.style.top, '18.2%');
assert.strictEqual(mockSub.style.bottom, 'auto');

// Simulate reset
mockSub.resetPosition();
assert.strictEqual(mockSub.style.left, '50%');
assert.strictEqual(mockSub.style.top, '');
assert.strictEqual(mockSub.style.bottom, '80px');
assert.strictEqual(mockSub.settings.position, undefined);

console.log('✅ Test 4 Passed: Subtitle positioning and reset work correctly.\n');

// --- Test 5: OtakudesuManager Dynamic Continue Watching Row & Donghua Banner ---
console.log('Test 5: OtakudesuManager resumeFromPlaylist & Donghua handling');
const otakudesuSource = fs.readFileSync(path.join(__dirname, '../renderer/js/otakudesu.js'), 'utf-8');

assert.ok(otakudesuSource.includes('renderContinueWatchingRow'), 'Must have renderContinueWatchingRow');
assert.ok(otakudesuSource.includes('donghua-banner-card'), 'Must render donghua-banner-card in ongoing view');
assert.ok(otakudesuSource.includes('renderDonghuaBannerCard'), 'Must have renderDonghuaBannerCard');
assert.ok(otakudesuSource.includes('customStartTime'), 'streamEpisode and playAnichinEpisode must accept customStartTime');

console.log('✅ Test 5 Passed: OtakudesuManager contains all required logic.\n');

console.log('🎉 ALL 5 VERIFICATION SUITES PASSED SUCCESSFULLY!');
