const assert = require('assert');
const path = require('path');
const { execSync } = require('child_process');
const { app, BrowserWindow, ipcMain } = require('electron');

const mediaServer = require('../main/mediaServer');
const otakudesuService = require('../main/otakudesuService');
const bacakomikService = require('../main/bacakomikService');
const comixService = require('../main/comixService');

async function runTests() {
  console.log('=== TEST SUITE: User Improvements v2 (Search History, Anime Server/Res, Genre Scroll, Comic Images, Comix EN) ===\n');

  // 1. Verify Film & Mobile were NOT touched
  console.log('--- 1. Scope Guard: Film & Mobile untouched ---');
  const changedFiles = execSync('git diff --name-only', { cwd: path.join(__dirname, '../..'), encoding: 'utf8' })
    .split(/\r?\n/)
    .filter(Boolean);
  assert(!changedFiles.some(f => f.includes('idlix')), `idlix files must not be modified! Found: ${changedFiles.join(', ')}`);
  assert(!changedFiles.some(f => f.startsWith('mobile/')), `mobile/ files must not be modified! Found: ${changedFiles.join(', ')}`);
  console.log('✓ PASS: Film (idlix) and mobile/ untouched. Modified files:', changedFiles.length);

  // 2. Test BacaKomik Chapter Image Extraction (No SVG placeholder, No 146x208 sidebar thumbs)
  console.log('\n--- 2. BacaKomik Chapter Image Extraction ---');
  const chData = await bacakomikService.getChapter('https://bacakomik.my/magic-emperor-chapter-1/');
  assert(chData.images.length > 10, `Expected >10 pages, got ${chData.images.length}`);
  assert(!chData.images.some(u => u.startsWith('data:')), 'No data: SVG placeholder URLs allowed');
  assert(!chData.images.some(u => /resize=146,208/i.test(u)), 'No sidebar 146x208 thumbnails allowed');
  console.log(`✓ PASS: BacaKomik chapter extracted ${chData.images.length} clean page URLs`);

  // 3. Test MediaServer /image-proxy SSRF guard & real image fetch
  console.log('\n--- 3. MediaServer /image-proxy Security & Fetch ---');
  const port = await mediaServer.start();
  try {
    const ssrfRes = await fetch(`http://127.0.0.1:${port}/image-proxy?url=${encodeURIComponent('http://127.0.0.1:80/secret')}`);
    assert(ssrfRes.status === 403, `Expected 403 for loopback SSRF, got ${ssrfRes.status}`);

    const imgRes = await fetch(`http://127.0.0.1:${port}/image-proxy?url=${encodeURIComponent(chData.images[0])}&referer=${encodeURIComponent('https://bacakomik.my/')}`);
    assert(imgRes.status === 200, `Expected 200 from /image-proxy, got ${imgRes.status}`);
    const ct = imgRes.headers.get('content-type') || '';
    assert(ct.startsWith('image/'), `Expected image/* content-type, got ${ct}`);
    console.log(`✓ PASS: /image-proxy SSRF blocked (403) and live comic image proxied (200, ${ct})`);
  } finally {
    // Keep mediaServer until Electron checks finish, or stop at end
  }

  // 4. Test Otakudesu availableServers & availableQualities
  console.log('\n--- 4. Otakudesu Server List & Resolution Extraction ---');
  const epStream = await otakudesuService.getEpisodeStream('https://otakudesu.blog/episode/spxfm-episode-1-sub-indo/');
  assert(epStream.streamUrl, 'Otakudesu streamUrl must be extracted');
  assert(Array.isArray(epStream.availableServers) && epStream.availableServers.length > 0, 'Otakudesu availableServers must be populated');
  assert(Array.isArray(epStream.availableQualities) && epStream.availableQualities.length >= 2, `Expected >=2 qualities, got ${epStream.availableQualities?.length}`);
  console.log('✓ PASS: Otakudesu servers:', epStream.availableServers.slice(0, 4).map(s => s.name));
  console.log('✓ PASS: Otakudesu qualities:', epStream.availableQualities.map(q => q.quality));

  // 5. Test Comix.ws Service via Electron Bridge
  console.log('\n--- 5. Comix.ws Service Integration (Electron Bridge) ---');
  await app.whenReady();

  const comixHome = await comixService.getHome();
  assert(comixHome.popular.length > 0, 'Comix popular list non-empty');
  assert(comixHome.latest.length > 0, 'Comix latest list non-empty');
  assert(comixHome.latest[0].source === 'comix', 'Comix items tagged source="comix"');
  console.log(`✓ PASS: Comix getHome returned ${comixHome.popular.length} popular, ${comixHome.latest.length} latest`);

  const comixSearch = await comixService.search('solo', 1);
  assert(comixSearch.items.length > 0, 'Comix search("solo") returned results');
  const firstHid = comixSearch.items[0].slug;
  const comixDet = await comixService.getDetail(firstHid);
  assert(comixDet.chapters.length > 0, 'Comix detail returned chapters');
  const comixCh = await comixService.getChapter(comixDet.chapters[0].url);
  assert(comixCh.images.length > 0, 'Comix chapter returned page images');
  console.log(`✓ PASS: Comix detail (${comixDet.title}, ${comixDet.chapters.length} ch) & chapter (${comixCh.images.length} pages)`);

  // 6. Test Renderer DOM & Interactive Behavior in Electron
  console.log('\n--- 6. Renderer DOM: Search History, Player Server/Quality, Genre Scroll, Comix (EN) ---');
  ipcMain.handle('server:getPort', () => port);
  ipcMain.handle('comix:getHome', () => comixHome);
  ipcMain.handle('comix:search', () => comixSearch);
  ipcMain.handle('comix:getDetail', () => comixDet);
  ipcMain.handle('comix:getChapter', () => comixCh);
  ipcMain.handle('bacakomik:getHome', async () => ({ popular: [], latest: [] }));
  ipcMain.handle('bacakomik:search', async () => ({ items: [] }));
  [
    'library:scan', 'library:getOnlineHistory', 'library:getDownloadPath',
    'otakudesu:getOngoing', 'otakudesu:getSchedule', 'otakudesu:getGenres', 'otakudesu:getAnimeByGenre',
    'otakudesu:getAnimeList', 'kusonime:getAnimeList', 'anichin:getSchedule',
    'anichin:getAnimeList', 'anichin:getOngoing', 'idlix:getFilterOptions',
    'idlix:getTrending', 'idlix:getMovies', 'idlix:getSeries', 'idlix:getCurrentUser',
    'updater:get-status', 'app:getVersion', 'settings:get-close-to-tray'
  ].forEach(ch => { try { ipcMain.handle(ch, async () => (ch === 'app:getVersion' ? '2.2.2' : [])); } catch (e) {} });

  const win = new BrowserWindow({
    width: 1280,
    height: 820,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  await win.loadFile(path.join(__dirname, '../renderer/index.html'));

  const uiRes = await win.webContents.executeJavaScript(`(async () => {
    const assertUI = (cond, msg) => { if (!cond) throw new Error('UI Assertion failed: ' + msg); };

    // A. Search History: save, show dropdown, delete one, clear all
    localStorage.removeItem('keiol_search_history');
    window.libraryManager.saveSearchHistory('Naruto');
    window.libraryManager.saveSearchHistory('Solo Leveling');
    window.libraryManager.showSearchHistoryDropdown('');
    const dd = document.getElementById('searchHistoryDropdown');
    assertUI(dd && !dd.classList.contains('hidden'), 'Search history dropdown visible');
    assertUI(dd.querySelectorAll('.search-history-item').length === 2, 'Two search history items rendered');

    // Delete one item
    dd.querySelector('.search-history-delete-btn[data-query="Naruto"]').click();
    assertUI(window.libraryManager.getSearchHistory().length === 1, 'One search history item after single delete');
    assertUI(dd.querySelectorAll('.search-history-item').length === 1, 'Dropdown updated to 1 item');

    // Clear all
    document.getElementById('btnClearAllSearchHistory').click();
    assertUI(window.libraryManager.getSearchHistory().length === 0, 'Zero items after Clear All');
    assertUI(dd.classList.contains('hidden'), 'Dropdown hidden after Clear All');

    // B. Controls openSettings() fix + Server switcher UI
    assertUI(typeof window.controlsManager.openSettings === 'function', 'controlsManager.openSettings exists');
    window.dispatchEvent(new CustomEvent('player:qualitiesupdated', {
      detail: { availableQualities: [{ quality: '720p', label: '720p HD', streamUrl: 'https://example.com/720.mp4', isDefault: true }], currentQuality: '720p' }
    }));
    window.dispatchEvent(new CustomEvent('player:serversupdated', {
      detail: { availableServers: [{ id: 's1', name: 'VidHide (720p)', label: 'VidHide • 720p', isDefault: true }, { id: 's2', name: 'YourUpload (720p)', label: 'YourUpload • 720p' }], currentServer: 'VidHide (720p)' }
    }));
    const btnQual = document.getElementById('btnQualityDirect');
    const btnSrv = document.getElementById('btnServerDirect');
    assertUI(!btnQual.classList.contains('hidden'), 'btnQualityDirect visible when qualities updated');
    assertUI(!btnSrv.classList.contains('hidden'), 'btnServerDirect visible when servers updated');
    btnQual.click();
    assertUI(!document.getElementById('settingsMenu').classList.contains('hidden'), 'btnQualityDirect opens settingsMenu');
    assertUI(!document.getElementById('settingsQualityView').classList.contains('hidden'), 'settingsQualityView visible');
    btnSrv.click();
    assertUI(!document.getElementById('settingsServerView').classList.contains('hidden'), 'btnServerDirect opens settingsServerView');
    assertUI(document.querySelectorAll('#serverOptionsList .quality-option-btn').length === 2, '2 server options rendered');

    // C. Genre horizontal scroll controls
    window.otakudesuManager.cache.genres = Array.from({ length: 30 }, (_, i) => ({ slug: 'g' + i, name: 'Genre ' + i }));
    await window.otakudesuManager.switchSubTab('genres');
    const sliderEl = document.getElementById('genresPillSlider');
    assertUI(Boolean(sliderEl), '#genresPillSlider rendered (container HTML: ' + (window.otakudesuManager.webDynamicContainer?.innerHTML?.slice(0, 180) || 'null') + ')');
    assertUI(Boolean(document.getElementById('btnGenreScrollLeft')), '#btnGenreScrollLeft rendered');
    assertUI(Boolean(document.getElementById('btnGenreScrollRight')), '#btnGenreScrollRight rendered');

    // D. Comix (EN) tab & English badge + Load More + Failed Image HUD
    const tabComix = document.getElementById('tabSourceComix');
    assertUI(tabComix && tabComix.textContent.includes('English'), 'Comix tab has English label');
    await window.comicManager.switchSource('comix');
    assertUI(window.comicManager.currentSource === 'comix', 'Switched comic source to comix');
    assertUI(document.querySelectorAll('#comicGridLatest .comic-card').length > 0, 'Comix latest grid populated');

    // E. Global Search merges Comix (EN) results
    await window.libraryManager.executeGlobalSearch('solo');
    assertUI(document.querySelectorAll('#searchGridComic .comic-card').length > 0, 'Global search includes Comix comic results');

    return 'ALL_UI_OK';
  })()`);

  assert.strictEqual(uiRes, 'ALL_UI_OK');
  console.log('✓ PASS: All UI assertions passed cleanly!');

  win.close();
  comixService.destroy();
  mediaServer.stop();
  console.log('\n==================================================');
  console.log('🎉 ALL USER IMPROVEMENTS V2 TESTS PASSED!');
  console.log('==================================================');
  app.quit();
}

runTests().catch(err => {
  console.error('\n❌ TEST FAILED:', err);
  try { comixService.destroy(); } catch (e) {}
  try { mediaServer.stop(); } catch (e) {}
  app.quit();
  process.exit(1);
});
