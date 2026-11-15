/**
 * Test Suite: Turn 9 User Fixes & Performance Optimization Verification
 * 1. Donghua card size in Beranda and Search matches Anime & Donghua tab (170px)
 * 2. Daftar Anime (A-Z) sticky gap eliminated (top: 0, touching window bar)
 * 3. Donghua card click loads full episodes list and streaming / download options work
 * 4. Rapid tab switching stability, cancellation tokens, and debouncing
 */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function runTurnNineTests() {
  console.log('==================================================');
  console.log('VIDPLAYER: VERIFYING TURN 9 FIXES & OPTIMIZATIONS');
  console.log('==================================================\n');

  // ----------------------------------------------------
  // TEST 1: Donghua Card Size in Beranda & Search
  // ----------------------------------------------------
  console.log('--- TEST 1: Donghua Card Size in Beranda & Search ---');
  const galleryCssPath = path.join(__dirname, '../renderer/styles/gallery.css');
  const galleryCss = fs.readFileSync(galleryCssPath, 'utf8');

  // Verify .home-slider .donghua-banner-card is 170px (not 280px)
  const homeDonghuaCardMatch = galleryCss.match(/\.home-slider\s+(?:\.donghua-banner-slider\s+)?\.donghua-banner-card[\s\S]*?\{([\s\S]*?)\}/i);
  assert(homeDonghuaCardMatch, 'CSS rule for .home-slider .donghua-banner-card must exist');
  assert(homeDonghuaCardMatch[1].includes('170px'), 'Home donghua card width must be 170px (matching anime tab)');
  assert(!homeDonghuaCardMatch[1].includes('280px'), 'Home donghua card width must not be 280px');

  // Verify .search-horizontal-slider .donghua-banner-card is 170px
  const searchDonghuaCardMatch = galleryCss.match(/\.search-horizontal-slider\s+(?:\.donghua-banner-slider\s+)?\.donghua-banner-card[\s\S]*?\{([\s\S]*?)\}/i);
  assert(searchDonghuaCardMatch, 'CSS rule for .search-horizontal-slider .donghua-banner-card must exist');
  assert(searchDonghuaCardMatch[1].includes('170px'), 'Search donghua card width must be 170px');
  assert(!searchDonghuaCardMatch[1].includes('280px'), 'Search donghua card width must not be 280px');

  // Verify #searchGridDonghua grid-template-columns has minmax(160px, 1fr)
  const searchGridDonghuaMatch = galleryCss.match(/#searchGridDonghua[\s\S]*?\{([\s\S]*?)\}/i);
  assert(searchGridDonghuaMatch, 'CSS rule for #searchGridDonghua must exist');
  assert(searchGridDonghuaMatch[1].includes('minmax(160px, 1fr)'), 'Search donghua grid columns must use minmax(160px, 1fr)');

  console.log('✓ PASS: Donghua cards in Beranda and Search are styled to 170px / minmax(160px, 1fr)');

  // ----------------------------------------------------
  // TEST 2: Daftar Anime (A-Z) Top Gap Fix
  // ----------------------------------------------------
  console.log('\n--- TEST 2: Daftar Anime (A-Z) Sticky Top Gap Elimination ---');
  const alphabetNavMatch = galleryCss.match(/\.alphabet-nav-wrap[\s\S]*?\{([\s\S]*?)\}/i);
  assert(alphabetNavMatch, 'CSS rule for .alphabet-nav-wrap must exist');
  assert(alphabetNavMatch[1].includes('top: 0'), '.alphabet-nav-wrap sticky top must be 0 (no 57px navbar gap)');
  assert(!alphabetNavMatch[1].includes('top: 57px'), '.alphabet-nav-wrap must not have obsolete 57px navbar offset');

  console.log('✓ PASS: .alphabet-nav-wrap sticky top is 0 (seamlessly touches titlebar, no gap)');

  // ----------------------------------------------------
  // TEST 3: Donghua Detail & Episode Playback Fix
  // ----------------------------------------------------
  console.log('\n--- TEST 3: Ani-Chin Donghua Detail & Playback Episode Resolution ---');
  const anichinService = require('../main/anichinService.js');
  assert(anichinService, 'anichinService must be loadable');

  // Verify dynamic / updated baseUrl
  assert(anichinService.baseUrl.startsWith('http'), 'anichinService baseUrl must be a valid HTTP URL');

  // Verify getOngoing returns items
  const ongoing = await anichinService.getOngoing(1);
  assert(ongoing && Array.isArray(ongoing.animeList) && ongoing.animeList.length > 0, 'anichinService.getOngoing must return animeList');
  const firstDonghua = ongoing.animeList[0];
  assert(firstDonghua && firstDonghua.url, 'First donghua must have a valid URL');
  console.log(`  Sample Ongoing Donghua: "${firstDonghua.title}" (${firstDonghua.url})`);

  // Verify getDetail parses episodes for this donghua
  const detail = await anichinService.getDetail(firstDonghua.url);
  assert(detail, 'anichinService.getDetail must return detail object');
  assert(detail.title, 'Donghua detail must have a title');
  assert(Array.isArray(detail.episodes), 'Donghua detail must have episodes array');
  assert(detail.episodes.length > 0, `Donghua detail must have episodes (found ${detail.episodes.length})`);
  console.log(`  Detail Title: "${detail.title}", Total Episodes parsed: ${detail.episodes.length}`);

  // Verify episode stream / server extraction
  const firstEp = detail.episodes[0];
  assert(firstEp && firstEp.url, 'First episode must have URL');
  const streamData = await anichinService.getEpisodeStream(firstEp.url);
  assert(streamData, 'anichinService.getEpisodeStream must return stream data');
  assert(streamData.streamUrl || (streamData.downloadOptions && streamData.downloadOptions.length > 0), 'Must have streamUrl or downloadOptions');
  console.log(`  Stream Extraction: ${streamData.streamUrl ? 'Stream URL ready (' + streamData.streamUrl.slice(0, 45) + '...)' : 'Download options: ' + streamData.downloadOptions.length}`);

  console.log('✓ PASS: Donghua detail successfully provides full episode list and playable stream data');

  // ----------------------------------------------------
  // TEST 4: Tab Switch Debouncing & Cancellation Token Architecture
  // ----------------------------------------------------
  console.log('\n--- TEST 4: Tab Switch Debouncing, Optimization & Token Cancellation ---');
  const libraryJsPath = path.join(__dirname, '../renderer/js/library.js');
  const libraryJs = fs.readFileSync(libraryJsPath, 'utf8');

  // Verify sequence token handling in switchNavTab
  assert(libraryJs.includes('this._navSequence'), 'library.js must track this._navSequence for cancellation');
  assert(libraryJs.includes('if (this.activeNav === tabName && !force)'), 'library.js must debounce/prevent duplicate switchNavTab if tab already active');
  assert(libraryJs.includes('loadHomePromoRows(navSeq'), 'loadHomePromoRows must respect navSeq token');
  assert(libraryJs.includes('this._homePromoLoaded'), 'library.js must cache home promo rows to avoid redundant network fetching');

  const otakudesuJsPath = path.join(__dirname, '../renderer/js/otakudesu.js');
  const otakudesuJs = fs.readFileSync(otakudesuJsPath, 'utf8');
  assert(otakudesuJs.includes('this._subTabSequence'), 'otakudesu.js must track this._subTabSequence');
  assert(otakudesuJs.includes('this.currentRenderedSubTab === targetSub'), 'otakudesu.js onTabActivated must not re-fetch if already rendered');

  const idlixJsPath = path.join(__dirname, '../renderer/js/idlix.js');
  const idlixJs = fs.readFileSync(idlixJsPath, 'utf8');
  assert(idlixJs.includes('this._loadSeq'), 'idlix.js must track this._loadSeq');
  assert(idlixJs.includes('this.currentRenderedSubTab !== this.currentSubTab'), 'idlix.js onTabActivated must not re-fetch if catalog already loaded');

  console.log('✓ PASS: Tab switching has cancellation tokens, debouncing, and redundant fetch caching');

  console.log('\n==================================================');
  console.log('🎉 ALL 4 USER FIXES VERIFIED SUCCESSFULLY (100%)!');
  console.log('==================================================');
}

runTurnNineTests().catch(err => {
  console.error('\n❌ Turn 9 Verification Failed:', err);
  process.exit(1);
});
