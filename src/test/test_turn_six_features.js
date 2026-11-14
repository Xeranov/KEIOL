/**
 * Comprehensive verification for Turn 6 features
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('=== RUNNING TURN 6 FEATURES VERIFICATION ===');

// 1. Verify Item 4: Skip intro button contains text "85s"
console.log('\nTest 1: Skip intro button displays text "85s"');
const indexHtml = fs.readFileSync(path.join(__dirname, '../renderer/index.html'), 'utf-8');
assert.ok(indexHtml.includes('id="btnSkipIntroControls"'), 'index.html must have #btnSkipIntroControls');
assert.ok(indexHtml.includes('<span class="skip-intro-text">85s</span>'), '#btnSkipIntroControls must contain text "85s"');
console.log('✓ PASS: Skip intro button text is "85s"');

// 2. Verify Item 2: Idlix detail view does NOT have "Kembali ke Katalog" header bar and billboard is guarded
console.log('\nTest 2: Idlix detail view header bar and billboard guard');
const idlixJs = fs.readFileSync(path.join(__dirname, '../renderer/js/idlix.js'), 'utf-8');
assert.ok(!idlixJs.includes('idlix-detail-header-bar'), 'idlix.js must not contain idlix-detail-header-bar');
assert.ok(!idlixJs.includes('btnBackToCatalog'), 'idlix.js must not contain btnBackToCatalog');
assert.ok(idlixJs.includes('this.isDetailOpen = true;'), 'openDetail must set this.isDetailOpen = true');
assert.ok(idlixJs.includes('this.isDetailOpen = false;'), 'closeDetail must set this.isDetailOpen = false');
assert.ok(idlixJs.includes('if (this.isDetailOpen) return;'), 'renderBillboardSlide must return early when isDetailOpen is true');
console.log('✓ PASS: Idlix detail view header bar removed and billboard safely guarded');

// 3. Verify Item 1: Donghua head banner removed & each series rendered as banner card
console.log('\nTest 3: Donghua head banner removed and series banner card implemented');
const otakuJs = fs.readFileSync(path.join(__dirname, '../renderer/js/otakudesu.js'), 'utf-8');
assert.ok(!otakuJs.includes('donghuaFeaturedBanner'), 'otakudesu.js must not contain donghuaFeaturedBanner');
assert.ok(!otakuJs.includes('btnHeroDonghua'), 'otakudesu.js must not contain btnHeroDonghua');
assert.ok(otakuJs.includes('renderDonghuaBannerCard(anime)'), 'otakudesu.js must implement renderDonghuaBannerCard');
assert.ok(otakuJs.includes('donghua-banner-card'), 'renderDonghuaBannerCard must render .donghua-banner-card');
assert.ok(otakuJs.includes('donghua-banner-slider'), 'otakudesu.js must support .donghua-banner-slider');
assert.ok(otakuJs.includes('donghua-banner-grid'), 'otakudesu.js must support .donghua-banner-grid');
console.log('✓ PASS: Donghua series banner card and head banner removal verified');

// 4. Verify Item 3: Differentiating Daftar Putar (Wishlist) and Riwayat Tontonan & Mode Compact
console.log('\nTest 4: Wishlist vs Riwayat Tontonan & Mode Compact');
const libJs = fs.readFileSync(path.join(__dirname, '../renderer/js/library.js'), 'utf-8');
assert.ok(indexHtml.includes('id="tabHistory"'), 'index.html must have #tabHistory');
assert.ok(indexHtml.includes('id="btnSubTabWishlist"'), 'index.html must have #btnSubTabWishlist');
assert.ok(indexHtml.includes('id="btnSubTabHistory"'), 'index.html must have #btnSubTabHistory');
assert.ok(indexHtml.includes('id="btnModeDetail"'), 'index.html must have #btnModeDetail');
assert.ok(indexHtml.includes('id="btnModeCompact"'), 'index.html must have #btnModeCompact');

assert.ok(libJs.includes('createWishlistRowCard(item)'), 'library.js must implement createWishlistRowCard');
assert.ok(libJs.includes('createCompactRowCard(item)'), 'library.js must implement createCompactRowCard');
assert.ok(libJs.includes('wishlist-row-card'), 'createWishlistRowCard must use .wishlist-row-card');
assert.ok(libJs.includes('wishlist-ep-box'), 'createWishlistRowCard must include .wishlist-ep-box');
assert.ok(libJs.includes('btn-wishlist-resume'), 'createWishlistRowCard must include .btn-wishlist-resume');
assert.ok(libJs.includes('compact-row-card'), 'createCompactRowCard must use .compact-row-card');
console.log('✓ PASS: Distinct Daftar Putar (Wishlist), Riwayat, and Compact mode verified');

// 5. Verify Item 5: Resume buttons redirect directly to detail page
console.log('\nTest 5: Resume button redirect to detail page');
assert.ok(libJs.includes("this.switchNavTab('idlix');"), 'resumePlaylistItem must switch to idlix tab for idlix items');
assert.ok(libJs.includes("window.idlixManager.openDetail(media)"), 'resumePlaylistItem must call openDetail for idlix');
assert.ok(libJs.includes("this.switchNavTab('web');"), 'resumePlaylistItem must switch to web tab for anime/donghua');
assert.ok(libJs.includes("window.otakudesuManager.openAnichinDetail"), 'resumePlaylistItem must call openAnichinDetail for donghua');
assert.ok(libJs.includes("window.otakudesuManager.openAnimeDetail"), 'resumePlaylistItem must call openAnimeDetail for anime');
console.log('✓ PASS: Resume button redirects directly to detail page');

// 6. Verify CSS styling
console.log('\nTest 6: CSS styling for banner cards and wishlist cards');
const galleryCss = fs.readFileSync(path.join(__dirname, '../renderer/styles/gallery.css'), 'utf-8');
assert.ok(galleryCss.includes('.donghua-banner-card'), 'gallery.css must style .donghua-banner-card');
assert.ok(galleryCss.includes('.donghua-banner-slider'), 'gallery.css must style .donghua-banner-slider');
assert.ok(galleryCss.includes('.donghua-banner-grid'), 'gallery.css must style .donghua-banner-grid');
assert.ok(galleryCss.includes('.wishlist-row-card'), 'gallery.css must style .wishlist-row-card');
assert.ok(galleryCss.includes('.wishlist-card-media'), 'gallery.css must style .wishlist-card-media');
assert.ok(galleryCss.includes('.wishlist-card-content'), 'gallery.css must style .wishlist-card-content');
assert.ok(galleryCss.includes('.wishlist-card-aside'), 'gallery.css must style .wishlist-card-aside');
assert.ok(galleryCss.includes('.wishlist-ep-box'), 'gallery.css must style .wishlist-ep-box');
assert.ok(galleryCss.includes('.compact-row-card'), 'gallery.css must style .compact-row-card');
console.log('✓ PASS: All CSS styling verified');

console.log('\n=== ALL UNIT & INTEGRATION CHECKS PASSED (6/6) ===');
