// @ts-check
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

let mainWindow;

async function runTests() {
  console.log('\n==================================================');
  console.log('=== VERIFYING 10 NEW USER FIXES & REQUIREMENTS ===');
  console.log('==================================================\n');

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
      { title: 'Frieren Beyond Journey End', slug: 'frieren-sub-indo', poster: 'frieren.jpg', currentEpisode: 'Episode 28', url: 'https://otakudesu.cloud/anime/frieren' },
      { title: 'Jujutsu Kaisen Season 2', slug: 'jjk-s2-sub-indo', poster: 'jjk.jpg', currentEpisode: 'Episode 23', url: 'https://otakudesu.cloud/anime/jjk-s2' }
    ]
  }));
  ipcMain.handle('anichin:getOngoing', () => ({
    page: 1,
    animeList: [
      { title: 'Soul Land Season 2', slug: 'soul-land-2', poster: 'soulland.jpg', episode: 'Episode 90', isDonghua: true, url: 'https://anichin.link/soul-land' },
      { title: 'Battle Through the Heavens', slug: 'btth-s5', poster: 'btth.jpg', episode: 'Episode 85', isDonghua: true, url: 'https://anichin.link/btth' }
    ]
  }));
  ipcMain.handle('otakudesu:getSchedule', () => [
    { day: 'Senin', animeList: [{ title: 'Anime Senin', slug: 'anime-senin' }] },
    { day: 'Selasa', animeList: [{ title: 'Anime Selasa', slug: 'anime-selasa' }] },
    { day: 'Rabu', animeList: [{ title: 'Anime Rabu', slug: 'anime-rabu' }] },
    { day: 'Kamis', animeList: [{ title: 'Anime Kamis', slug: 'anime-kamis' }] },
    { day: 'Jumat', animeList: [{ title: 'Anime Jumat', slug: 'anime-jumat' }] },
    { day: 'Sabtu', animeList: [{ title: 'Anime Sabtu', slug: 'anime-sabtu' }] },
    { day: 'Minggu', animeList: [{ title: 'Anime Minggu', slug: 'anime-minggu' }] }
  ]);
  ipcMain.handle('anichin:getSchedule', () => []);
  ipcMain.handle('idlix:getTrending', () => [
    { id: 101, title: 'Inception', posterPath: '/incept.jpg', voteAverage: 8.8, quality: '4K', type: 'movie' },
    { id: 102, title: 'Breaking Bad', posterPath: '/bb.jpg', voteAverage: 9.5, quality: 'HD', type: 'tv', isSeries: true }
  ]);
  ipcMain.handle('idlix:getMovies', () => [
    { id: 101, title: 'Inception', posterPath: '/incept.jpg', voteAverage: 8.8, quality: '4K', type: 'movie' }
  ]);
  ipcMain.handle('idlix:getSeries', () => [
    { id: 102, title: 'Breaking Bad', posterPath: '/bb.jpg', voteAverage: 9.5, quality: 'HD', type: 'tv', isSeries: true }
  ]);
  ipcMain.handle('otakudesu:search', (_e, q) => [
    { title: 'Solo Leveling', slug: 'solo-leveling-sub-indo', poster: 'solo.jpg', currentEpisode: 'Episode 12', url: 'https://otakudesu.cloud/anime/solo' }
  ]);
  ipcMain.handle('anichin:search', (_e, q) => [
    { title: 'Solo Bug Player', slug: 'solo-bug-player', poster: 'bug.jpg', episode: 'Episode 20', isDonghua: true, url: 'https://anichin.link/bug' }
  ]);
  ipcMain.handle('idlix:search', (_e, q) => [
    { id: 201, title: 'Solo: A Star Wars Story', posterPath: '/solo-sw.jpg', voteAverage: 7.0, quality: 'HD', type: 'movie' },
    { id: 202, title: 'Solo Camping Season 1', posterPath: '/camping.jpg', voteAverage: 8.1, quality: 'HD', type: 'tv', isSeries: true }
  ]);
  ipcMain.handle('idlix:getFilterOptions', () => ({ genres: [], countries: [], years: [] }));

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false
    }
  });

  await mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));
  await new Promise(r => setTimeout(r, 2000));

  const results = await mainWindow.webContents.executeJavaScript(`
    (async () => {
      const logs = [];
      function test(id, desc, pass, detail) {
        logs.push({ id, desc, pass: Boolean(pass), detail: detail || '' });
      }

      // Point 4: Hard refresh button in titlebar
      const btnRefresh = document.getElementById('btnTitlebarRefresh');
      test(4, 'Titlebar refresh button exists and has hard refresh title',
        Boolean(btnRefresh) && btnRefresh.title.includes('Hard Refresh'),
        btnRefresh ? btnRefresh.title : 'Not found');

      // Point 10: Accent line removal on active sidebar button, sub-menu, and eraser card
      const activeBtn = document.querySelector('.sidebar-nav-btn.active');
      const subMenu = document.querySelector('.sidebar-sub-menu');
      const eraserCard = document.querySelector('.eraser-card');
      const subMenuBorderLeft = subMenu ? window.getComputedStyle(subMenu).borderLeftWidth : '';
      const eraserBorderLeft = eraserCard ? window.getComputedStyle(eraserCard).borderLeftWidth : '';
      test(10, 'Sidebar sub-menu and eraser card have no thick left accent lines',
        subMenuBorderLeft === '0px' && (!eraserBorderLeft || eraserBorderLeft === '1px'),
        'SubMenu border-left: ' + subMenuBorderLeft + ', Eraser border-left: ' + eraserBorderLeft);

      // Point 1: Sub-tab Active Synchronization
      await window.otakudesuManager.switchSubTab('schedule');
      const activeAnimeSub = document.querySelector('#dropdownAnime .sidebar-sub-btn.active');
      const isAnimeSubSchedule = activeAnimeSub && activeAnimeSub.getAttribute('data-sub') === 'schedule';

      await window.idlixManager.switchSubTab('movies');
      const activeIdlixSub = document.querySelector('#dropdownIdlix .sidebar-sub-btn.active');
      const isIdlixSubMovies = activeIdlixSub && activeIdlixSub.getAttribute('data-sub') === 'movies';
      test(1, 'Sub-tab active buttons in sidebar synchronize properly on switch',
        isAnimeSubSchedule && isIdlixSubMovies,
        'Anime sub active: ' + (activeAnimeSub?.getAttribute('data-sub')) + ', Idlix sub active: ' + (activeIdlixSub?.getAttribute('data-sub')));

      // Point 2: Ongoing Anime Corruption Fix & currentRenderedSubTab
      test(2.1, 'Schedule sets currentRenderedSubTab to "schedule"',
        window.otakudesuManager.currentRenderedSubTab === 'schedule',
        'currentRenderedSubTab: ' + window.otakudesuManager.currentRenderedSubTab);

      // Switch back to ongoing
      await window.otakudesuManager.switchSubTab('ongoing');
      test(2.2, 'Switching back to ongoing cleanly sets currentRenderedSubTab to "ongoing"',
        window.otakudesuManager.currentRenderedSubTab === 'ongoing',
        'currentRenderedSubTab: ' + window.otakudesuManager.currentRenderedSubTab);

      // Point 3: Beranda Anime & Donghua Separation & Card Reuse
      window.libraryManager.switchNavTab('home');
      await window.libraryManager.loadHomePromoRows();
      const rowAnime = document.getElementById('rowHomeAnime');
      const rowDonghua = document.getElementById('rowHomeDonghua');
      const sliderAnime = document.getElementById('sliderHomeAnime');
      const sliderDonghua = document.getElementById('sliderHomeDonghua');

      const hasSeparateRows = Boolean(rowAnime) && Boolean(rowDonghua);
      const hasAnimeCards = sliderAnime && sliderAnime.querySelectorAll('.otakudesu-card').length > 0;
      const hasDonghuaCards = sliderDonghua && sliderDonghua.querySelectorAll('.donghua-banner-card').length > 0;
      test(3, 'Beranda separates Anime and Donghua into distinct rows with reused cards',
        hasSeparateRows && hasAnimeCards && hasDonghuaCards,
        'Separate rows: ' + hasSeparateRows + ', Anime cards: ' + hasAnimeCards + ', Donghua cards: ' + hasDonghuaCards);

      // Point 5: Explore Links in Beranda
      const btnExploreAnime = document.getElementById('btnExploreAnime');
      const btnExploreDonghua = document.getElementById('btnExploreDonghua');
      const btnExploreIdlix = document.getElementById('btnExploreIdlix');
      test(5, 'Explore buttons exist in Beranda for Anime, Donghua, and Film/Series',
        Boolean(btnExploreAnime) && Boolean(btnExploreDonghua) && Boolean(btnExploreIdlix),
        'Anime btn: ' + Boolean(btnExploreAnime) + ', Donghua btn: ' + Boolean(btnExploreDonghua) + ', Idlix btn: ' + Boolean(btnExploreIdlix));

      // Point 6: Dynamic & Responsive Horizontal Sliders with Arrows & Wheel Scroll
      const sliderHomeAnimeLeft = document.querySelector('.btn-slider-arrow[data-target="sliderHomeAnime"]');
      const sliderHomeDonghuaLeft = document.querySelector('.btn-slider-arrow[data-target="sliderHomeDonghua"]');
      const sliderHomeIdlixLeft = document.querySelector('.btn-slider-arrow[data-target="sliderHomeIdlix"]');
      const isAnimeWheelBound = Boolean(sliderAnime && sliderAnime._wheelBound);
      test(6, 'Sliders have navigation arrow buttons and horizontal wheel scroll support',
        Boolean(sliderHomeAnimeLeft) && Boolean(sliderHomeDonghuaLeft) && Boolean(sliderHomeIdlixLeft) && isAnimeWheelBound,
        'Anime arrow: ' + Boolean(sliderHomeAnimeLeft) + ', Donghua arrow: ' + Boolean(sliderHomeDonghuaLeft) + ', Wheel bound: ' + isAnimeWheelBound);

      // Execute Global Search for Points 7, 8, 9
      await window.libraryManager.executeGlobalSearch('Solo');

      // Point 9: Fix "0 hasil" in category headers
      const hdrAnime = document.getElementById('searchCountAnime');
      const hdrDonghua = document.getElementById('searchCountDonghua');
      const hdrMovies = document.getElementById('searchCountMovies');
      const hdrSeries = document.getElementById('searchCountSeries');
      const isAnimeCountUpdated = hdrAnime && hdrAnime.textContent.includes('1 hasil');
      const isDonghuaCountUpdated = hdrDonghua && hdrDonghua.textContent.includes('1 hasil');
      const isMoviesCountUpdated = hdrMovies && hdrMovies.textContent.includes('1 hasil');
      const isSeriesCountUpdated = hdrSeries && hdrSeries.textContent.includes('1 hasil');
      test(9, 'Search category headers show actual result counts instead of stuck "0 hasil"',
        isAnimeCountUpdated && isDonghuaCountUpdated && isMoviesCountUpdated && isSeriesCountUpdated,
        'Anime: ' + hdrAnime?.textContent + ', Donghua: ' + hdrDonghua?.textContent + ', Movies: ' + hdrMovies?.textContent);

      // Point 7: Search Results Card Reuse
      const searchGridAnime = document.getElementById('searchGridAnime');
      const searchGridDonghua = document.getElementById('searchGridDonghua');
      const searchGridMovies = document.getElementById('searchGridMovies');
      const hasSearchAnimeCard = searchGridAnime && searchGridAnime.querySelector('.otakudesu-card') !== null;
      const hasSearchDonghuaCard = searchGridDonghua && searchGridDonghua.querySelector('.donghua-banner-card') !== null;
      const hasSearchMoviesCard = searchGridMovies && searchGridMovies.querySelector('.idlix-card') !== null;
      test(7, 'Search results reuse standard cards from Otakudesu, Anichin, and Idlix',
        hasSearchAnimeCard && hasSearchDonghuaCard && hasSearchMoviesCard,
        'Anime card: ' + hasSearchAnimeCard + ', Donghua banner card: ' + hasSearchDonghuaCard + ', Idlix card: ' + hasSearchMoviesCard);

      // Point 8: Horizontal search sliders and "Lihat Selengkapnya" expand toggle
      const isSearchAnimeSlider = searchGridAnime && searchGridAnime.classList.contains('search-horizontal-slider');
      const btnExpandAnime = document.getElementById('btnExpandSearchAnime');
      let expandsToFullGrid = false;
      if (btnExpandAnime && searchGridAnime) {
        btnExpandAnime.click();
        expandsToFullGrid = searchGridAnime.classList.contains('search-full-grid') && btnExpandAnime.textContent.includes('Tampilkan Baris');
        btnExpandAnime.click(); // toggle back
      }
      test(8, 'Search results are horizontal sliders with working "Lihat Selengkapnya" toggle',
        isSearchAnimeSlider && expandsToFullGrid,
        'Horizontal slider: ' + isSearchAnimeSlider + ', Expands to grid: ' + expandsToFullGrid);

      return logs;
    })();
  `);

  console.log('--- TEST RESULTS ---');
  let passed = 0;
  let failed = 0;
  for (const r of results) {
    const symbol = r.pass ? '✓ PASS' : '❌ FAIL';
    console.log(`${symbol}: Point ${r.id} - ${r.desc} (${r.detail})`);
    if (r.pass) passed++;
    else failed++;
  }

  console.log('\n==================================================');
  if (failed === 0) {
    console.log(`🎉 ALL 10 USER REQUIREMENTS VERIFIED 100%! (${passed}/${passed})`);
  } else {
    console.log(`❌ SOME TESTS FAILED: ${passed} passed, ${failed} failed`);
  }
  console.log('==================================================\n');

  mainWindow.destroy();
  if (failed > 0) process.exit(1);
  else process.exit(0);
}

app.whenReady().then(runTests);
