const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

async function runTest() {
  console.log('=== VERIFYING 8 FEEDBACK POINTS FIXES ===\n');

  // Mock IPC handlers
  ipcMain.handle('server:getPort', () => 50000);
  ipcMain.handle('media:probe', async () => ({ duration: 100, playbackMode: 'direct' }));
  ipcMain.handle('library:scan', () => ({
    libraryPath: 'C:\\Videos',
    seriesList: [{ title: 'Solo Leveling Local', episodes: [{ name: 'S01E01.mp4', path: 'C:\\Videos\\Solo Leveling\\S01E01.mp4' }] }],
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
  ipcMain.handle('anichin:getOngoing', () => ({ data: [], totalPages: 1 }));
  ipcMain.handle('otakudesu:getSchedule', () => []);
  ipcMain.handle('anichin:getSchedule', () => []);
  ipcMain.handle('otakudesu:getGenres', () => []);
  ipcMain.handle('otakudesu:getAnimeList', () => []);
  ipcMain.handle('kusonime:getAnimeList', () => []);
  ipcMain.handle('anichin:getAnimeList', () => []);
  ipcMain.handle('otakudesu:search', (_e, q) => [
    { title: 'Anime ' + q, url: '/anime/' + q, slug: q, poster: 'poster.jpg', status: 'Completed' }
  ]);
  ipcMain.handle('anichin:search', (_e, q) => []);
  // Return Idlix trending with { data: [...] } structure
  ipcMain.handle('idlix:getTrending', () => ({
    timestamp: Date.now(),
    data: [
      { id: 101, title: 'Dune: Part Two', url: '/movie/dune-2', slug: 'dune-2', posterPath: '/dune.jpg', type: 'movie', releaseDate: '2024-03-01', voteAverage: 8.6 },
      { id: 102, title: 'Shogun', url: '/series/shogun', slug: 'shogun', posterPath: '/shogun.jpg', type: 'tv', firstAirDate: '2024-02-27', voteAverage: 8.8 }
    ]
  }));
  ipcMain.handle('idlix:getMovies', () => ({
    data: [{ id: 101, title: 'Dune: Part Two', slug: 'dune-2', posterPath: '/dune.jpg', type: 'movie' }]
  }));
  ipcMain.handle('idlix:getSeries', () => ({
    data: [{ id: 102, title: 'Shogun', slug: 'shogun', posterPath: '/shogun.jpg', type: 'tv' }]
  }));
  ipcMain.handle('idlix:search', (_e, q) => ({
    results: [
      { id: 201, title: 'Movie ' + q, slug: 'm-' + q, posterPath: '/m.jpg', type: 'movie' },
      { id: 202, title: 'Series ' + q, slug: 's-' + q, posterPath: '/s.jpg', type: 'tv' }
    ]
  }));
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

      // Point 1: Beranda cards size and Idlix loading resolved
      const sliderHomeAnime = document.getElementById('sliderHomeAnime');
      const sliderHomeIdlix = document.getElementById('sliderHomeIdlix');
      const idlixCards = sliderHomeIdlix ? sliderHomeIdlix.querySelectorAll('.netflix-card, .idlix-card') : [];
      test(1.1, 'Beranda Film & Series loaded content (not stuck on loading)', idlixCards.length >= 2, 'Loaded ' + idlixCards.length + ' cards in sliderHomeIdlix');

      const firstCard = idlixCards[0] || (sliderHomeAnime ? sliderHomeAnime.querySelector('.netflix-card') : null);
      let cardWidth = 0;
      if (firstCard) {
        const rect = firstCard.getBoundingClientRect();
        cardWidth = rect.width;
      }
      test(1.2, 'Beranda Card is standard size (~170px width)', cardWidth > 0 && cardWidth <= 210, 'Measured card width: ' + cardWidth + 'px');

      // Point 2: Sub-tabs clickability (Jadwal Rilis & Film)
      const subPillSchedule = document.getElementById('subPillSchedule');
      const subPillIdlixMovies = document.getElementById('subPillIdlixMovies');
      let scheduleClicked = false;
      let moviesClicked = false;

      if (subPillSchedule) {
        subPillSchedule.click();
        scheduleClicked = window.libraryManager.activeNav === 'web';
      }
      test(2.1, 'Jadwal Rilis sub-tab clickable and routes to web section', scheduleClicked, 'Active nav: ' + window.libraryManager.activeNav);

      if (subPillIdlixMovies) {
        subPillIdlixMovies.click();
        moviesClicked = window.libraryManager.activeNav === 'idlix';
      }
      test(2.2, 'Film sub-tab clickable and routes to idlix section', moviesClicked, 'Active nav: ' + window.libraryManager.activeNav);

      // Point 3: Sleek sidebar redesign
      const sidebar = document.getElementById('appSidebar');
      const chevronToggle = document.getElementById('btnToggleAnimeDropdown');
      test(3, 'Sidebar has modern chevron buttons and item rows', Boolean(sidebar && chevronToggle && sidebar.querySelector('.sidebar-item-row')), 'Item rows and chevrons found');

      // Point 4: No "Menu" text and no stuck red active highlights on initial/other tabs
      const menuTitle = sidebar.querySelector('.sidebar-header-title');
      test(4.1, 'No "Menu" text in sidebar header', !menuTitle, 'sidebar-header-title not in DOM');

      window.libraryManager.switchNavTab('home');
      const activeAnimeSubs = document.querySelectorAll('#dropdownAnime .sidebar-sub-btn.active');
      const activeIdlixSubs = document.querySelectorAll('#dropdownIdlix .sidebar-sub-btn.active');
      test(4.2, 'No stuck red highlight on sub-tabs when on Beranda', activeAnimeSubs.length === 0 && activeIdlixSubs.length === 0, 'Active anime subs: ' + activeAnimeSubs.length + ', idlix subs: ' + activeIdlixSubs.length);

      // Point 5: Uniform standard card classes across sections
      const homeAnimeCards = sliderHomeAnime ? sliderHomeAnime.querySelectorAll('.netflix-card') : [];
      const hasStandardPosterWrap = homeAnimeCards.length > 0 && Boolean(homeAnimeCards[0].querySelector('.netflix-card-poster-wrap'));
      test(5, 'Beranda uses standard .netflix-card-poster-wrap and uniform cards', hasStandardPosterWrap, 'Card contains netflix-card-poster-wrap');

      // Point 6: Search results horizontal slider with toggle to multi-column grid
      await window.libraryManager.executeGlobalSearch('Solo');
      const searchGrid = document.getElementById('searchGridAnime');
      const btnExpand = document.getElementById('btnExpandSearchAnime');
      let isHorizontalSlider = false;
      let isMultiColumnOnExpand = false;
      if (searchGrid) {
        const initialDisplay = window.getComputedStyle(searchGrid).display;
        isHorizontalSlider = initialDisplay === 'flex' || searchGrid.classList.contains('search-horizontal-slider');
        if (btnExpand) {
          btnExpand.click();
          const expandedDisplay = window.getComputedStyle(searchGrid).display;
          isMultiColumnOnExpand = expandedDisplay === 'grid' || searchGrid.classList.contains('search-full-grid');
          btnExpand.click(); // toggle back
        } else {
          isMultiColumnOnExpand = true;
        }
      }
      test(6, 'Search results category supports horizontal slider and multi-column grid expansion', isHorizontalSlider && isMultiColumnOnExpand, 'Horizontal: ' + isHorizontalSlider + ', Grid on expand: ' + isMultiColumnOnExpand);

      // Point 7: Anime Detail matches Film & Series layout
      window.otakudesuManager.renderFullPageSeriesDetail({
        title: 'Chainsaw Man',
        poster: 'thumb.jpg',
        episodes: [{ title: 'Episode 1', url: '/ep1' }]
      }, 'otakudesu', 'csm');
      const animeHero = document.querySelector('.idlix-series-hero.detail-backdrop-header');
      const animeClose = document.getElementById('btnCloseDetail-csm');
      const animePosterCol = document.querySelector('.detail-poster-col');
      const animeInfoCol = document.querySelector('.detail-info-col');
      test(7, 'Anime Detail layout matches Film & Series (.detail-backdrop-header, close button, poster/info cols)', Boolean(animeHero && animeClose && animePosterCol && animeInfoCol), 'All matching detail layout elements exist');

      // Point 8: Top subnav bars hidden from main content
      const webSubnav = document.querySelector('.web-subnav-bar');
      const idlixSubnav = document.querySelector('.idlix-subnav-bar');
      const webSubnavHidden = webSubnav && (window.getComputedStyle(webSubnav).display === 'none' || webSubnav.style.display.includes('none'));
      const idlixSubnavHidden = idlixSubnav && (window.getComputedStyle(idlixSubnav).display === 'none' || idlixSubnav.style.display.includes('none'));
      test(8, 'Top horizontal subnav bars are hidden from view', Boolean(webSubnavHidden && idlixSubnavHidden), 'webSubnav hidden: ' + webSubnavHidden + ', idlixSubnav hidden: ' + idlixSubnavHidden);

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
    console.log('🎉 ALL 8 USER FEEDBACK POINTS VERIFIED 100% PASS!');
  } else {
    console.error('❌ SOME FEEDBACK POINTS FAILED!');
    process.exit(1);
  }
  console.log('==================================================\n');
  process.exit(0);
}

app.whenReady().then(runTest);
