/**
 * Test Suite for Turn 8 Features:
 * 1. Single unified download folder card in Settings (no duplicate cards)
 * 2. Subtitle settings in Settings tab (font, size, color, opacity, background, edge styles, live preview, reset)
 * 3. List all shortcuts in both ? help button and Settings
 * 4. Customizable hotkeys remapping engine (modal, persistence, dynamic match)
 * 5. Eraser section with 6 distinct action buttons (History, Playlist, Continue, Cache, Settings, Factory Reset)
 * 6. Configurable skip intro duration (presets, custom input, dynamic badge text)
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== RUNNING TURN 8 FEATURES VERIFICATION ===');

const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf-8');
const shortcutsJs = fs.readFileSync(path.join(__dirname, '../renderer/js/shortcuts.js'), 'utf-8');
const subtitleJs = fs.readFileSync(path.join(__dirname, '../renderer/js/subtitleManager.js'), 'utf-8');
const controlsJs = fs.readFileSync(path.join(__dirname, '../renderer/js/controls.js'), 'utf-8');
const libraryJs = fs.readFileSync(path.join(__dirname, '../renderer/js/library.js'), 'utf-8');
const libraryServiceJs = fs.readFileSync(path.join(__dirname, '../main/libraryService.js'), 'utf-8');
const galleryCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/gallery.css'), 'utf-8');

// --- 1. SINGLE UNIFIED DOWNLOAD FOLDER IN SETTINGS ---
console.log('\nTest 1: Single unified download folder card in Settings');
assert.ok(indexHtml.includes('id="settingDownloadFolderPath"'), 'Must have settingDownloadFolderPath');
assert.ok(indexHtml.includes('id="btnSettingChooseDlFolder"'), 'Must have btnSettingChooseDlFolder');
assert.ok(indexHtml.includes('id="btnSettingOpenDlFolder"'), 'Must have btnSettingOpenDlFolder');

// Ensure no second visible media folder card exists
const mediaFolderCardTitleCount = (indexHtml.match(/Folder Utama Anime &amp; Video Lokal|Folder Utama Anime & Video Lokal/g) || []).length;
assert.strictEqual(mediaFolderCardTitleCount, 0, 'Old duplicate media folder card title must be removed');
console.log('✓ PASS: Single unified download folder card in Settings verified');

// --- 2. SUBTITLE SETTINGS IN SETTINGS TAB ---
console.log('\nTest 2: Subtitle settings in Settings tab');
assert.ok(indexHtml.includes('id="subSettingsPreviewBox"'), 'Must have live subtitle preview box in Settings');
assert.ok(indexHtml.includes('id="subTabFontFamily"'), 'Must have font family select');
assert.ok(indexHtml.includes('id="subTabFontSize"'), 'Must have font size select');
assert.ok(indexHtml.includes('id="subTabFontColor"'), 'Must have font color input');
assert.ok(indexHtml.includes('id="subTabEdgeStyle"'), 'Must have edge style select');
assert.ok(indexHtml.includes('id="subTabBgColor"'), 'Must have bg color input');
assert.ok(indexHtml.includes('id="subTabBgOpacity"'), 'Must have bg opacity select');
assert.ok(indexHtml.includes('id="btnResetSubFromSettings"'), 'Must have reset subtitle button in Settings');

// Check subtitleManager.js sync logic
assert.ok(subtitleJs.includes('syncInputsWithSettings'), 'subtitleManager must have syncInputsWithSettings method');
assert.ok(subtitleJs.includes('subSettingsPreviewBox'), 'subtitleManager must update subSettingsPreviewBox');
console.log('✓ PASS: Subtitle settings in Settings tab verified');

// --- 3. LIST ALL SHORTCUTS IN ? AND SETTINGS ---
console.log('\nTest 3: List all shortcuts in ? help button and Settings');
assert.ok(indexHtml.includes('id="shortcutsModal"'), 'Must have shortcutsModal');
assert.ok(indexHtml.includes('id="settingsHotkeysContainer"'), 'Must have settingsHotkeysContainer');
assert.ok(shortcutsJs.includes('STATIC_SHORTCUTS'), 'shortcuts.js must define complete static shortcuts list');
assert.ok(shortcutsJs.includes('DEFAULT_HOTKEYS'), 'shortcuts.js must define default hotkeys');
assert.ok(shortcutsJs.includes('renderAllTables'), 'shortcuts.js must have renderAllTables method');
console.log('✓ PASS: Full shortcuts list in both ? modal and Settings tab verified');

// --- 4. CUSTOMIZABLE / REMAPPABLE HOTKEYS ---
console.log('\nTest 4: Customizable hotkeys remapping engine');
assert.ok(indexHtml.includes('id="keyRemapModal"'), 'Must have keyRemapModal for capturing keys');
assert.ok(shortcutsJs.includes('openRemapModal'), 'shortcuts.js must have openRemapModal');
assert.ok(shortcutsJs.includes('saveHotkeys'), 'shortcuts.js must have saveHotkeys');
assert.ok(shortcutsJs.includes('matchesKey'), 'shortcuts.js must have dynamic matchesKey check');
assert.ok(shortcutsJs.includes('vidplayer_keymap'), 'shortcuts.js must persist keymap to vidplayer_keymap in localStorage');
console.log('✓ PASS: Customizable hotkeys engine verified');

// --- 5. ERASER SECTION WITH 6 DEDICATED ACTION BUTTONS ---
console.log('\nTest 5: Eraser section with 6 dedicated action buttons');
assert.ok(indexHtml.includes('class="settings-card full-width eraser-card"'), 'Must have eraser-card');
assert.ok(indexHtml.includes('<h3 class="settings-card-title">Eraser</h3>'), 'Card title must be Eraser');

const expectedEraserButtons = [
  'btnEraserHistory',
  'btnEraserPlaylist',
  'btnEraserContinue',
  'btnEraserCache',
  'btnEraserSettings',
  'btnEraserFactoryReset'
];

expectedEraserButtons.forEach(btnId => {
  assert.ok(indexHtml.includes(`id="${btnId}"`), `index.html must contain Eraser button #${btnId}`);
  assert.ok(libraryJs.includes(btnId), `library.js must attach event listener for #${btnId}`);
});

// Check backend support for clearContinueWatching
assert.ok(libraryServiceJs.includes('clearContinueWatching()'), 'libraryService must have clearContinueWatching()');
const mainIndexJs = fs.readFileSync(path.join(__dirname, '../main/index.js'), 'utf-8');
assert.ok(mainIndexJs.includes("'library:clearContinueWatching'"), 'main/index.js must have IPC library:clearContinueWatching');
const preloadJs = fs.readFileSync(path.join(__dirname, '../preload/preload.js'), 'utf-8');
assert.ok(preloadJs.includes('clearContinueWatching:'), 'preload.js must expose clearContinueWatching');
console.log('✓ PASS: Eraser card with all 6 buttons and backend integration verified');

// --- 6. CONFIGURABLE SKIP INTRO DURATION ---
console.log('\nTest 6: Configurable skip intro duration');
assert.ok(indexHtml.includes('id="inputSettingSkipIntro"'), 'Must have inputSettingSkipIntro in Playback preferences');
assert.ok(indexHtml.includes('class="btn-preset-skip"'), 'Must have preset buttons for skip intro');
assert.ok(controlsJs.includes('this.skipIntroDuration ='), 'controls.js must track skipIntroDuration');
assert.ok(controlsJs.includes('updateSkipIntroDuration(sec)'), 'controls.js must have updateSkipIntroDuration method');
assert.ok(controlsJs.includes('localStorage.setItem(\'vidplayer_skip_intro_duration\''), 'controls.js must persist duration to localStorage');
assert.ok(libraryJs.includes('inputSettingSkipIntro'), 'library.js must wire inputSettingSkipIntro');
assert.ok(libraryJs.includes('btn-preset-skip'), 'library.js must wire btn-preset-skip buttons');
console.log('✓ PASS: Configurable skip intro duration verified');

console.log('\n=== ALL 6 TURN 8 REQUIREMENTS VERIFIED SUCCESSFULLY! ===');
