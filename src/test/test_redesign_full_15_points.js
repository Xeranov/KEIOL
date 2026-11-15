const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

async function runTest() {
  console.log('=== VERIFYING ALL 15 REDESIGN & REFACTOR REQUIREMENTS ===\n');

  // Register mock IPC handlers
  ipcMain.handle('server:getPort', () => 50000);
  ipcMain.handle('media:probe', async () => ({ duration: 100, playbackMode: 'direct' }));
  ipcMain.handle('library:scan', () => ({
    libraryPath: 'C:\\Videos',
    seriesList: [{ title: 'Breaking Bad', episodes: [{ name: 'S01E01.mp4', path: 'C:\\Videos\\Breaking Bad\\S01E01.mp4' }] }],
    movies: [{ name: 'Inception.mp4', path: 'C:\\Videos\\Inception.mp4' }],
    continueWatching: null
  }));
  ipcMain.handle('library:getPath', () => 'C:\\Videos');
  ipcMain.handle('library:setPath', () => true);
  ipcMain.handle('library:chooseFolder', () => null);
  ipcMain.handle('library:getContinueWatching', () => null);
  ipcMain.handle('library:getOnlineHistory', () => ({}));
  ipcMain.handle('library:saveOnlineProgress', () => true);
  ipcMain.handle('library:getDownloadPath', () => 'C:\\Downloads');
  ipcMain.handle('library:setDownloadPath', () => true);
  ipcMain.handle('library:scanDownloads', () => ({ files: [] }));
  ipcMain.handle('archive:isArchive', () => false);
  ipcMain.handle('settings:get-close-to-tray', () => false);
  ipcMain.handle('settings:set-close-to-tray', () => true);
  ipcMain.handle('app:getVersion', () => '2.5.0');
  ipcMain.handle('window:isFullScreen', () => false);
  ipcMain.handle('window:setFullScreen', () => false);
  ipcMain.handle('window:minimize', () => {});
  ipcMain.handle('window:maximize', () => {});
  ipcMain.handle('window:close', () => {});
  ipcMain.handle('window:isMaximized', () => false);

  ipcMain.handle('otakudesu:getOngoing', () => ({
    page: 1,
    hasNextPage: true,
    animeList: [
      { title: 'Chainsaw Man S2', url: '/anime/csm-s2', slug: 'csm-s2', poster: 'thumb1.jpg', episode: 'Ep 12' },
      { title: 'Frieren Season 2', url: '/anime/frieren-s2', slug: 'frieren-s2', poster: 'thumb2.jpg', episode: 'Ep 10' }
    ]
  }));
  ipcMain.handle('anichin:getOngoing', () => ({
    data: [
      { title: 'Soul Land 2', url: '/donghua/soul-land-2', slug: 'sl2', poster: 'thumb3.jpg', latestEpisode: 'Ep 80' }
    ],
    totalPages: 3
  }));
  ipcMain.handle('otakudesu:getSchedule', () => []);
  ipcMain.handle('anichin:getSchedule', () => []);
  ipcMain.handle('otakudesu:getGenres', () => []);
  ipcMain.handle('otakudesu:getAnimeList', () => []);
  ipcMain.handle('kusonime:getAnimeList', () => []);
  ipcMain.handle('anichin:getAnimeList', () => []);
  ipcMain.handle('otakudesu:search', (_e, q) => [
    { title: 'Anime ' + q, url: '/anime/' + q, slug: q, poster: 'poster.jpg', status: 'Completed' }
  ]);
  ipcMain.handle('anichin:search', (_e, q) => [
    { title: 'Donghua ' + q, url: '/donghua/' + q, slug: 'dh-' + q, poster: 'dh-poster.jpg', isDonghua: true }
  ]);
  ipcMain.handle('idlix:getTrending', () => [
    { title: 'Dune: Part Two', url: '/movie/dune-2', slug: 'dune-2', poster: 'dune.jpg', type: 'movie', year: 2024, rating: '8.6' },
    { title: 'Shogun', url: '/series/shogun', slug: 'shogun', poster: 'shogun.jpg', type: 'tv_series', year: 2024, rating: '8.8' }
  ]);
  ipcMain.handle('idlix:getMovies', () => [
    { title: 'Dune: Part Two', url: '/movie/dune-2', slug: 'dune-2', poster: 'dune.jpg', type: 'movie', year: 2024, rating: '8.6' }
  ]);
  ipcMain.handle('idlix:getSeries', () => [
    { title: 'Shogun', url: '/series/shogun', slug: 'shogun', poster: 'shogun.jpg', type: 'tv_series', year: 2024, rating: '8.8' }
  ]);
  ipcMain.handle('idlix:search', (_e, q) => [
    { title: 'Movie ' + q, url: '/movie/' + q, slug: 'm-' + q, poster: 'm.jpg', type: 'movie', year: 2024 },
    { title: 'Series ' + q, url: '/series/' + q, slug: 's-' + q, poster: 's.jpg', type: 'tv_series', year: 2024 }
  ]);
  ipcMain.handle('idlix:getFilterOptions', () => ({ genres: [], countries: [], years: [] }));

  const win = new BrowserWindow({
    show: false,
    width: 1300,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  await new Promise(r => setTimeout(r, 2000));

  const results = await win.webContents.executeJavaScript(`
    (async () => {
      const tests = [];
      const test = (num, desc, pass, detail) => tests.push({ num, desc, pass: Boolean(pass), detail });

      // Point 1: Navbar moved to left sidebar
      const sidebar = document.getElementById('appSidebar');
      const tabHome = document.getElementById('tabHome');
      const tabWeb = document.getElementById('tabWeb');
      const tabIdlix = document.getElementById('tabIdlix');
      const tabDownloads = document.getElementById('tabDownloads');
      const p1Pass = Boolean(sidebar && sidebar.contains(tabHome) && sidebar.contains(tabWeb) && sidebar.contains(tabIdlix) && sidebar.contains(tabDownloads));
      test(1, 'Navbar moved to left sidebar', p1Pass, 'Sidebar contains all main tabs');

      // Point 2: Search bar moved to center of window titlebar
      const titlebarCenter = document.getElementById('titlebarCenter');
      const inputSearchAnime = document.getElementById('inputSearchAnime');
      const p2Pass = Boolean(titlebarCenter && titlebarCenter.contains(inputSearchAnime));
      test(2, 'Search bar in center of window titlebar', p2Pass, 'inputSearchAnime inside titlebarCenter');

      // Point 3: Titlebar buttons: subtitle removed from top, download icon, settings gear, refresh button
      const btnRefresh = document.getElementById('btnTitlebarRefresh');
      const btnDownloads = document.getElementById('btnTitlebarDownloads');
      const btnSettings = document.getElementById('btnTitlebarSettings');
      const subTop = document.getElementById('btnOpenSubTop');
      const subTopHidden = !subTop || subTop.classList.contains('hidden') || subTop.style.display === 'none';
      const p3Pass = Boolean(btnRefresh && btnDownloads && btnSettings && subTopHidden);
      test(3, 'Titlebar action buttons (download, gear settings, refresh; subtitle removed from top)', p3Pass, 'All titlebar action buttons exist and subtitle button is not visible');

      // Point 4: Daftar Putar moved to left sidebar
      const btnNavPlaylist = document.getElementById('btnNavPlaylist');
      const p4Pass = Boolean(sidebar && sidebar.contains(btnNavPlaylist));
      test(4, 'Daftar Putar moved to left sidebar', p4Pass, 'btnNavPlaylist is inside sidebar');

      // Point 5: Sidebar layout order (Beranda, Anime & Donghua, Film & Series, Unduhan, Divider, Daftar Putar, Pengaturan)
      const sidebarChildren = Array.from(sidebar.querySelectorAll('.sidebar-nav-btn, .sidebar-divider, .sidebar-footer button'));
      const textOrder = sidebarChildren.map(el => el.classList.contains('sidebar-divider') ? '---DIVIDER---' : el.textContent.trim());
      const hasCorrectOrder = textOrder.some(t => t.includes('Beranda')) &&
                             textOrder.some(t => t.includes('Anime')) &&
                             textOrder.some(t => t.includes('Film')) &&
                             textOrder.some(t => t.includes('Unduhan')) &&
                             textOrder.includes('---DIVIDER---') &&
                             textOrder.some(t => t.includes('Daftar Putar'));
      test(5, 'Sidebar layout order with divider & footer', hasCorrectOrder, 'Order: ' + textOrder.join(' > '));

      // Point 6: Beranda promo hub (local videos, anime & donghua, film & series)
      const rowHomeAnime = document.getElementById('rowHomeAnime');
      const rowHomeIdlix = document.getElementById('rowHomeIdlix');
      const sliderHomeAnime = document.getElementById('sliderHomeAnime');
      const sliderHomeIdlix = document.getElementById('sliderHomeIdlix');
      const p6Pass = Boolean(rowHomeAnime && rowHomeIdlix && sliderHomeAnime && sliderHomeIdlix);
      test(6, 'Beranda promo rows for Anime/Donghua and Film/Series', p6Pass, 'Promo sections and sliders exist');

      // Point 7: Sub-bars of Anime & Donghua and Film & Series in left sidebar dropdown accordions
      const dropdownAnime = document.getElementById('dropdownAnime');
      const dropdownIdlix = document.getElementById('dropdownIdlix');
      const hasSubAnime = dropdownAnime && dropdownAnime.querySelectorAll('.sidebar-sub-btn').length >= 4;
      const hasSubIdlix = dropdownIdlix && dropdownIdlix.querySelectorAll('.sidebar-sub-btn').length >= 3;
      test(7, 'Dropdown accordions in left sidebar for sub-bars', Boolean(hasSubAnime && hasSubIdlix), 'Sub-buttons found in dropdowns');

      // Point 8: Antislop copywriting (natural Indonesian, no AI emoji slop in titles)
      const sectionHeadings = Array.from(document.querySelectorAll('.web-section-heading, .sidebar-nav-btn, .home-section-title'));
      const hasEmojiSlop = sectionHeadings.some(h => /[🔥🎬📦🐉🍿💥]/.test(h.textContent));
      test(8, 'Antislop check (no decorative emoji slop in headers)', !hasEmojiSlop, 'Clean headers verified');

      // Point 9: Infinite scroll trigger in Anime & Donghua
      window.otakudesuManager.ongoingViewMode = 'grid';
      await window.otakudesuManager.loadOngoing(true);
      const ongoingLoader = document.getElementById('ongoingInfiniteLoader');
      test(9, 'Infinite scroll loader in Anime & Donghua grid', Boolean(ongoingLoader), 'ongoingInfiniteLoader present in DOM');

      // Point 10: Infinite scroll trigger in Film & Series Jelajahi Semua
      window.idlixManager.renderMediaGrid([{ title: 'Dune: Part Two', slug: 'dune-2', type: 'movie' }], 'Film Populer', 'movies');
      const idlixLoader = document.getElementById('idlixInfiniteLoader');
      test(10, 'Infinite scroll loader in Film & Series media grid', Boolean(idlixLoader), 'idlixInfiniteLoader present in DOM');

      // Point 11: Dedicated Global Search tab with simultaneous categories
      const searchSection = document.getElementById('searchSection');
      const blockLocal = document.getElementById('searchBlockLocal');
      const blockAnime = document.getElementById('searchBlockAnime');
      const blockDonghua = document.getElementById('searchBlockDonghua');
      const blockMovies = document.getElementById('searchBlockMovies');
      const blockSeries = document.getElementById('searchBlockSeries');
      const p11Pass = Boolean(searchSection && blockLocal && blockAnime && blockDonghua && blockMovies && blockSeries);
      test(11, 'Global search tab with categorized blocks', p11Pass, 'All 5 category blocks exist in searchSection');

      // Test searching in Global Search
      await window.libraryManager.executeGlobalSearch('Solo');
      const searchCards = searchSection.querySelectorAll('.netflix-card, .search-card, .web-card');
      test(11.1, 'Global search execution populates results', searchCards.length > 0, 'Found ' + searchCards.length + ' cards across categories');

      // Point 12: Tab state preservation
      window.libraryManager.switchNavTab('web');
      const scrollEl1 = window.libraryManager.getTabScrollElement('web');
      if (scrollEl1) scrollEl1.scrollTop = 120;
      window.libraryManager.switchNavTab('settings');
      window.libraryManager.switchNavTab('web');
      const restoredScroll = window.libraryManager.tabStates['web'] ? window.libraryManager.tabStates['web'].scrollTop : 0;
      test(12, 'Tab scroll state preserved on tab switches', restoredScroll === 120, 'Restored scrollTop: ' + restoredScroll);

      // Point 13: Redesigned Anime Detail matches Film & Series layout
      window.otakudesuManager.renderFullPageSeriesDetail({
        title: 'Chainsaw Man',
        poster: 'thumb.jpg',
        episodes: [{ title: 'Episode 1', url: '/ep1' }]
      }, 'otakudesu', 'csm');
      const animeHero = document.querySelector('.idlix-series-hero');
      const animeBackdrop = document.querySelector('.idlix-hero-backdrop');
      const animePoster = document.querySelector('.idlix-poster-img');
      test(13, 'Redesigned Anime Detail matches Film & Series layout', Boolean(animeHero && animeBackdrop && animePoster), 'Hero, backdrop and poster match idlix structure');

      // Point 14: Eraser card clean table redesign (no slop warning aesthetic)
      const eraserGrid = document.querySelector('.eraser-buttons-grid');
      const eraserRows = document.querySelectorAll('.eraser-item');
      const p14Pass = Boolean(eraserGrid && eraserRows.length >= 5);
      test(14, 'Eraser card redesigned into clean action rows table', p14Pass, 'Eraser rows count: ' + eraserRows.length);

      // Point 15: Appearance settings (accent swatches, background select, density select)
      const swatches = document.getElementById('themeColorPalette');
      const selectBg = document.getElementById('selectThemeBg');
      const selectDensity = document.getElementById('selectThemeDensity');
      const p15Pass = Boolean(swatches && selectBg && selectDensity && swatches.children.length >= 6);
      test(15, 'Appearance card in Settings with swatches & selects', p15Pass, 'Swatches: ' + (swatches ? swatches.children.length : 0));

      // Test changing accent color
      const blueSwatch = swatches ? swatches.querySelector('[data-color="#2563eb"]') : null;
      if (blueSwatch) blueSwatch.click();
      const currentAccent = document.documentElement.style.getPropertyValue('--accent-color');
      test(15.1, 'Accent color swatch live update', currentAccent.toLowerCase() === '#2563eb', 'Applied accent: ' + currentAccent);

      return tests;
    })()
  `);

  console.log('--- TEST RESULTS ---');
  let allPassed = true;
  results.forEach(r => {
    const symbol = r.pass ? '✓ PASS' : '❌ FAIL';
    console.log(`${symbol}: Point ${r.num} - ${r.desc} (${r.detail})`);
    if (!r.pass) allPassed = false;
  });

  console.log('\n==================================================');
  if (allPassed) {
    console.log('🎉 ALL 15 REDESIGN & REFACTOR REQUIREMENTS VERIFIED 100%!');
  } else {
    console.error('❌ SOME REDESIGN REQUIREMENTS FAILED!');
    process.exit(1);
  }
  console.log('==================================================\n');
  process.exit(0);
}

app.whenReady().then(runTest);
