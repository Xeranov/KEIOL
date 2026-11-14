const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const mediaServer = require('../main/mediaServer');
const idlixService = require('../main/idlixService');

ipcMain.handle('idlix:getMovies', async (_event, options) => idlixService.getMovies(options));
ipcMain.handle('idlix:getSeries', async (_event, options) => idlixService.getSeries(options));
ipcMain.handle('idlix:getMovieDetail', async (_event, slug) => idlixService.getMovieDetail(slug));
ipcMain.handle('idlix:getSeriesDetail', async (_event, slug) => idlixService.getSeriesDetail(slug));
ipcMain.handle('idlix:getSeasonEpisodes', async (_event, slug, seasonNumber) => idlixService.getSeasonEpisodes(slug, seasonNumber));
ipcMain.handle('idlix:search', async (_event, query, type) => idlixService.search(query, type));
ipcMain.handle('idlix:getFilterOptions', async (_event, type) => idlixService.getFilterOptions(type));
ipcMain.handle('idlix:getTrending', async () => idlixService.getTrending());
ipcMain.handle('idlix:initiateStreamSession', async (_event, contentType, contentId) => idlixService.initiateStreamSession(contentType, contentId));
ipcMain.handle('idlix:claimAndRedeemStream', async (_event, gateToken, unlockAt) => idlixService.claimAndRedeemStream(gateToken, unlockAt));
ipcMain.handle('server:getPort', () => mediaServer.port);
ipcMain.handle('library:scan', () => ({ items: [], libraryPath: '' }));
ipcMain.handle('library:getPath', () => '');
ipcMain.handle('library:getContinueWatching', () => []);
ipcMain.handle('library:getOnlineHistory', () => []);
ipcMain.handle('app:getVersion', () => '2.0.0');
ipcMain.handle('otakudesu:getSchedule', () => ({}));
ipcMain.handle('anichin:getSchedule', () => ({}));
ipcMain.handle('otakudesu:getGenres', () => []);
ipcMain.handle('otakudesu:getAnimeList', () => []);
ipcMain.handle('kusonime:getAnimeList', () => []);
ipcMain.handle('anichin:getAnimeList', () => []);
ipcMain.handle('otakudesu:getOngoing', () => []);
ipcMain.handle('anichin:getOngoing', () => []);
ipcMain.handle('library:getDownloadPath', () => '');
ipcMain.handle('settings:get-close-to-tray', () => false);

app.whenReady().then(async () => {
  console.log('--- TEST: Movie Playback & Non-Blur Loading Flow ---');
  await mediaServer.start();

  const win = new BrowserWindow({
    show: false,
    width: 1280,
    height: 800,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await win.loadFile(path.join(__dirname, '../renderer/index.html'));
  console.log('✓ index.html loaded');

  // Switch to Idlix tab
  await win.webContents.executeJavaScript(`
    document.getElementById('tabIdlix').click();
  `);
  await new Promise(r => setTimeout(r, 600));

  // Test 1: Verify Quick Spinner is completely disabled/hidden and does not blur screen
  const spinnerCheck = await win.webContents.executeJavaScript(`
    (() => {
      const qs = document.getElementById('idlixQuickSpinner');
      const style = qs ? window.getComputedStyle(qs) : null;
      return {
        exists: !!qs,
        display: style ? style.display : 'none',
        backdropFilter: style ? style.backdropFilter : 'none'
      };
    })()
  `);
  console.log('✓ Test 1: Spinner display status:', spinnerCheck);
  if (spinnerCheck.display !== 'none') {
    throw new Error('Test 1 Failed: idlixQuickSpinner should have display: none');
  }

  // Test 2: Open Movie Detail directly without any blur
  console.log('Testing openDetail without blur overlay...');
  const detailOpen = await win.webContents.executeJavaScript(`
    (async () => {
      const mgr = window.idlixManager;
      await mgr.openDetail({
        id: '672728b9-9d0f-46db-a067-bfcd169d569b',
        title: 'Heartland',
        slug: 'heartland-2026',
        contentType: 'movie'
      });

      const detailContainer = document.getElementById('idlixDetailContainer');
      const titleEl = detailContainer.querySelector('.detail-title');
      const playBtn = document.getElementById('btnDetailPlayMovie');

      return {
        detailVisible: !detailContainer.classList.contains('hidden'),
        title: titleEl ? titleEl.textContent : '',
        hasPlayBtn: !!playBtn
      };
    })()
  `);
  console.log('✓ Test 2: Detail open result:', detailOpen);
  if (!detailOpen.detailVisible || !detailOpen.hasPlayBtn) {
    throw new Error('Test 2 Failed: Detail view or play button not found');
  }

  // Test 3: Play Movie flow: immediately opens player view, shows player loading, then starts stream
  console.log('Testing Play Movie flow: immediately switches to player view with loading spinner...');
  const playFlow = await win.webContents.executeJavaScript(`
    (async () => {
      const mgr = window.idlixManager;
      const galleryView = document.getElementById('galleryView');
      const playerView = document.getElementById('playerView');
      const loadingSpinner = document.getElementById('loadingSpinner');
      const loadingText = document.getElementById('loadingSpinnerText');

      // Trigger play
      document.getElementById('btnDetailPlayMovie').click();

      // Check player view and loading immediately
      await new Promise(r => setTimeout(r, 100));

      const galleryHidden = galleryView.classList.contains('hidden');
      const playerVisible = !playerView.classList.contains('hidden');
      const isLoading = !loadingSpinner.classList.contains('hidden');
      const text = loadingText ? loadingText.textContent : '';

      return {
        galleryHidden,
        playerVisible,
        isLoading,
        text
      };
    })()
  `);
  console.log('✓ Test 3: Play Movie immediate transition & player loading:', playFlow);
  if (!playFlow.galleryHidden || !playFlow.playerVisible || !playFlow.isLoading) {
    throw new Error('Test 3 Failed: Player view should be visible with loading spinner active!');
  }

  console.log('\n=== ALL MOVIE PLAYBACK AND LOADING FLOW TESTS PASSED! ===');
  await mediaServer.stop();
  app.quit();
});
