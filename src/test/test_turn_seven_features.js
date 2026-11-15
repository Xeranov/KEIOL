/**
 * Test Suite for Turn 7 Features:
 * 1. Donghua 9:16 aspect ratio & absolute poster URL resolution
 * 2. Navbar order: Beranda, Anime & Donghua, Film & Series, Unduhan, Pengaturan
 * 3. Unified single download folder \download
 * 4. Tambahkan ke Daftar Putar adds item to Watchlist (even before played)
 * 5. Hide filter/subnav bar when inside detail view
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== RUNNING TURN 7 FEATURES VERIFICATION ===');

// --- 1. DONGHUA ASPECT RATIO 9:16 & SCRAPING RESOLUTION ---
console.log('\nTest 1: Donghua 9:16 aspect ratio & URL resolution');
const galleryCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/gallery.css'), 'utf-8');
assert.ok(galleryCss.includes('aspect-ratio: 9 / 16;'), 'gallery.css must set .donghua-banner-media aspect-ratio to 9 / 16');
assert.ok(galleryCss.includes('.donghua-banner-slider .donghua-banner-card'), 'gallery.css must style slider cards');

const anichinService = require('../main/anichinService');
assert.strictEqual(typeof anichinService.resolveUrl, 'function', 'anichinService must have resolveUrl function');
const resolvedTest = anichinService.resolveUrl('/storage/media/2026/10/test.webp');
assert.ok(resolvedTest.includes('/storage/media/2026/10/test.webp') && (resolvedTest.startsWith('https://ani-chin.id') || resolvedTest.startsWith('https://anichin.ro')), 'resolveUrl must prefix relative url with baseUrl');
console.log('✓ PASS: Donghua 9:16 aspect ratio and resolveUrl verified');

// --- 2. NAVBAR TABS ORDER & RENAMING ---
console.log('\nTest 2: Navbar tabs order: Beranda, Anime & Donghua, Film & Series, Unduhan, Pengaturan');
const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf-8');
const netflixTabsMatch = indexHtml.match(/<div class="netflix-tabs">([\s\S]*?)<\/div>/) || indexHtml.match(/<aside class="app-sidebar"[^>]*>([\s\S]*?)<\/aside>/);
assert.ok(netflixTabsMatch, 'navigation container must exist');
const tabsHtml = netflixTabsMatch[1];

// Find primary visible buttons in navigation
const buttonRegex = /<button([^>]+id="([^"]+)"[^>]*)>([\s\S]*?)<\/button>/gi;
const visibleTabs = [];
const primaryTabIds = ['tabHome', 'tabWeb', 'tabIdlix', 'tabDownloads', 'tabSettings'];
let m;
while ((m = buttonRegex.exec(tabsHtml)) !== null) {
  const btnOpeningTag = m[1];
  const btnId = m[2];
  const btnContent = m[3];
  const isHidden = btnOpeningTag.includes('display:none') || /\bhidden\b/.test(btnOpeningTag);
  if (!isHidden && primaryTabIds.includes(btnId)) {
    visibleTabs.push({ id: btnId, text: btnContent.replace(/<[^>]+>/g, '').trim() });
  }
}

console.log('Visible tabs found:', visibleTabs);
assert.strictEqual(visibleTabs.length, 5, 'Must have exactly 5 visible primary tabs');
assert.strictEqual(visibleTabs[0].id, 'tabHome', 'Tab 1 must be tabHome (Beranda)');
assert.strictEqual(visibleTabs[0].text, 'Beranda');

assert.strictEqual(visibleTabs[1].id, 'tabWeb', 'Tab 2 must be tabWeb (Anime & Donghua)');
assert.ok(visibleTabs[1].text.includes('Anime & Donghua') || visibleTabs[1].text.includes('Anime &amp; Donghua'), 'Tab 2 text must be Anime & Donghua');

assert.strictEqual(visibleTabs[2].id, 'tabIdlix', 'Tab 3 must be tabIdlix (Film & Series)');
assert.ok(visibleTabs[2].text.includes('Film & Series') || visibleTabs[2].text.includes('Film &amp; Series'), 'Tab 3 text must be Film & Series');

assert.strictEqual(visibleTabs[3].id, 'tabDownloads', 'Tab 4 must be tabDownloads (Unduhan)');
assert.ok(visibleTabs[3].text.includes('Unduhan'));

assert.strictEqual(visibleTabs[4].id, 'tabSettings', 'Tab 5 must be tabSettings (Pengaturan)');
assert.strictEqual(visibleTabs[4].text, 'Pengaturan');
console.log('✓ PASS: Navbar order is correctly [Beranda, Anime & Donghua, Film & Series, Unduhan, Pengaturan]');

// --- 3. UNIFIED DOWNLOAD FOLDER \download ---
console.log('\nTest 3: Single unified download folder');
const libraryService = require('../main/libraryService');
if (fs.existsSync(libraryService.configFile)) {
  try { fs.unlinkSync(libraryService.configFile); } catch (e) {}
}
const defaultDlPath = libraryService.loadDownloadPath();
assert.ok(defaultDlPath.endsWith('download'), `loadDownloadPath must default to single folder ending in "download" (got ${defaultDlPath})`);
const defaultLibPath = libraryService.loadLibraryPath();
assert.ok(defaultLibPath.endsWith('download'), `loadLibraryPath must default to single folder ending in "download" (got ${defaultLibPath})`);
console.log('✓ PASS: Single unified download folder verified');

// --- 4. TAMBAHKAN KE DAFTAR PUTAR (WATCHLIST) PERSISTENCE ---
console.log('\nTest 4: Bookmark persists to vidplayer_watchlist and loads into Daftar Putar');
const idlixJs = fs.readFileSync(path.join(__dirname, '../renderer/js/idlix.js'), 'utf-8');
assert.ok(idlixJs.includes('vidplayer_watchlist'), 'idlix.js must write to vidplayer_watchlist');
assert.ok(idlixJs.includes('vidplayer:watchlist-updated'), 'idlix.js must dispatch vidplayer:watchlist-updated event');

const libJs = fs.readFileSync(path.join(__dirname, '../renderer/js/library.js'), 'utf-8');
assert.ok(libJs.includes('vidplayer_watchlist'), 'library.js must read vidplayer_watchlist');
assert.ok(libJs.includes('explicitWatchlist'), 'library.js must process explicitWatchlist in renderPlaylistTab');
assert.ok(libJs.includes('vidplayer:watchlist-updated'), 'library.js must listen for vidplayer:watchlist-updated');
console.log('✓ PASS: Watchlist bookmark persistence logic verified');

// --- 5. HIDE SUBNAV FILTER BAR IN DETAIL VIEW ---
console.log('\nTest 5: Hide subnav/filter bar in detail view');
assert.ok(idlixJs.includes("const subnavBar = this.section?.querySelector('.idlix-subnav-bar')"), 'idlix.js must query .idlix-subnav-bar');
assert.ok(idlixJs.includes("subnavBar.classList.add('hidden')"), 'openDetail must hide subnav bar');
assert.ok(idlixJs.includes("subnavBar.classList.remove('hidden')"), 'closeDetail must restore subnav bar');

const otakuJs = fs.readFileSync(path.join(__dirname, '../renderer/js/otakudesu.js'), 'utf-8');
assert.ok(otakuJs.includes("this.webSubnavBar.classList.add('hidden')"), 'openSeriesDetailTab must hide webSubnavBar');
assert.ok(otakuJs.includes("this.webSubnavBar.classList.remove('hidden')"), 'closeSeriesDetail must restore webSubnavBar');
console.log('✓ PASS: Subnav filter bar hidden in detail view verified');

console.log('\n=== ALL 5 USER REQUIREMENTS VERIFIED SUCCESSFULLY! ===');
