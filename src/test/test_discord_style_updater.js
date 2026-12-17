/**
 * Test Suite for Discord-Style Silent Updater
 * 1. Titlebar download/update button beside minimize in index.html
 * 2. Discord green styling and pulse animation in player.css
 * 3. Silent download in updateService.js without unprompted popup
 * 4. isUpdateReady and getUpdateInfo methods in updateService.js
 * 5. Preload and IPC updater:get-status / install-and-restart integration
 * 6. UI event wiring for titlebar button, silent updates, and seamless restart in app.js
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== RUNNING DISCORD-STYLE SILENT UPDATER VERIFICATION ===');

const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf-8');
const updateServiceJs = fs.readFileSync(path.join(__dirname, '../main/updateService.js'), 'utf-8');
const mainIndexJs = fs.readFileSync(path.join(__dirname, '../main/index.js'), 'utf-8');
const preloadJs = fs.readFileSync(path.join(__dirname, '../preload/preload.js'), 'utf-8');
const appJs = fs.readFileSync(path.join(__dirname, '../renderer/js/app.js'), 'utf-8');
const playerCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/player.css'), 'utf-8');
const modalsCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/modals.css'), 'utf-8');

// --- 1. TITLEBAR UPDATE BUTTON BESIDE MINIMIZE ---
console.log('\nTest 1: Titlebar download button located beside minimize');
assert.ok(indexHtml.includes('id="btnTitlebarUpdateReady"'), 'Must have btnTitlebarUpdateReady in index.html');
const windowControlsSection = indexHtml.match(/<div class="window-controls">([\s\S]*?)<\/div>/);
assert.ok(windowControlsSection, 'Must contain window-controls container');
const winControlsHtml = windowControlsSection[1];

// Verify btnTitlebarUpdateReady is placed directly before btnWinMinimize
const updateBtnIndex = winControlsHtml.indexOf('id="btnTitlebarUpdateReady"');
const minimizeBtnIndex = winControlsHtml.indexOf('id="btnWinMinimize"');
assert.ok(updateBtnIndex !== -1, 'btnTitlebarUpdateReady must be in window-controls');
assert.ok(minimizeBtnIndex !== -1, 'btnWinMinimize must be in window-controls');
assert.ok(updateBtnIndex < minimizeBtnIndex, 'btnTitlebarUpdateReady must be placed immediately before btnWinMinimize (beside minimize)');
console.log('✓ PASS: Titlebar button is properly positioned beside minimize');

// --- 2. CSS STYLING & ANIMATIONS ---
console.log('\nTest 2: Discord-style styling and pulse animation');
assert.ok(playerCss.includes('.btn-titlebar-update'), 'player.css must define .btn-titlebar-update');
assert.ok(playerCss.includes('#23a55a'), 'player.css must use Discord green accent #23a55a');
assert.ok(playerCss.includes('updatePulse'), 'player.css must include updatePulse keyframes');
assert.ok(modalsCss.includes('.btn-update-ready'), 'modals.css must include .btn-update-ready');
assert.ok(modalsCss.includes('.update-badge.badge-ready'), 'modals.css must include .badge-ready');
console.log('✓ PASS: Discord styling, green accents, and pulsing animations verified');

// --- 3. SILENT BACKGROUND DOWNLOAD IN UPDATE SERVICE ---
console.log('\nTest 3: Silent background download in updateService.js');
assert.ok(updateServiceJs.includes('silent: !manual'), 'updateService must set silent flag for non-manual checks');
assert.ok(updateServiceJs.includes('this.startDownload()'), 'updateService must trigger startDownload() when update is found');
assert.ok(updateServiceJs.includes('isUpdateReady()'), 'updateService must have isUpdateReady() method');
assert.ok(updateServiceJs.includes('getUpdateInfo()'), 'updateService must have getUpdateInfo() method');
assert.ok(updateServiceJs.includes("['/S', '--updated', '--force-run']"), 'updateService must pass /S silent flag to NSIS installer');
console.log('✓ PASS: Silent download logic and /S installer args verified');

// --- 4. IPC AND PRELOAD BINDINGS ---
console.log('\nTest 4: IPC and Preload bindings for update status and restart');
assert.ok(mainIndexJs.includes("'updater:get-status'"), 'main/index.js must have updater:get-status IPC handler');
assert.ok(mainIndexJs.includes("'updater:install-and-restart'"), 'main/index.js must have updater:install-and-restart IPC handler');
assert.ok(mainIndexJs.includes('updateService.installOnQuit()'), 'main/index.js must call updateService.installOnQuit() on before-quit');
assert.ok(preloadJs.includes('getUpdateStatus:'), 'preload.js must expose getUpdateStatus');
assert.ok(preloadJs.includes('installUpdateAndRestart:'), 'preload.js must expose installUpdateAndRestart');
console.log('✓ PASS: IPC handlers and preload exposure verified');

// --- 5. RENDERER APP.JS EVENT HANDLING & RESTART ACTIONS ---
console.log('\nTest 5: Renderer app.js event handling for silent updates & restart');
assert.ok(appJs.includes('btnTitlebarUpdateReady'), 'app.js must reference btnTitlebarUpdateReady');
assert.ok(appJs.includes('showUpdateReadyPrompt'), 'app.js must have showUpdateReadyPrompt function');
assert.ok(appJs.includes('if (data.silent)'), 'app.js must check data.silent and not open modal unprompted');
assert.ok(appJs.includes('btnTitlebarUpdateReady.classList.remove(\'hidden\')'), 'app.js must reveal titlebar button when download completes');
assert.ok(appJs.includes('window.electronAPI.installUpdateAndRestart()'), 'app.js must call installUpdateAndRestart on confirm');
console.log('✓ PASS: Renderer app.js silent updater events and titlebar button actions verified');

console.log('\n=== ALL DISCORD-STYLE UPDATER TESTS PASSED SUCCESSFULLY! ===');
