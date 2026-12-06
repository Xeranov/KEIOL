const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('assert');
const path = require('path');
const mediaServer = require('../main/mediaServer');
const lk21Service = require('../main/lk21Service');

const idlixCalls = [];

ipcMain.handle('lk21:getHome', async () => lk21Service.getHome());
ipcMain.handle('lk21:getMovies', async (_e, opts) => lk21Service.getMovies(opts));
ipcMain.handle('lk21:getSeries', async (_e, opts) => lk21Service.getSeries(opts));
ipcMain.handle('lk21:getTrending', async (_e, opts) => lk21Service.getTrending(opts));
ipcMain.handle('lk21:getDetail', async (_e, slug, ct) => lk21Service.getDetail(slug, ct));
ipcMain.handle('lk21:search', async (_e, q) => lk21Service.search(q));
ipcMain.handle('lk21:getFilterOptions', () => lk21Service.getFilterOptions());
ipcMain.handle('lk21:resolveStream', async (_e, slug, opts) => lk21Service.resolveStream(slug, opts));

// Spy on Idlix IPC handlers to prove zero Idlix invocations until Idlix source is opened or global search runs
for (const ch of ['idlix:getMovies', 'idlix:getSeries', 'idlix:getMovieDetail', 'idlix:getSeriesDetail', 'idlix:getSeasonEpisodes', 'idlix:getFilterOptions', 'idlix:getTrending', 'idlix:getCurrentUser']) {
  ipcMain.handle(ch, async () => {
    idlixCalls.push(ch);
    if (ch === 'idlix:getFilterOptions') return { genres: [] };
    if (ch === 'idlix:getCurrentUser') return { user: null };
    return { data: [], results: [] };
  });
}
ipcMain.handle('idlix:search', async () => {
  idlixCalls.push('idlix:search');
  return { results: [{ id: 'mock-1', slug: 'mock-1', title: 'Mock Idlix Movie', type: 'movie', contentType: 'movie', posterPath: '' }] };
});

ipcMain.handle('otakudesu:getOngoing', () => ({ animeList: [] }));
ipcMain.handle('otakudesu:search', () => ({ animeList: [] }));
ipcMain.handle('anichin:getOngoing', () => ({ animeList: [] }));
ipcMain.handle('anichin:search', () => ({ animeList: [] }));
ipcMain.handle('otakudesu:getSchedule', () => ({}));
ipcMain.handle('anichin:getSchedule', () => ({}));
ipcMain.handle('otakudesu:getGenres', () => []);
ipcMain.handle('bacakomik:getHome', () => ({ sections: [] }));
ipcMain.handle('bacakomik:search', () => ({ items: [] }));
ipcMain.handle('comix:getHome', () => ({ sections: [] }));
ipcMain.handle('comix:search', () => ({ items: [] }));
ipcMain.handle('server:getPort', () => mediaServer.port);
ipcMain.handle('library:scan', () => ({ videos: [], series: [], seriesList: [], libraryPath: '' }));
ipcMain.handle('library:getPath', () => '');
ipcMain.handle('library:getContinueWatching', () => null);
ipcMain.handle('library:getOnlineHistory', () => ({}));
ipcMain.handle('library:getAllWatchHistory', () => []);
ipcMain.handle('app:getVersion', () => '2.2.2');

app.whenReady().then(async () => {
  try {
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

    const pageErrors = [];
    win.webContents.on('console-message', (_e, level, msg) => {
      if (level >= 3) pageErrors.push(msg);
    });

    await win.loadFile(path.join(__dirname, '../renderer/index.html'));

    await win.webContents.executeJavaScript(`
      (async () => {
        for (let i = 0; i < 40; i++) {
          if (window.lk21Manager && window.idlixManager && window.libraryManager) break;
          await new Promise(r => setTimeout(r, 100));
        }
      })()
    `);

    // Wait briefly to ensure home promo rows loaded without touching Idlix
    await new Promise(r => setTimeout(r, 1500));
    assert.strictEqual(idlixCalls.length, 0, `Idlix should NOT be called on startup/Beranda, got: ${idlixCalls.join(',')}`);
    console.log('✓ 1. Zero Idlix calls on startup / Beranda');

    // Click Film & Series tab -> should activate LK21 only
    await win.webContents.executeJavaScript(`document.getElementById('tabIdlix').click()`);
    await win.webContents.executeJavaScript(`
      (async () => {
        for (let i = 0; i < 60; i++) {
          const cards = document.querySelectorAll('#lk21DynamicContainer .idlix-card');
          if (cards.length > 0) break;
          await new Promise(r => setTimeout(r, 150));
        }
      })()
    `);

    const lk21State = await win.webContents.executeJavaScript(`({
      activeNav: window.libraryManager.activeNav,
      activeFilmSource: window.libraryManager.activeFilmSource,
      lk21Cards: document.querySelectorAll('#lk21DynamicContainer .idlix-card').length,
      lk21Badges: document.querySelectorAll('#lk21DynamicContainer .film-source-badge.is-lk21').length,
      idlixAccountHidden: document.getElementById('idlixAccountBar').classList.contains('hidden'),
      idlixDynamicHidden: document.getElementById('idlixDynamicContainer').classList.contains('hidden'),
      lk21DynamicHidden: document.getElementById('lk21DynamicContainer').classList.contains('hidden')
    })`);

    assert.strictEqual(lk21State.activeNav, 'idlix');
    assert.strictEqual(lk21State.activeFilmSource, 'lk21');
    assert(lk21State.lk21Cards > 0, 'LK21 cards should render in #lk21DynamicContainer');
    assert.strictEqual(lk21State.lk21Badges, lk21State.lk21Cards, 'Every LK21 card must have LK21 badge');
    assert.strictEqual(lk21State.idlixAccountHidden, true, 'Idlix account bar must stay hidden while LK21 active');
    assert.strictEqual(lk21State.idlixDynamicHidden, true, 'Idlix container must stay hidden while LK21 active');
    assert.strictEqual(lk21State.lk21DynamicHidden, false, 'LK21 container must be visible');
    assert.strictEqual(idlixCalls.length, 0, `Idlix must still have 0 calls while LK21 active, got: ${idlixCalls.join(',')}`);
    console.log(`✓ 2. Film & Series opens LK21 by default (${lk21State.lk21Cards} cards), zero Idlix calls`);

    // Switch to Idlix backup source -> now Idlix activates
    await win.webContents.executeJavaScript(`document.getElementById('btnFilmSourceIdlix').click()`);
    await new Promise(r => setTimeout(r, 800));

    const idlixState = await win.webContents.executeJavaScript(`({
      activeFilmSource: window.libraryManager.activeFilmSource,
      idlixAccountHidden: document.getElementById('idlixAccountBar').classList.contains('hidden'),
      idlixDynamicHidden: document.getElementById('idlixDynamicContainer').classList.contains('hidden'),
      lk21DynamicHidden: document.getElementById('lk21DynamicContainer').classList.contains('hidden')
    })`);

    assert.strictEqual(idlixState.activeFilmSource, 'idlix');
    assert.strictEqual(idlixState.idlixAccountHidden, false, 'Idlix account bar must show when Idlix selected');
    assert.strictEqual(idlixState.idlixDynamicHidden, false, 'Idlix container must show when Idlix selected');
    assert.strictEqual(idlixState.lk21DynamicHidden, true, 'LK21 container must hide when Idlix selected');
    assert(idlixCalls.length > 0, 'Idlix IPCs should be called once Idlix backup tab is opened');
    console.log(`✓ 3. Switching to Idlix backup activates Idlix (${idlixCalls.length} IPC calls)`);

    // Switch back to LK21 & test Global Search includes both LK21 and Idlix
    await win.webContents.executeJavaScript(`document.getElementById('btnFilmSourceLk21').click()`);
    idlixCalls.length = 0;
    const searchErr = await win.webContents.executeJavaScript(`
      (async () => {
        try {
          await window.libraryManager.executeGlobalSearch('batman');
          return null;
        } catch (e) {
          return e.stack || e.message || String(e);
        }
      })()
    `);
    assert.strictEqual(searchErr, null, `performGlobalSearch threw: ${searchErr}`);
    const searchState = await win.webContents.executeJavaScript(`({
      activeNav: window.libraryManager.activeNav,
      lk21SearchCards: document.querySelectorAll('#searchGridMovies .film-source-badge.is-lk21, #searchGridSeries .film-source-badge.is-lk21').length,
      idlixSearchCards: document.querySelectorAll('#searchGridMovies .film-source-badge.is-idlix, #searchGridSeries .film-source-badge.is-idlix').length
    })`);
    assert.strictEqual(searchState.activeNav, 'search');
    assert(idlixCalls.includes('idlix:search'), 'Global search must still query Idlix');
    assert(searchState.lk21SearchCards > 0, 'Global search must display LK21 results with LK21 badge');
    assert(searchState.idlixSearchCards > 0, 'Global search must display Idlix results with Idlix badge');
    console.log(`✓ 4. Global search displays both LK21 (${searchState.lk21SearchCards}) and Idlix (${searchState.idlixSearchCards}) with source badges`);

    // Open a series detail page and confirm server selector exposes P2P, CAST, HYDRAX
    await win.webContents.executeJavaScript(`
      (async () => {
        document.getElementById('tabIdlix').click();
        const home = await window.electronAPI.lk21GetHome();
        if (home?.series?.[0]) {
          await window.lk21Manager.openDetail(home.series[0]);
        }
      })()
    `);
    const detailServers = await win.webContents.executeJavaScript(`
      [...document.querySelectorAll('#selectLk21DetailServer option')].map(o => o.value)
    `);
    assert(detailServers.includes('p2p') && detailServers.includes('cast') && detailServers.includes('hydrax'), `Series detail should offer p2p, cast, hydrax server options, got: ${detailServers.join(',')}`);
    console.log(`✓ 5. Detail server selector exposes: ${detailServers.join(', ')}`);

    assert.strictEqual(pageErrors.length, 0, `Unexpected renderer errors: ${pageErrors.join(' | ')}`);
    console.log('\nALL ELECTRON LK21 + IDLIX ISOLATION TESTS PASSED!');
    mediaServer.stop();
    app.exit(0);
  } catch (err) {
    console.error('ELECTRON TEST FAILED:', err);
    mediaServer.stop();
    app.exit(1);
  }
});
