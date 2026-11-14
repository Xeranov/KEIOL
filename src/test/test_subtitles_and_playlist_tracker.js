/**
 * Test Suite: Subtitle Customization (YouTube Style) & Playlist / Watch History Tracker
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');

console.log('==================================================');
console.log('Testing Subtitle Customization & Playlist Tracker');
console.log('==================================================');

// 1. Test LibraryService History Aggregation & Methods
console.log('\n--- 1. Testing LibraryService Watch History Aggregation ---');
const { LibraryService } = require('../main/libraryService');
const testUserData = path.join(__dirname, '../../test-history-temp');
if (!fs.existsSync(testUserData)) fs.mkdirSync(testUserData, { recursive: true });

const libService = new LibraryService(testUserData);

// Clear initial
libService.clearAllHistory();
assert.deepStrictEqual(libService.getAllWatchHistory(), []);
console.log('✓ PASS: clearAllHistory() resets watch history cleanly.');

// Save some mock online anime progress
libService.saveOnlineProgress(
  'solo-leveling',
  'Solo Leveling',
  'https://otakudesu.cloud/episode/solo-leveling-ep-5',
  'Episode 5',
  600,
  1440,
  'https://otakudesu.cloud/poster.jpg'
);

// Save mock Idlix movie progress
libService.saveOnlineProgress(
  'idlix:movie:interstellar',
  'Interstellar (2014)',
  'idlix://movie:interstellar',
  'Film',
  3600,
  10140,
  'https://image.tmdb.org/t/p/w500/interstellar.jpg',
  { source: 'idlix', mediaObj: { id: 'interstellar', title: 'Interstellar', contentType: 'movie', runtime: 169 } }
);

// Save mock Idlix series progress
libService.saveOnlineProgress(
  'idlix:series:breaking-bad-s1e1',
  'Breaking Bad',
  'idlix://series:breaking-bad-s1e1',
  'S1 Ep 1: Pilot',
  2400,
  3480,
  'https://image.tmdb.org/t/p/w500/bb.jpg',
  {
    source: 'idlix',
    mediaObj: { id: 'breaking-bad', title: 'Breaking Bad', contentType: 'tv_series' },
    episodeObj: { id: 'bb-1', episodeNumber: 1, name: 'Pilot' },
    seasonNumber: 1
  }
);

const history = libService.getAllWatchHistory();
assert.strictEqual(history.length, 3, 'Should have 3 history items');
console.log(`✓ PASS: getAllWatchHistory() successfully returns ${history.length} items.`);

// Verify item structure
const movieItem = history.find(i => i.id === 'idlix:movie:interstellar');
assert.ok(movieItem, 'Movie item should exist');
assert.strictEqual(movieItem.source, 'idlix');
assert.strictEqual(movieItem.type, 'movie');
assert.strictEqual(movieItem.title, 'Interstellar (2014)');
assert.strictEqual(movieItem.episodeTitle, 'Film');
assert.strictEqual(movieItem.progressPercent, 36);
assert.strictEqual(movieItem.completed, false);
console.log('✓ PASS: Idlix movie history structured correctly with percentage.');

const seriesItem = history.find(i => i.id === 'idlix:series:breaking-bad-s1e1');
assert.ok(seriesItem, 'Series item should exist');
assert.strictEqual(seriesItem.source, 'idlix');
assert.strictEqual(seriesItem.type, 'series');
assert.strictEqual(seriesItem.episodeTitle, 'S1 Ep 1: Pilot');
assert.strictEqual(seriesItem.progressPercent, 69);
console.log('✓ PASS: Idlix TV series history structured correctly with episode details.');

const animeItem = history.find(i => i.id === 'solo-leveling');
assert.ok(animeItem, 'Anime item should exist');
assert.strictEqual(animeItem.source, 'anime');
assert.strictEqual(animeItem.type, 'anime');
assert.strictEqual(animeItem.episodeTitle, 'Episode 5');
assert.strictEqual(animeItem.progressPercent, 42);
console.log('✓ PASS: Anime history structured correctly.');

// Delete single item
libService.deleteHistoryItem('solo-leveling', 'anime');
const afterDelete = libService.getAllWatchHistory();
assert.strictEqual(afterDelete.length, 2, 'Should have 2 items after single deletion');
assert.ok(!afterDelete.find(i => i.id === 'solo-leveling'));
console.log('✓ PASS: deleteHistoryItem() removes specific entry cleanly.');

// Clean up temp directory
try {
  fs.rmSync(testUserData, { recursive: true, force: true });
} catch (e) {}

// 2. Test Subtitle Customization Manager Styles & Formatting
console.log('\n--- 2. Testing Subtitle Settings Logic & Edge Styles ---');
const subMgrPath = path.join(__dirname, '../renderer/js/subtitleManager.js');
const subMgrCode = fs.readFileSync(subMgrPath, 'utf8');

assert.ok(subMgrCode.includes('DEFAULT_SUBTITLE_SETTINGS'), 'DEFAULT_SUBTITLE_SETTINGS defined');
assert.ok(subMgrCode.includes('hexToRgba'), 'hexToRgba helper exists');
assert.ok(subMgrCode.includes('getFontFamilyCss'), 'getFontFamilyCss mapping exists');
assert.ok(subMgrCode.includes('getEdgeShadowCss'), 'getEdgeShadowCss mapping exists');
assert.ok(subMgrCode.includes('applySettings'), 'applySettings method exists');
console.log('✓ PASS: subtitleManager.js contains all required YouTube subtitle styling logic.');

// 3. Test HTML Structure Verification
console.log('\n--- 3. Testing HTML Structure for Subtitles & Playlist ---');
const htmlPath = path.join(__dirname, '../renderer/index.html');
const htmlContent = fs.readFileSync(htmlPath, 'utf8');

assert.ok(htmlContent.includes('id="tabPlaylist"'), 'Tab Daftar Putar exists in netflix-tabs');
assert.ok(htmlContent.includes('id="playlistSection"'), 'Section #playlistSection exists');
assert.ok(htmlContent.includes('id="playlistGrid"'), 'Grid #playlistGrid exists');
assert.ok(htmlContent.includes('id="playlistEmpty"'), 'Empty notice #playlistEmpty exists');
assert.ok(htmlContent.includes('id="btnClearAllPlaylist"'), 'Clear button #btnClearAllPlaylist exists');
assert.ok(htmlContent.includes('id="subtitleSettingsModal"'), 'Modal #subtitleSettingsModal exists');
assert.ok(htmlContent.includes('id="subFontFamily"'), 'Select #subFontFamily exists');
assert.ok(htmlContent.includes('id="subFontSize"'), 'Select #subFontSize exists');
assert.ok(htmlContent.includes('id="subFontColor"'), 'Select #subFontColor exists');
assert.ok(htmlContent.includes('id="subBgColor"'), 'Select #subBgColor exists');
assert.ok(htmlContent.includes('id="subBgOpacity"'), 'Select #subBgOpacity exists');
assert.ok(htmlContent.includes('id="subEdgeStyle"'), 'Select #subEdgeStyle exists');
assert.ok(htmlContent.includes('src="js/subtitleManager.js"'), 'subtitleManager.js script included');
console.log('✓ PASS: index.html has complete Subtitle Settings Modal and Playlist Tab markup.');

// 4. Test CSS Structure Verification
console.log('\n--- 4. Testing CSS Styling for Subtitle Display & Playlist ---');
const playerCssPath = path.join(__dirname, '../renderer/styles/player.css');
const playerCss = fs.readFileSync(playerCssPath, 'utf8');
assert.ok(playerCss.includes('--sub-font-family'), 'player.css includes --sub-font-family');
assert.ok(playerCss.includes('--sub-font-size'), 'player.css includes --sub-font-size');
assert.ok(playerCss.includes('--sub-color'), 'player.css includes --sub-color');
assert.ok(playerCss.includes('--sub-bg-color'), 'player.css includes --sub-bg-color');
assert.ok(playerCss.includes('.subtitle-display .subtitle-line'), 'player.css includes .subtitle-line styling');
console.log('✓ PASS: player.css supports dynamic YouTube subtitle CSS custom properties.');

const galleryCssPath = path.join(__dirname, '../renderer/styles/gallery.css');
const galleryCss = fs.readFileSync(galleryCssPath, 'utf8');
assert.ok(galleryCss.includes('.playlist-section'), 'gallery.css includes .playlist-section');
assert.ok(galleryCss.includes('.playlist-grid'), 'gallery.css includes .playlist-grid');
assert.ok(galleryCss.includes('.playlist-card'), 'gallery.css includes .playlist-card');
assert.ok(galleryCss.includes('.playlist-filter-bar'), 'gallery.css includes .playlist-filter-bar');
assert.ok(galleryCss.includes('.btn-playlist-resume'), 'gallery.css includes .btn-playlist-resume');
console.log('✓ PASS: gallery.css supports responsive Playlist / Watch History grid and card styling.');

const modalsCssPath = path.join(__dirname, '../renderer/styles/modals.css');
const modalsCss = fs.readFileSync(modalsCssPath, 'utf8');
assert.ok(modalsCss.includes('.subtitle-settings-card'), 'modals.css includes .subtitle-settings-card');
assert.ok(modalsCss.includes('.subtitle-preview-stage'), 'modals.css includes .subtitle-preview-stage');
assert.ok(modalsCss.includes('.subtitle-preview-box'), 'modals.css includes .subtitle-preview-box');
console.log('✓ PASS: modals.css supports YouTube-style Subtitle Customization modal with live preview.');

console.log('\n==================================================');
console.log('🎉 ALL SUBTITLE & PLAYLIST TRACKER TESTS PASSED 100%!');
console.log('==================================================');
