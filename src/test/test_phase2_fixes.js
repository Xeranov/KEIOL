const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

async function runUnitChecks() {
  console.log('=== Phase 2 Unit & Service Checks ===');

  // 1. Built-in 1.1.1.1 DoH resolver & SSRF protections
  const dohResolver = require('../main/dohResolver');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('127.0.0.1'), true, 'loopback must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('10.0.0.5'), true, '10.x private must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('192.168.1.1'), true, '192.168.x private must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('172.16.0.1'), true, '172.16.x private must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('169.254.169.254'), true, 'metadata IP must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('::1'), true, 'IPv6 loopback must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('::ffff:127.0.0.1'), true, 'IPv4-mapped loopback must be blocked');
  assert.strictEqual(dohResolver.isPrivateOrReservedIp('192.124.249.160'), false, 'public IP should be allowed');

  const mainIndex = read('src/main/index.js');
  const komiktapSvc = read('src/main/komiktapService.js');
  const mediaServer = read('src/main/mediaServer.js');
  assert(mainIndex.includes('configureHostResolver') && mainIndex.includes('https://1.1.1.1/dns-query'), 'Electron must enable 1.1.1.1 DoH');
  assert(komiktapSvc.includes("require('./dohResolver')") && komiktapSvc.includes('dohFetch'), 'Komiktap must use dohFetch 1.1.1.1 proxy');
  assert(mediaServer.includes("require('./dohResolver')") && mediaServer.includes('dohFetch') && mediaServer.includes('isPrivateOrReservedIp'), 'Image proxy must fallback to dohFetch and enforce SSRF');

  // 2. Comic Reader View Mode Dropdown & Page Mode + 1-page scroll/arrow nav
  const html = read('src/renderer/index.html');
  const comicCss = read('src/renderer/styles/comic.css');
  const comicJs = read('src/renderer/js/comicManager.js');
  assert(html.includes('id="comicViewModeDropdown"') && html.includes('id="comicViewModeMenu"'), 'Comic HUD must have view mode dropdown');
  assert(html.includes('data-view-mode="view-page"'), 'Dropdown must contain Satu Halaman (Page) option');
  assert(html.includes('id="chkComicPageStepNav"'), 'Dropdown must have configurable 1-page scroll/arrow toggle');
  assert(html.includes('id="btnComicAutoScroll"') && html.includes('id="comicAutoScrollMenu"') && html.includes('id="chkComicAdaptiveScroll"'), 'Comic HUD must have adaptive auto-scroll controls');
  assert(comicCss.includes('.comic-reader-canvas.view-page .comic-page-wrapper') && comicCss.includes('max-height: 100vh') && comicCss.includes('.comic-reader-view.is-page-snap'), 'Page mode CSS must be contiguous and apply scroll-snap magnet only on .is-page-snap');
  assert(comicJs.includes('"view-page"') && comicJs.includes('stepComicPage') && comicJs.includes('isPageStepNavigationEnabled') && comicJs.includes('analyzeCanvasTextDensity') && comicJs.includes('computeAdaptiveSpeedMultiplier'), 'ComicManager must implement contiguous Page mode, conditional snap, and adaptive text-aware auto-scroll');

  // 3. Anime loading UX like Film & non-blocking startup + speedup
  const appJs = read('src/renderer/js/app.js');
  const otakudesuJs = read('src/renderer/js/otakudesu.js');
  assert(!appJs.includes('await window.otakudesuManager.preloadWebCatalog'), 'App startup must not block on anime preload');
  assert(otakudesuJs.includes('preloadBackgroundTabs(false)'), 'Preload must defer heavy A-Z crawling for faster initial load');

  const playAniMatch = otakudesuJs.match(/async playAnichinEpisode\([\s\S]*?\n  \}/);
  const streamEpMatch = otakudesuJs.match(/async streamEpisode\([\s\S]*?\n  \}/);
  assert(playAniMatch && streamEpMatch, 'Anime/Donghua play methods must exist');
  assert(playAniMatch[0].includes('player:loading') && streamEpMatch[0].includes('player:loading'), 'Anime playback must use Film-style player:loading in player view');

  // 4. No bottom-right download toast notification on stream playback / auto-next
  assert(!playAniMatch[0].includes('Menghubungkan stream Donghua'), 'playAnichinEpisode must not show stream connect toast');
  assert(!streamEpMatch[0].includes('Menghubungkan stream untuk'), 'streamEpisode must not show stream connect toast');

  // 5. Comix SSR fast-path, extractChapterId fix, & Turnstile verification UI
  const comix = require('../main/comixService');
  assert.strictEqual(comix.extractChapterId('https://comix.ws/title/9k2ab-100th-regression/5543113-chapter-1-part-2'), '5543113', 'extractChapterId must ignore digits in title slug');
  const comixCode = read('src/main/comixService.js');
  const preloadCode = read('src/preload/preload.js');
  assert(comixCode.includes('fetchSsrPageJson') && comixCode.includes('openVerificationWindow') && comixCode.includes('COMIX_CAPTCHA_REQUIRED'), 'ComixService must support SSR fast-path & fail-fast Turnstile handling');
  assert(preloadCode.includes('comixOpenChallenge') && mainIndex.includes("ipcMain.handle('comix:openChallenge'"), 'IPC for interactive Comix verification must be wired');
  assert(comicJs.includes('renderComixVerificationPrompt'), 'ComicManager must render interactive Comix verification prompt');

  // 6. Comic Detail Modal switching fix across sources
  assert(comicJs.includes('this._detailRequestId') && comicJs.includes('hitCard._comicItem') && comicJs.includes('card._comicItem = item'), 'Comic detail modal must cancel stale requests and switch directly without closing X first');

  // 7. Ani-Chin updated search, HTTP 429 throttle/retry & dedup extraction
  const anichinCode = read('src/main/anichinService.js');
  assert(anichinCode.includes('/search?s=') && anichinCode.includes('/api/theme/search/suggestions?keyword='), 'Ani-Chin search must use updated /search?s= endpoint');
  assert(anichinCode.includes('normalizeKnownUrl') && anichinCode.includes('_fetchAnichinWithRetry') && anichinCode.includes('episodeStreamCache') && anichinCode.includes('inFlightEpisodeStreams'), 'Ani-Chin must normalize mirror URLs, cache/dedup streams, and handle HTTP 429 retry');

  const anichinSvc = require('../main/anichinService');
  const origUncached = anichinSvc._fetchEpisodeStreamUncached.bind(anichinSvc);
  let uncachedCallCount = 0;
  anichinSvc._fetchEpisodeStreamUncached = async (u) => {
    uncachedCallCount++;
    await new Promise(r => setTimeout(r, 25));
    return { streamUrl: 'https://example.com/ok.m3u8', streamType: 'hls', chosenServer: 'OK.ru', availableServers: [{ name: 'OK.ru', hash: 'h1', source: 'anichin' }] };
  };
  await Promise.all([
    anichinSvc.getEpisodeStream('https://anichin.ro/unit-dedup-ep-1/'),
    anichinSvc.getEpisodeStream('https://anichin.ro/unit-dedup-ep-1/'),
    anichinSvc.getEpisodeStream('https://anichin.ro/unit-dedup-ep-1/')
  ]);
  anichinSvc.episodeStreamCache.delete('https://anichin.ro/unit-dedup-ep-1/');
  anichinSvc._fetchEpisodeStreamUncached = origUncached;
  assert.strictEqual(uncachedCallCount, 1, 'Concurrent getEpisodeStream calls must deduplicate into 1 fetch');

  // 8. Idlix lazy load & 429 burst prevention
  const idlixSvc = require('../main/idlixService');
  const idlixCode = read('src/renderer/js/idlix.js');
  assert(!idlixCode.includes('await this.loadCatalog(this.currentSubTab);'), 'Idlix init must not eagerly load all catalog rows at boot');
  assert(typeof idlixSvc._enqueueRequest === 'function' && idlixSvc.inFlightGets instanceof Map, 'IdlixService must queue and deduplicate GET requests');

  // 9. Doujindesu & NHentai 18+ service registration, decryption & NHentai multi-chapter grouping
  assert(mainIndex.includes("ipcMain.handle('doujindesu:getHome'") && mainIndex.includes("ipcMain.handle('nhentai:getHome'"), 'Doujindesu & NHentai IPC handlers must be registered');
  assert(preloadCode.includes('doujindesuGetHome') && preloadCode.includes('nhentaiGetHome'), 'Preload must expose Doujindesu & NHentai APIs');

  const nhSvc = require('../main/nhentaiService');
  assert.strictEqual(nhSvc.extractSeriesBaseTitle('[Anthology] Saipuni! 12-genme'), 'Saipuni!');
  assert.strictEqual(nhSvc.extractSeriesBaseTitle('[Artist] My Maid Vol. 3 [English]'), 'My Maid');
  const nhDet = await nhSvc.getDetail('703429');
  assert(Array.isArray(nhDet.chapters) && nhDet.chapters.length > 1, 'NHentai multi-part series must list multiple chapters, got: ' + nhDet.chapters?.length);
  const nhCh = await nhSvc.getChapter('nhentai://gallery/703429');
  assert(nhCh.images.length > 10 && nhCh.prevChapterUrl, 'NHentai chapter must expose full pages + prevChapterUrl link');

  console.log('✓ Unit & code assertions passed');
}

async function runElectronDomChecks() {
  const { app, BrowserWindow, ipcMain } = require('electron');
  await app.whenReady();

  [
    'library:scan', 'library:getOnlineHistory', 'library:getDownloadPath',
    'otakudesu:getOngoing', 'otakudesu:getSchedule', 'otakudesu:getGenres', 'otakudesu:getAnimeByGenre',
    'otakudesu:getAnimeList', 'kusonime:getAnimeList', 'anichin:getSchedule',
    'anichin:getAnimeList', 'anichin:getOngoing', 'idlix:getFilterOptions',
    'idlix:getTrending', 'idlix:getMovies', 'idlix:getSeries', 'idlix:getCurrentUser',
    'updater:get-status', 'app:getVersion', 'settings:get-close-to-tray', 'server:getPort',
    'bacakomik:getHome', 'comix:getHome', 'comix:openChallenge',
    'doujindesu:getHome', 'doujindesu:openChallenge',
    'nhentai:getHome', 'nhentai:openChallenge'
  ].forEach((ch) => {
    try {
      ipcMain.handle(ch, async () => (ch === 'app:getVersion' ? '2.2.2' : (ch === 'server:getPort' ? 0 : [])));
    } catch (e) {}
  });

  ipcMain.handle('bacakomik:getDetail', async (_e, slug) => ({
    title: `Comic A (${slug})`,
    slug,
    poster: '',
    type: 'Manga',
    status: 'Ongoing',
    rating: '8.5',
    author: 'Tester',
    genres: ['Action'],
    synopsis: 'Sinopsis Komik A',
    chaptersCount: 1,
    chapters: [{ title: 'Chapter 1', number: '1', url: 'https://bacakomik.my/ch-1/' }],
    source: 'bacakomik'
  }));
  ipcMain.handle('komiktap:getDetail', async (_e, slug) => ({
    title: `Comic B (${slug})`,
    slug,
    poster: '',
    type: 'Manhwa',
    status: 'Ongoing',
    rating: '9.0',
    author: 'Tester 2',
    genres: ['Drama'],
    synopsis: 'Sinopsis Komik B',
    chaptersCount: 1,
    chapters: [{ title: 'Chapter 1 B', number: '1', url: 'https://komiktap.info/ch-1/' }],
    source: 'komiktap'
  }));
  ipcMain.handle('comix:getDetail', async (_e, slug) => ({
    title: `Comix C (${slug})`,
    slug,
    poster: '',
    type: 'Manhwa',
    status: 'Ongoing',
    rating: '9.2',
    author: 'Comix Author',
    genres: ['Action'],
    synopsis: 'Comix synopsis',
    chaptersCount: 0,
    chapters: [],
    captchaRequired: true,
    challengeUrl: 'https://comix.ws/title/c',
    source: 'comix'
  }));
  ipcMain.handle('bacakomik:getChapter', async () => ({
    title: 'Chapter 1',
    number: '1',
    images: ['data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'],
    nextChapterUrl: '',
    prevChapterUrl: '',
    source: 'bacakomik'
  }));

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    show: false,
    webPreferences: {
      preload: path.join(ROOT, 'src/preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await win.loadFile(path.join(ROOT, 'src/renderer/index.html'));

  const result = await win.webContents.executeJavaScript(`(async () => {
    const fail = (msg) => { throw new Error('DOM Check Failed: ' + msg); };
    const cm = window.comicManager;
    if (!cm) fail('window.comicManager missing');

    // A. Startup non-blocking like Film
    const startup = document.getElementById('appStartupLoading');
    if (startup && !startup.classList.contains('hidden')) fail('Startup loading screen must dismiss immediately');

    // B. Comic detail modal A -> B switch without closing X first
    await cm.openDetailModal({ title: 'Comic A', slug: 'comic-a', url: 'https://bacakomik.my/a/', source: 'bacakomik' });
    if (document.getElementById('comicDetailModalOverlay').classList.contains('hidden')) fail('Comic A modal not shown');
    if (!document.getElementById('comicDetailTitle').textContent.includes('Comic A')) fail('Comic A title not loaded');

    // Directly open Comic B while Comic A modal is open (no close X first)
    await cm.openDetailModal({ title: 'Comic B', slug: 'comic-b', url: 'https://komiktap.info/b/', source: 'komiktap' });
    if (!document.getElementById('comicDetailTitle').textContent.includes('Comic B')) fail('Comic B title did not replace Comic A');
    if (!document.getElementById('comicDetailSynopsis').textContent.includes('Sinopsis Komik B')) fail('Comic B synopsis did not replace Comic A');

    // Directly open Comix with captchaRequired prompt
    await cm.openDetailModal({ title: 'Comix C', slug: 'comix-c', url: 'https://comix.ws/title/comix-c', source: 'comix' });
    if (!document.querySelector('#comicChaptersGrid .comic-verify-banner')) fail('Comix verification prompt not shown on captchaRequired');
    cm.closeDetailModal();

    // C. Comic reader view dropdown & Satu Halaman (Page) mode + conditional magnet snap
    localStorage.removeItem('keiol_comic_page_step');
    cm.pageStepNavPref = null;
    await cm.openChapterInReader('https://bacakomik.my/ch-1/', 'Chapter 1', false, 1);
    document.getElementById('btnComicReaderWidth').click();
    if (document.getElementById('comicViewModeMenu').classList.contains('hidden')) fail('View mode dropdown menu did not open');
    document.querySelector('.comic-dropdown-option[data-view-mode="view-page"]').click();
    if (!document.getElementById('comicReaderCanvas').classList.contains('view-page')) fail('view-page class not applied');
    if (!document.getElementById('comicReaderView').classList.contains('is-page-mode')) fail('is-page-mode class not applied');
    if (cm.isPageStepNavigationEnabled()) fail('1-page step nav must default OFF so no unwanted scroll magnet');
    if (document.getElementById('comicReaderView').classList.contains('is-page-snap')) fail('is-page-snap magnet must NOT be active when page step toggle is OFF');

    const chkStep = document.getElementById('chkComicPageStepNav');
    chkStep.checked = true;
    chkStep.dispatchEvent(new Event('change'));
    if (!cm.isPageStepNavigationEnabled() || !document.getElementById('comicReaderView').classList.contains('is-page-snap')) {
      fail('is-page-snap magnet must activate when chkComicPageStepNav is turned ON');
    }
    chkStep.checked = false;
    chkStep.dispatchEvent(new Event('change'));
    if (cm.isPageStepNavigationEnabled() || document.getElementById('comicReaderView').classList.contains('is-page-snap')) {
      fail('is-page-snap magnet must remove when chkComicPageStepNav is turned OFF');
    }

    // D2. Adaptive text-density comic auto-scroll
    const makePanelData = (withDenseText) => {
      const c = document.createElement('canvas');
      c.width = 144;
      c.height = 180;
      const ctx = c.getContext('2d');
      ctx.fillStyle = withDenseText ? '#ffffff' : '#1e2430';
      ctx.fillRect(0, 0, c.width, c.height);
      if (withDenseText) {
        ctx.fillStyle = '#111111';
        for (let y = 10; y < 170; y += 12) {
          for (let x = 8; x < 134; x += 6) {
            ctx.fillRect(x, y, 3, 6);
          }
        }
      }
      return ctx.getImageData(0, 0, c.width, c.height);
    };
    const denseProfile = cm.analyzeCanvasTextDensity(makePanelData(true), 144, 180, 12);
    const quietProfile = cm.analyzeCanvasTextDensity(makePanelData(false), 144, 180, 12);
    if (!(denseProfile.avgScore > quietProfile.avgScore * 3)) {
      fail('Dense text panel must yield significantly higher density score: ' + denseProfile.avgScore + ' vs ' + quietProfile.avgScore);
    }
    const denseMul = cm.computeAdaptiveSpeedMultiplier(denseProfile.avgScore);
    const quietMul = cm.computeAdaptiveSpeedMultiplier(quietProfile.avgScore);
    if (!(denseMul < quietMul && denseMul < 0.7)) {
      fail('Adaptive multiplier must slow down on dense text (' + denseMul + ' vs ' + quietMul + ')');
    }

    document.getElementById('btnComicAutoScrollMenu').click();
    if (document.getElementById('comicAutoScrollMenu').classList.contains('hidden')) fail('Auto-scroll speed menu did not open');
    document.querySelector('.comic-dropdown-option[data-autoscroll-speed="1.4"]').click();
    if (Math.abs(cm.autoScrollSpeed - 1.4) > 0.01) fail('Auto-scroll base speed did not update to 1.4x');
    document.getElementById('btnComicAutoScroll').click();
    if (!cm.autoScrollRunning || !document.getElementById('btnComicAutoScroll').classList.contains('is-playing')) {
      fail('Auto-scroll failed to start');
    }
    document.getElementById('btnComicAutoScroll').click();
    if (cm.autoScrollRunning) fail('Auto-scroll failed to pause');

    cm.closeReader();

    // D. Verify streamEpisode toast suppression (spy showDownloadToastNotification)
    const om = window.otakudesuManager;
    const toasts = [];
    const origToast = om.showDownloadToastNotification.bind(om);
    om.showDownloadToastNotification = (msg) => toasts.push(msg);
    const origGetEp = window.electronAPI.otakudesuGetEpisodeStream;
    window.electronAPI.otakudesuGetEpisodeStream = async () => ({
      streamUrl: '',
      embedUrl: '',
      downloadOptions: []
    });
    await om.streamEpisode({ title: 'Ep 1', url: 'https://otakudesu.blog/ep-1' }, { title: 'Test Anime', slug: 'test', poster: '', episodes: [{ title: 'Ep 1', url: 'https://otakudesu.blog/ep-1' }] });
    om.showDownloadToastNotification = origToast;
    window.electronAPI.otakudesuGetEpisodeStream = origGetEp;
    if (toasts.some(t => t.includes('Menghubungkan stream'))) fail('Stream connect toast should not appear: ' + toasts.join('; '));

    // E. Error modal Server Switcher & Learned Affinity Ranking Algorithm
    localStorage.removeItem('keiol_server_affinity_v1');
    const pc = window.playerCore;
    const sah = window.ServerAffinityHelper;
    if (!sah) fail('ServerAffinityHelper missing on window');
    sah.recordSwitch('otakudesu', 'PDrain (720p)');
    sah.recordSwitch('otakudesu', 'PDrain (720p)');
    sah.recordSuccess('otakudesu', 'PDrain (720p)');
    sah.recordFailure('otakudesu', 'Ondemand (720p)');

    const sampleSrvs = [
      { id: 's1', name: 'Ondemand (720p)', host: 'Ondemand', quality: '720p', source: 'otakudesu', isDefault: true },
      { id: 's2', name: 'PDrain (720p)', host: 'PDrain', quality: '720p', source: 'otakudesu', isDefault: false },
      { id: 's3', name: 'VidHide (720p)', host: 'VidHide', quality: '720p', source: 'otakudesu', isDefault: false }
    ];
    const picked = sah.pickPreferredServer('otakudesu', sampleSrvs, '', '720p');
    if (!picked || picked.name !== 'PDrain (720p)') {
      fail('Affinity algorithm should prefer heavily-used PDrain server, got: ' + (picked?.name || 'none'));
    }

    pc.currentFilePath = null;
    pc.remoteStreamUrl = 'https://example.com/broken.mp4';
    pc.remoteStreamOptions = { source: 'otakudesu' };
    pc.availableServers = sampleSrvs;
    pc.currentServer = 'Ondemand (720p)';
    window.dispatchEvent(new CustomEvent('player:error', {
      detail: { message: 'Stream offline', codeName: 'MEDIA_ERR_SRC_NOT_SUPPORTED (4)' }
    }));
    if (document.getElementById('errorState').classList.contains('hidden')) fail('Error modal did not open');
    if (document.getElementById('errorServerSwitchContainer').classList.contains('hidden')) fail('Error modal must display alternate server switch box');
    if (document.getElementById('btnErrorTryNextServer').classList.contains('hidden')) fail('btnErrorTryNextServer must be visible when alternate servers exist');
    if (document.querySelectorAll('#errorServerSwitchList .error-server-chip').length !== 3) fail('All 3 server chips must render inside error overlay');
    document.getElementById('errorState').classList.add('hidden');
    pc.remoteStreamUrl = null;
    pc.availableServers = [];

    // F. Doujindesu & NHentai 18+ tabs hidden initially & unlock cleanly with 10x click
    const tabDj = document.getElementById('tabSourceDoujindesu');
    const tabNh = document.getElementById('tabSourceNhentai');
    if (!tabDj || !tabNh) fail('Doujindesu or NHentai tab buttons missing in HTML');
    cm.onTabDeactivated();
    if (!tabDj.classList.contains('hidden') || !tabNh.classList.contains('hidden')) fail('18+ tabs must start hidden');
    const tabComicEl = document.getElementById('tabComic');
    for (let i = 0; i < 10; i++) tabComicEl.click();
    if (tabDj.classList.contains('hidden') || tabNh.classList.contains('hidden')) fail('Doujindesu & NHentai tabs must reveal after 10x Easter egg clicks');
    cm.onTabDeactivated();

    return 'DOM_OK';
  })()`);

  assert.strictEqual(result, 'DOM_OK');
  console.log('✓ Electron DOM & interactive Phase 2 checks passed');
  win.close();
  app.quit();
}

(async () => {
  try {
    await runUnitChecks();
    if (process.versions.electron) {
      await runElectronDomChecks();
    }
    console.log('ALL PHASE 2 VERIFICATIONS PASSED!');
  } catch (err) {
    console.error('Phase 2 verification failed:', err);
    if (process.versions.electron) {
      try { require('electron').app.quit(); } catch (e) {}
    }
    process.exit(1);
  }
})();
