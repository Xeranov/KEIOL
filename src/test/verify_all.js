const { spawnSync } = require('child_process');
const path = require('path');

console.log('==================================================');
console.log('VidPlayer: Running Full Verification Test Suite');
console.log('==================================================\n');

// 1. Run Core Binaries, Probe, and Media Server tests
console.log('STEP 1: Testing Binaries, Probing, and Stream Server...');
const step1 = spawnSync(process.execPath, [path.join(__dirname, 'verify.js')], {
  stdio: 'inherit'
});

if (step1.status !== 0) {
  console.error('\n❌ Step 1 failed with exit code:', step1.status);
  process.exit(step1.status || 1);
}

// 2. Run Interactive Element Click-Through in Electron
console.log('\nSTEP 2: Testing Electron DOM, Components, and Click-Through...');
const electronBin = path.join(__dirname, '../../node_modules/electron/dist/electron.exe');
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const step2 = spawnSync(electronBin, [path.join(__dirname, 'clickthrough_verify.js')], {
  env,
  stdio: 'inherit'
});

if (step2.status !== 0) {
  console.error('\n❌ Step 2 failed with exit code:', step2.status);
  process.exit(step2.status || 1);
}

// 3. Run User Improvements Verification (Fullscreen, Taskbar, 2X Auto-hide, Anime Gallery, Resume)
console.log('\nSTEP 3: Testing User Improvements (Fullscreen, Auto-Hide 2X, Anime Gallery, Resume)...');
const step3 = spawnSync(electronBin, [path.join(__dirname, 'test_improvements.js')], {
  env,
  stdio: 'inherit'
});

if (step3.status !== 0) {
  console.error('\n❌ Step 3 failed with exit code:', step3.status);
  process.exit(step3.status || 1);
}

// 4. Run New Redesign & User Improvements Verification (Top Back button, Explorer folder, Netflix Episode Gallery, Logo, Hide Scrollbar)
console.log('\nSTEP 4: Testing Redesign & User Features (Back button, Explorer integration, Netflix Episode Gallery, YTMusic logo, Hide slider)...');
const step4 = spawnSync(electronBin, [path.join(__dirname, 'test_redesign_features.js')], {
  env,
  stdio: 'inherit'
});

if (step4.status !== 0) {
  console.error('\n❌ Step 4 failed with exit code:', step4.status);
  process.exit(step4.status || 1);
}

// 5. Run Otakudesu, Downloader, and Web Tab Integration Tests
console.log('\nSTEP 5: Testing Otakudesu Scraper & Service...');
const step5a = spawnSync(process.execPath, [path.join(__dirname, 'test_otakudesu_service.js')], {
  stdio: 'inherit'
});
if (step5a.status !== 0) {
  console.error('\n❌ Step 5 (Otakudesu Service) failed with exit code:', step5a.status);
  process.exit(step5a.status || 1);
}

console.log('\nSTEP 6: Testing Download Manager & Download Folder Settings...');
const step5b = spawnSync(process.execPath, [path.join(__dirname, 'test_download_manager.js')], {
  stdio: 'inherit'
});
if (step5b.status !== 0) {
  console.error('\n❌ Step 6 (Download Manager) failed with exit code:', step5b.status);
  process.exit(step5b.status || 1);
}

console.log('\nSTEP 7: Testing Web Tab & Otakudesu Netflix Showcase in Electron...');
const step5c = spawnSync(electronBin, [path.join(__dirname, 'test_web_integration.js')], {
  env,
  stdio: 'inherit'
});
if (step5c.status !== 0) {
  console.error('\n❌ Step 7 (Web Tab Integration) failed with exit code:', step5c.status);
  process.exit(step5c.status || 1);
}

console.log('\nSTEP 8: Testing 5 User Fixes & New Features (Shortcuts, Codecs, Status Drawer, Slider)...');
const step8 = spawnSync(process.execPath, [path.join(__dirname, 'test_new_fixes.js')], {
  stdio: 'inherit'
});
if (step8.status !== 0) {
  console.error('\n❌ Step 8 (New Fixes) failed with exit code:', step8.status);
  process.exit(step8.status || 1);
}

console.log('\nSTEP 9: Testing Error Modal, Debug Codes & Streaming Playback Fixes...');
const step9 = spawnSync(process.execPath, [path.join(__dirname, 'test_error_and_streaming_fixes.js')], {
  stdio: 'inherit'
});
if (step9.status !== 0) {
  console.error('\n❌ Step 9 (Error & Streaming Fixes) failed with exit code:', step9.status);
  process.exit(step9.status || 1);
}

console.log('\nSTEP 10: Testing Slime S4 Mirror Fallback & HLS Transmuxing...');
const step10 = spawnSync(process.execPath, [path.join(__dirname, 'test_slime_and_mirrors.js')], {
  stdio: 'inherit'
});
if (step10.status !== 0) {
  console.error('\n❌ Step 10 (Slime S4 & Mirror Fallback) failed with exit code:', step10.status);
  process.exit(step10.status || 1);
}

console.log('\nSTEP 11: Testing Stream Click Interaction & Loading Feedback...');
const step11 = spawnSync(process.execPath, [path.join(__dirname, 'test_loading_interaction.js')], {
  stdio: 'inherit'
});
if (step11.status !== 0) {
  console.error('\n❌ Step 11 (Loading Interaction) failed with exit code:', step11.status);
  process.exit(step11.status || 1);
}

console.log('\nSTEP 12: Testing KEIOL System Tray, Update Logic & Icon Assets...');
const step12 = spawnSync(process.execPath, [path.join(__dirname, 'test_tray_and_updater.js')], {
  stdio: 'inherit'
});
if (step12.status !== 0) {
  console.error('\n❌ Step 12 (KEIOL Tray & Updater) failed with exit code:', step12.status);
  process.exit(step12.status || 1);
}

console.log('\nSTEP 13: Testing Ani-Chin Integration & 10 User Fixes...');
const step13 = spawnSync(process.execPath, [path.join(__dirname, 'test_anichin_and_fixes.js')], {
  stdio: 'inherit'
});
if (step13.status !== 0) {
  console.error('\n❌ Step 13 (Ani-Chin & User Fixes) failed with exit code:', step13.status);
  process.exit(step13.status || 1);
}

console.log('\nSTEP 14: Testing 11 User Fixes & Redesign Features...');
const step14 = spawnSync(process.execPath, [path.join(__dirname, 'test_11_fixes.js')], {
  stdio: 'inherit'
});
if (step14.status !== 0) {
  console.error('\n❌ Step 14 (11 Fixes & Features) failed with exit code:', step14.status);
  process.exit(step14.status || 1);
}

console.log('\nSTEP 15: Testing New Tab Detail & UX Improvements...');
const step15 = spawnSync(process.execPath, [path.join(__dirname, 'test_new_tab_and_improvements.js')], {
  stdio: 'inherit'
});
if (step15.status !== 0) {
  console.error('\n❌ Step 15 (New Tab & UX Improvements) failed with exit code:', step15.status);
  process.exit(step15.status || 1);
}

console.log('\nSTEP 16: Testing AniSkip Black Clover Season 2 & Continuous Anime Offsets...');
const step16 = spawnSync(process.execPath, [path.join(__dirname, 'test_verify_aniskip_fix.js')], {
  stdio: 'inherit'
});
if (step16.status !== 0) {
  console.error('\n❌ Step 16 (AniSkip Offsets) failed with exit code:', step16.status);
  process.exit(step16.status || 1);
}

console.log('\nSTEP 17: Testing Otakudesu Older Anime Streaming & Iframe Embed Fallback...');
const step17 = spawnSync(electronBin, [path.join(__dirname, 'test_verify_older_streaming.js')], {
  env,
  stdio: 'inherit'
});
if (step17.status !== 0) {
  console.error('\n❌ Step 17 (Older Anime Streaming) failed with exit code:', step17.status);
  process.exit(step17.status || 1);
}

console.log('\nSTEP 18: Testing App Startup Loading Screen & Instant Web Tab Preload...');
const step18 = spawnSync(electronBin, [path.join(__dirname, 'test_verify_startup_and_web.js')], {
  env,
  stdio: 'inherit'
});
if (step18.status !== 0) {
  console.error('\n❌ Step 18 (Startup Loading & Web Preload) failed with exit code:', step18.status);
  process.exit(step18.status || 1);
}

console.log('\nSTEP 19: Testing Idlix Movies & TV Series Integration (Catalog, Detail, Search, Stream Pre-unlock)...');
const step19 = spawnSync(process.execPath, [path.join(__dirname, 'test_idlix_service.js')], {
  stdio: 'inherit'
});
if (step19.status !== 0) {
  console.error('\n❌ Step 19 (Idlix Service & Stream) failed with exit code:', step19.status);
  process.exit(step19.status || 1);
}

console.log('\nSTEP 20: Testing Idlix Electron UI, Scrolling, Subnav Alignment & Popular Catalog...');
const step20 = spawnSync(electronBin, [path.join(__dirname, 'test_idlix_electron.js')], {
  env,
  stdio: 'inherit'
});
if (step20.status !== 0) {
  console.error('\n❌ Step 20 (Idlix Electron UI) failed with exit code:', step20.status);
  process.exit(step20.status || 1);
}

console.log('\nSTEP 21: Testing All 15 Redesign & Refactor Requirements...');
const step21 = spawnSync(electronBin, [path.join(__dirname, 'test_redesign_full_15_points.js')], {
  env,
  stdio: 'inherit'
});
if (step21.status !== 0) {
  console.error('\n❌ Step 21 (All 15 Redesign Requirements) failed with exit code:', step21.status);
  process.exit(step21.status || 1);
}

console.log('\nSTEP 22: Testing 8 User Feedback Fixes (Cards, Sub-tabs, Detail, Grid)...');
const step22 = spawnSync(electronBin, [path.join(__dirname, 'test_redesign_8_feedback_points.js')], {
  env,
  stdio: 'inherit'
});
if (step22.status !== 0) {
  console.error('\n❌ Step 22 (8 User Feedback Fixes) failed with exit code:', step22.status);
  process.exit(step22.status || 1);
}

console.log('\nSTEP 23: Testing 10 New User Requirements & Fixes (Synchronization, Hard Refresh, Search, Sliders)...');
const step23 = spawnSync(electronBin, [path.join(__dirname, 'test_turn_eight_fixes.js')], {
  env,
  stdio: 'inherit'
});
if (step23.status !== 0) {
  console.error('\n❌ Step 23 (10 New User Requirements & Fixes) failed with exit code:', step23.status);
  process.exit(step23.status || 1);
}

console.log('\nSTEP 24: Testing 4 Turn 9 User Fixes & Optimizations (Card Sizes, Top Gap, Donghua Play, Navigation Performance)...');
const step24 = spawnSync(process.execPath, [path.join(__dirname, 'test_turn_nine_fixes.js')], {
  stdio: 'inherit'
});
if (step24.status !== 0) {
  console.error('\n❌ Step 24 (Turn 9 User Fixes) failed with exit code:', step24.status);
  process.exit(step24.status || 1);
}

console.log('\nSTEP 25: Testing Comic Library & Webtoon Reader Features (BacaKomik, Secret 18+ Easter Egg, Infinite Scroll, Memory Cleanup, Search)...');
const step25 = spawnSync(electronBin, [path.join(__dirname, 'test_comic_features.js')], {
  env,
  stdio: 'inherit'
});
if (step25.status !== 0) {
  console.error('\n❌ Step 25 (Comic Features) failed with exit code:', step25.status);
  process.exit(step25.status || 1);
}

console.log('\nSTEP 26: Testing Idlix 1-Hour Token Auto-Renewal & Seamless Segment Streaming...');
const step26 = spawnSync(process.execPath, [path.join(__dirname, 'test_idlix_token_renewal.js')], {
  stdio: 'inherit'
});
if (step26.status !== 0) {
  console.error('\n❌ Step 26 (Idlix Token Renewal) failed with exit code:', step26.status);
  process.exit(step26.status || 1);
}

console.log('\nSTEP 27: Testing Volume Booster (up to 200%), Brightness Booster, Space Hold 2x & Mouse Move Autohide...');
const step27 = spawnSync(process.execPath, [path.join(__dirname, 'test_boosters_and_gestures.js')], {
  stdio: 'inherit'
});
if (step27.status !== 0) {
  console.error('\n❌ Step 27 (Boosters & Gestures) failed with exit code:', step27.status);
  process.exit(step27.status || 1);
}

console.log('\n==================================================');
console.log('🎉 ALL 27 TEST SUITES PASSED: READY FOR PRODUCTION USE!');
console.log('==================================================');



