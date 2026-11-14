/**
 * Electron DOM Verification for Turn 5 Features
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  // Register basic IPC handlers to allow full DOM init
  ipcMain.handle('server:getPort', () => 52292);
  ipcMain.handle('library:getPath', () => 'C:\\Videos');
  ipcMain.handle('library:scan', () => ({ libraryPath: 'C:\\Videos', seriesList: [], movies: [], continueWatching: null }));
  ipcMain.handle('library:getOnlineHistory', () => ({}));
  ipcMain.handle('library:getAllWatchHistory', () => [
    {
      id: 'solo-leveling',
      source: 'anime',
      type: 'anime',
      title: 'Solo Leveling',
      episodeTitle: 'Episode 5',
      episodeUrl: 'https://otakudesu.blog/episode/solo-leveling-ep-5/',
      animeSlug: 'solo-leveling',
      currentTime: 600,
      duration: 1440,
      progressPercent: 42,
      lastWatched: Date.now()
    }
  ]);
  ipcMain.handle('library:getDownloadPath', () => 'C:\\Downloads');
  ipcMain.handle('app:getVersion', () => '2.0.0');
  ipcMain.handle('settings:get-close-to-tray', () => false);
  ipcMain.handle('updater:check', () => null);
  ipcMain.handle('download:getActive', () => []);
  ipcMain.handle('otakudesu:getOngoing', () => ({ animeList: [{ title: 'Solo Leveling', poster: 'test.jpg', url: 'https://otakudesu.blog/anime/solo-leveling/' }] }));
  ipcMain.handle('otakudesu:getSchedule', () => []);
  ipcMain.handle('otakudesu:getGenres', () => []);
  ipcMain.handle('otakudesu:getAnimeList', () => []);
  ipcMain.handle('kusonime:getAnimeList', () => []);
  ipcMain.handle('anichin:getOngoing', () => ({ animeList: [{ title: 'BTTH Season 5', poster: 'btth.jpg', url: 'https://anichin.top/btth/', isDonghua: true }] }));
  ipcMain.handle('anichin:getSchedule', () => []);
  ipcMain.handle('anichin:getAnimeList', () => []);
  ipcMain.handle('idlix:getMovies', () => ({ items: [] }));
  ipcMain.handle('idlix:getSeries', () => ({ items: [] }));
  ipcMain.handle('idlix:getFilterOptions', () => ({ genres: [], countries: [], years: [] }));
  ipcMain.handle('idlix:getTrending', () => []);

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      nodeIntegration: false,
      contextIsolation: true
    }
  });

  await win.loadFile(path.join(__dirname, '../renderer/index.html'));

  const result = await win.webContents.executeJavaScript(`
    (() => {
      const btnSkipIntro = document.getElementById('btnSkipIntroControls');
      const btnNextEp = document.getElementById('btnNextEpisode');
      const subDisplay = document.getElementById('subtitleDisplay');
      const subManager = window.subtitleSettingsManager;
      const otakuManager = window.otakudesuManager;
      const libManager = window.libraryManager;
      const billboard = document.getElementById('webBillboard');

      const isSkipIntroBesideNext = btnSkipIntro && btnNextEp && (btnNextEp.nextElementSibling === btnSkipIntro);

      // Test Subtitle visibility and pointer events
      const pointerWhenHidden = window.getComputedStyle(subDisplay).pointerEvents;
      subDisplay.classList.remove('hidden');
      subDisplay.textContent = 'Subtitle Test Line';
      const pointerWhenVisible = window.getComputedStyle(subDisplay).pointerEvents;
      const cursorWhenVisible = window.getComputedStyle(subDisplay).cursor;

      // Test Subtitle Position setting and resetting
      let subPosTested = false;
      if (subManager) {
        subManager.settings.position = { x: 70, y: 25 };
        subManager.applySavedPosition();
        const posApplied = subDisplay.style.left === '70%' && subDisplay.style.top === '25%';
        subManager.resetPosition();
        const posReset = subDisplay.style.left === '50%' && subDisplay.style.bottom === '80px';
        subPosTested = posApplied && posReset;
      }

      // Test OtakudesuManager Billboard Switcher
      let billboardSwitcherTested = false;
      if (otakuManager && typeof otakuManager.renderBillboard === 'function') {
        otakuManager.renderBillboard(
          { title: 'Anime Test', poster: 'test_a.jpg', episode: 'Ep 1', source: 'anime' },
          { title: 'Donghua Test', poster: 'test_d.jpg', episode: 'Ep 10', source: 'anichin' }
        );
        const switcher = billboard.querySelector('.billboard-category-switcher');
        const btnD = billboard.querySelector('#btnHeroDonghua');
        const btnA = billboard.querySelector('#btnHeroAnime');
        billboardSwitcherTested = !!(switcher && btnD && btnA);
      }

      // Test OtakudesuManager renderContinueWatchingRow
      let continueRowTested = false;
      if (otakuManager && typeof otakuManager.renderContinueWatchingRow === 'function') {
        otakuManager.onlineHistory = {
          'test-donghua': {
            animeTitle: 'Donghua Keren',
            animeSlug: 'test-donghua',
            lastEpisodeUrl: 'https://anichin.top/test-ep-1/',
            lastEpisodeTitle: 'Episode 1',
            currentTime: 300,
            duration: 1200,
            source: 'anichin',
            isAnichin: true,
            lastWatched: Date.now()
          }
        };
        otakuManager.renderContinueWatchingRow();
        const continueSec = document.getElementById('webContinueWatchingSection');
        continueRowTested = !!continueSec;
      }

      return {
        hasSkipIntroBtn: !!btnSkipIntro,
        isSkipIntroBesideNext: !!isSkipIntroBesideNext,
        hasSubtitleDisplay: !!subDisplay,
        pointerWhenHidden: pointerWhenHidden,
        pointerWhenVisible: pointerWhenVisible,
        cursorWhenVisible: cursorWhenVisible,
        subPosTested: subPosTested,
        billboardSwitcherTested: billboardSwitcherTested,
        continueRowTested: continueRowTested,
        hasOtakuManager: !!otakuManager,
        hasLibManager: !!libManager
      };
    })()
  `);

  console.log('TURN 5 ELECTRON TEST RESULTS:', JSON.stringify(result, null, 2));

  if (!result.hasSkipIntroBtn) throw new Error('Missing #btnSkipIntroControls');
  if (!result.isSkipIntroBesideNext) throw new Error('#btnSkipIntroControls is not next to #btnNextEpisode');
  if (result.pointerWhenHidden !== 'none') throw new Error('subDisplay when hidden must have pointer-events: none, got ' + result.pointerWhenHidden);
  if (result.pointerWhenVisible !== 'auto') throw new Error('subDisplay when visible must have pointer-events: auto, got ' + result.pointerWhenVisible);
  if (result.cursorWhenVisible !== 'grab') throw new Error('subDisplay when visible must have cursor: grab, got ' + result.cursorWhenVisible);
  if (!result.subPosTested) throw new Error('Subtitle position drag and reset test failed');
  if (!result.billboardSwitcherTested) throw new Error('Billboard category switcher test failed');
  if (!result.continueRowTested) throw new Error('Continue watching row test failed');

  console.log('✓ PASS: All 5 features verified inside live Electron runtime!');
  app.quit();
});
