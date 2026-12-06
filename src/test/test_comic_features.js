const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const bacakomikService = require('../main/bacakomikService');
const komiktapService = require('../main/komiktapService');

// Register Comic IPC Handlers
ipcMain.handle('bacakomik:getHome', async () => bacakomikService.getHome());
ipcMain.handle('bacakomik:getList', async (_event, opts) => bacakomikService.getList(opts));
ipcMain.handle('bacakomik:search', async (_event, q, page) => {
  if (q === 'solo-mock-search') {
    return {
      query: q,
      items: [
        { title: 'Solo Swordmaster Mock', slug: 'solo-swordmaster-mock', url: 'https://bacakomik.my/komik/solo-mock/', poster: '', source: 'bacakomik' }
      ]
    };
  }
  return bacakomikService.search(q, page);
});
ipcMain.handle('bacakomik:getDetail', async (_event, slug) => {
  if (slug === 'solo-swordmaster-mock' || slug.includes('solo-mock')) {
    return {
      title: 'Solo Swordmaster Mock',
      slug: 'solo-swordmaster-mock',
      poster: 'https://example.com/poster.jpg',
      synopsis: 'Sinopsis petualangan swordmaster legendaris.',
      type: 'Manhwa',
      status: 'Ongoing',
      rating: '8.9',
      author: 'Author Mock',
      genres: ['Action', 'Fantasy'],
      chaptersCount: 1,
      chapters: [
        { title: 'Chapter 1', number: '1', url: 'mock-chapter-1', date: 'Hari ini' }
      ]
    };
  }
  return bacakomikService.getDetail(slug);
});
ipcMain.handle('bacakomik:getChapter', async (_event, slug) => {
  if (slug.includes('mock-chapter-1')) {
    return { title: 'Chapter 1', number: '1', comicTitle: 'Solo Test', images: ['https://example.com/p1.webp', 'https://example.com/p2.webp'], nextChapterUrl: 'mock-ch-2', prevChapterUrl: '' };
  }
  if (slug.includes('mock-ch-2')) {
    return { title: 'Chapter 2', number: '2', comicTitle: 'Solo Test', images: ['https://example.com/p2_1.webp'], nextChapterUrl: 'mock-ch-3', prevChapterUrl: 'mock-chapter-1' };
  }
  if (slug.includes('mock-ch-3')) {
    return { title: 'Chapter 3', number: '3', comicTitle: 'Solo Test', images: ['https://example.com/p3_1.webp'], nextChapterUrl: '', prevChapterUrl: 'mock-ch-2' };
  }
  return bacakomikService.getChapter(slug);
});

ipcMain.handle('komiktap:getHome', async () => komiktapService.getHome());
ipcMain.handle('komiktap:search', async (_event, q, page) => komiktapService.search(q, page));
ipcMain.handle('komiktap:getDetail', async (_event, slug) => komiktapService.getDetail(slug));
ipcMain.handle('komiktap:getChapter', async (_event, slug) => komiktapService.getChapter(slug));

// Stub any missing main handlers so startup doesn't throw
const stubHandlers = [
  'server:getPort', 'library:scan', 'library:getOnlineHistory', 'library:getDownloadPath',
  'otakudesu:getOngoing', 'otakudesu:getSchedule', 'otakudesu:getGenres', 'otakudesu:getAnimeList',
  'kusonime:getAnimeList', 'anichin:getSchedule', 'anichin:getAnimeList', 'anichin:getOngoing',
  'idlix:getFilterOptions', 'idlix:getTrending', 'idlix:getMovies', 'idlix:getSeries', 'idlix:getCurrentUser',
  'comix:getHome', 'updater:get-status', 'app:getVersion', 'settings:get-close-to-tray'
];
stubHandlers.forEach(name => {
  try {
    ipcMain.handle(name, async () => []);
  } catch (e) {}
});

async function runTest() {
  await app.whenReady();

  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  await win.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Run assertions inside renderer
  const testResults = await win.webContents.executeJavaScript(`
    (async () => {
      const results = [];
      const assert = (condition, msg) => {
        if (!condition) throw new Error('Assertion failed: ' + msg);
        results.push('✓ ' + msg);
      };

      // 1. Check sidebar nav tab 'Komik'
      const tabComic = document.getElementById('tabComic');
      assert(tabComic !== null, 'Sidebar Tab Komik exists');
      assert(tabComic.getAttribute('data-tab') === 'comic', 'Tab Komik has data-tab="comic"');

      // 2. Check window.electronAPI comic APIs
      assert(typeof window.electronAPI.bacakomikGetHome === 'function', 'bacakomikGetHome API exposed');
      assert(typeof window.electronAPI.bacakomikSearch === 'function', 'bacakomikSearch API exposed');
      assert(typeof window.electronAPI.bacakomikGetDetail === 'function', 'bacakomikGetDetail API exposed');
      assert(typeof window.electronAPI.bacakomikGetChapter === 'function', 'bacakomikGetChapter API exposed');
      assert(typeof window.electronAPI.komiktapGetHome === 'function', 'komiktapGetHome API exposed');
      assert(typeof window.electronAPI.komiktapSearch === 'function', 'komiktapSearch API exposed');
      assert(typeof window.electronAPI.komiktapGetDetail === 'function', 'komiktapGetDetail API exposed');
      assert(typeof window.electronAPI.komiktapGetChapter === 'function', 'komiktapGetChapter API exposed');

      // 3. Check Comic Section DOM elements
      const comicSection = document.getElementById('comicSection');
      assert(comicSection !== null, '#comicSection container exists');

      const comicReaderView = document.getElementById('comicReaderView');
      assert(comicReaderView !== null, '#comicReaderView container exists');

      // 4. Test Tab Navigation Switch
      if (window.libraryManager) {
        await window.libraryManager.switchNavTab('comic');
        assert(!comicSection.classList.contains('hidden'), 'comicSection is visible after switchNavTab("comic")');
        assert(tabComic.classList.contains('active'), 'tabComic is marked active');
      }

      // 5. Test 10x Click Easter Egg for Komiktap 18+
      const tabKomiktap = document.getElementById('tabSourceKomiktap');
      assert(tabKomiktap !== null, '#tabSourceKomiktap element exists');

      // Clear any previous persistent state for clean test run
      localStorage.removeItem('keiol_comic_18_unlocked');
      localStorage.removeItem('keiol_comic_18_confirmed');
      tabKomiktap.classList.add('hidden');

      assert(tabKomiktap.classList.contains('hidden'), 'Komiktap tab is hidden initially');

      // Simulate 10 consecutive clicks
      for (let i = 0; i < 10; i++) {
        tabComic.click();
      }
      assert(!tabKomiktap.classList.contains('hidden'), 'Komiktap tab is revealed after 10x clicks (Easter egg unlocked)');

      // 6. Test Age Verification Modal
      const ageModal = document.getElementById('comicAgeModalOverlay');
      const checkAge = document.getElementById('checkAgeConfirm');
      const btnAgeConfirm = document.getElementById('btnAgeConfirm');

      localStorage.removeItem('keiol_comic_18_confirmed');
      tabKomiktap.click();
      assert(!ageModal.classList.contains('hidden'), 'Age verification modal pops up when 18+ tab is clicked');
      assert(btnAgeConfirm.disabled === true, 'Confirm button is disabled before checking checkbox');

      checkAge.checked = true;
      checkAge.dispatchEvent(new Event('change'));
      assert(btnAgeConfirm.disabled === false, 'Confirm button is enabled after checking 18+ checkbox');

      btnAgeConfirm.click();
      assert(ageModal.classList.contains('hidden'), 'Age modal closes after confirm');
      assert(window.comicManager.currentSource === 'komiktap', 'Source switched to komiktap');

      // Switch back to bacakomik for reader tests
      await window.comicManager.switchSource('bacakomik');
      assert(window.comicManager.currentSource === 'bacakomik', 'Switched back to bacakomik for reader tests');

      // 7. Test Webtoon Reader & Memory Virtualization (2-Episode Windowing)
      assert(window.comicManager !== null, 'window.comicManager instance exists');

      // Mock chapter responses
      const mockImages = [
        'https://amatipolanyatirudesainnya.lol/img1.webp',
        'https://amatipolanyatirudesainnya.lol/img2.webp'
      ];

      window.comicManager.currentReadingComic = {
        title: 'Solo Leveling Test',
        slug: 'solo-leveling-test',
        url: 'https://bacakomik.my/komik/solo-leveling/',
        poster: '',
        source: 'bacakomik'
      };

      await window.comicManager.openChapterInReader('mock-chapter-1', 'Chapter 1');
      assert(!comicReaderView.classList.contains('hidden'), 'comicReaderView is visible');
      assert(window.comicManager.activeChapters.length === 1, 'activeChapters has Chapter 1');

      // Append Chapter 2 (infinite scroll)
      await window.comicManager.appendChapterBlock('mock-ch-2', 'Chapter 2');
      assert(window.comicManager.activeChapters.length === 2, 'activeChapters has 2 chapters (1 and 2)');

      // Append Chapter 3 (triggers memory cleanup of Chapter 1)
      await window.comicManager.appendChapterBlock('mock-ch-3', 'Chapter 3');
      assert(window.comicManager.activeChapters.length === 2, 'Memory windowing enforced: max 2 chapters kept in DOM');
      assert(window.comicManager.activeChapters[0].num === '2', 'Chapter 1 was unmounted, earliest is Chapter 2');
      assert(window.comicManager.activeChapters[1].num === '3', 'Latest is Chapter 3');

      // Check Previous Chapter Reload Button
      const prevBar = document.getElementById('comicPrevLoaderBar');
      assert(!prevBar.classList.contains('hidden'), 'Previous chapter reload bar is visible when earlier chapter was unmounted');

      // Test close reader
      window.comicManager.closeReader();
      assert(comicReaderView.classList.contains('hidden'), 'comicReaderView is hidden after closeReader()');

      // 8. Test Global Search Block Integration
      const searchBlockComic = document.getElementById('searchBlockComic');
      const countComic = document.getElementById('countSearchComic');
      const gridComic = document.getElementById('searchGridComic');
      assert(searchBlockComic !== null, '#searchBlockComic exists');
      assert(countComic !== null, '#countSearchComic exists');
      assert(gridComic !== null, '#searchGridComic exists');

      await window.libraryManager.executeGlobalSearch('solo-mock-search');
      assert(countComic.textContent === '1', 'Comic search count is updated to 1');
      assert(!searchBlockComic.classList.contains('hidden'), 'searchBlockComic is shown when results exist');

      // 9. Test Comic Card Click in Search Page (Detail Modal Pop-up on Search)
      const comicCard = gridComic.querySelector('.comic-card');
      assert(comicCard !== null, 'Comic card exists in search results grid');

      const detailModal = document.getElementById('comicDetailModalOverlay');
      const searchSection = document.getElementById('searchSection');
      assert(detailModal.classList.contains('hidden'), 'Detail modal is initially hidden');
      assert(!searchSection.classList.contains('hidden'), 'Search section is visible');

      comicCard.click();
      assert(!detailModal.classList.contains('hidden'), 'Clicking comic card in Search opens detail modal without redirecting or breaking');
      assert(!searchSection.classList.contains('hidden'), 'User remains in Search tab with modal on top');

      // Wait a tick for detail promises
      await new Promise(r => setTimeout(r, 60));
      assert(document.getElementById('comicDetailTitle').textContent === 'Solo Swordmaster Mock', 'Modal displays comic title from search result');

      // Close modal
      const btnCloseModal = document.getElementById('btnComicDetailClose');
      btnCloseModal.click();
      assert(detailModal.classList.contains('hidden'), 'Detail modal closes smoothly in search tab');

      // 10. Test Ephemeral Easter Egg: Leaving comic tab relocks Komiktap immediately
      await window.libraryManager.switchNavTab('comic');
      assert(tabKomiktap.classList.contains('hidden'), 'Komiktap tab is hidden upon entering comic tab');

      // Unlock with 10x clicks
      for (let i = 0; i < 10; i++) {
        tabComic.click();
      }
      assert(!tabKomiktap.classList.contains('hidden'), 'Komiktap tab is revealed after 10x clicks');

      // Leave tab to 'home'
      await window.libraryManager.switchNavTab('home');

      // Return to 'comic' - Komiktap MUST be gone and relocked
      await window.libraryManager.switchNavTab('comic');
      assert(tabKomiktap.classList.contains('hidden'), 'Komiktap tab is removed/hidden again after leaving the tab');

      // Accidental single click does NOT reveal it
      tabComic.click();
      assert(tabKomiktap.classList.contains('hidden'), 'Single click does not unlock Komiktap');

      // 10 clicks unlocks it again
      for (let i = 0; i < 10; i++) {
        tabComic.click();
      }
      assert(!tabKomiktap.classList.contains('hidden'), 'Komiktap tab can be re-unlocked with 10x clicks');

      // Leaving to 'search' also relocks it
      await window.libraryManager.switchNavTab('search');
      await window.libraryManager.switchNavTab('comic');
      assert(tabKomiktap.classList.contains('hidden'), 'Leaving to search tab also removes/relocks Komiktap');

      return results;
    })();
  `);

  console.log('\n========================================');
  console.log('ELECTRON COMIC FEATURES INTEGRATION TEST');
  console.log('========================================');
  testResults.forEach(r => console.log(r));
  console.log('========================================');
  console.log('✅ ALL INTEGRATION ASSERTIONS PASSED!\n');

  win.close();
  app.quit();
}

runTest().catch(err => {
  console.error('\n❌ TEST FAILED:', err);
  app.quit();
  process.exit(1);
});
