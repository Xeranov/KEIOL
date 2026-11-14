/**
 * Electron DOM Verification for Turn 6 Features
 */
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');

app.whenReady().then(async () => {
  // Mock IPC handlers to support full initialization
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
  ipcMain.handle('idlix:getMovieDetail', () => ({ id: 12345, title: 'Inception', overview: 'A dream within a dream', cast: [] }));
  ipcMain.handle('idlix:getSeriesDetail', () => ({ id: 54321, title: 'Breaking Bad', overview: 'Chemistry teacher', seasons: [] }));
  ipcMain.handle('idlix:initiateStreamSession', () => ({ sessionToken: 'mock_token', gateToken: 'mock_gate' }));
  ipcMain.handle('idlix:claimAndRedeemStream', () => ({ videoUrl: 'https://test/stream.m3u8' }));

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

  win.webContents.on('console-message', (_e, _lvl, msg) => console.log('RENDERER:', msg));

  await win.loadFile(path.join(__dirname, '../renderer/index.html'));

  const result = await win.webContents.executeJavaScript(`
    (async () => {
      // Allow async app and managers to initialize
      await new Promise(r => setTimeout(r, 700));

      const btnSkipIntro = document.getElementById('btnSkipIntroControls');
      const skipIntroText = btnSkipIntro ? btnSkipIntro.querySelector('.skip-intro-text')?.textContent : '';

      // Test Idlix detail open and billboard guard
      const idlix = window.idlixManager;
      let idlixDetailTested = false;
      let idlixHeaderBarRemoved = false;
      let idlixBillboardGuarded = false;

      if (idlix) {
        await idlix.openDetail({ id: 12345, title: 'Test Film', slug: 'test-film', contentType: 'movie' });
        const detailContainer = document.getElementById('idlixDetailContainer');
        const billboard = document.getElementById('idlixBillboard');
        const hasHeaderBar = !!detailContainer.querySelector('.idlix-detail-header-bar');
        const hasCloseDetail = !!detailContainer.querySelector('.btn-close-detail');

        idlixHeaderBarRemoved = !hasHeaderBar && hasCloseDetail;

        // Try triggering renderBillboardSlide while detail is open
        idlix.billboardItems = [{ id: 1, title: 'Featured Billboard' }];
        idlix.renderBillboardSlide(0);
        idlixBillboardGuarded = billboard.classList.contains('hidden') && idlix.isDetailOpen;

        idlix.closeDetail();
        idlixDetailTested = !idlix.isDetailOpen;
      }

      // Test Donghua Series Banner Card
      const otaku = window.otakudesuManager;
      let donghuaBannerCardTested = false;
      let noDonghuaHeadBanner = false;

      if (otaku && typeof otaku.renderDonghuaBannerCard === 'function') {
        const cardHtml = otaku.renderDonghuaBannerCard({
          title: 'Battle Through the Heavens',
          poster: 'btth.jpg',
          slug: 'btth',
          source: 'anichin',
          isDonghua: true,
          latestEpisode: 'Episode 120'
        });
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = cardHtml;
        const bannerCard = tempDiv.querySelector('.donghua-banner-card');
        const bannerMedia = tempDiv.querySelector('.donghua-banner-media');
        const badgeTag = tempDiv.querySelector('.donghua-badge-tag');
        const badgeEp = tempDiv.querySelector('.donghua-badge-ep');
        const quickBtn = tempDiv.querySelector('.btn-card-quick-anichin');

        donghuaBannerCardTested = !!(bannerCard && bannerMedia && badgeTag && badgeEp && quickBtn);
        noDonghuaHeadBanner = !document.getElementById('donghuaFeaturedBanner');
      }

      // Test Playlist vs History & Wishlist / Compact Mode
      const lib = window.libraryManager;
      let wishlistTabTested = false;
      let historyTabTested = false;
      let wishlistCardTested = false;
      let compactCardTested = false;
      let resumeRedirectTested = false;

      if (lib) {
        // Switch to playlist (Wishlist)
        await lib.switchNavTab('playlist');
        wishlistTabTested = lib.activeNav === 'playlist' && lib.activePlaylistSubTab === 'wishlist';

        // Switch to history
        await lib.switchNavTab('history');
        historyTabTested = lib.activeNav === 'history' && lib.activePlaylistSubTab === 'history';

        // Test createWishlistRowCard
        const wCard = lib.createWishlistRowCard({
          id: 'test-wishlist',
          title: 'Wishlist Item',
          source: 'idlix',
          type: 'series',
          episodeTitle: 'Episode 2',
          currentTime: 300,
          duration: 1200,
          progressPercent: 25
        });
        const wMedia = wCard.querySelector('.wishlist-card-media');
        const wContent = wCard.querySelector('.wishlist-card-content');
        const wAside = wCard.querySelector('.wishlist-card-aside');
        const wEpBox = wCard.querySelector('.wishlist-ep-box');
        const wResume = wCard.querySelector('.btn-wishlist-resume');
        wishlistCardTested = !!(wMedia && wContent && wAside && wEpBox && wResume);

        // Test createCompactRowCard
        const cCard = lib.createCompactRowCard({
          id: 'test-compact',
          title: 'Compact Item',
          source: 'anime',
          episodeTitle: 'Episode 8',
          currentTime: 600,
          duration: 1200,
          progressPercent: 50
        });
        const cThumb = cCard.querySelector('.compact-thumb');
        const cInfo = cCard.querySelector('.compact-info');
        const cResume = cCard.querySelector('.btn-compact-resume');
        compactCardTested = !!(cThumb && cInfo && cResume);

        // Test Resume Redirect to Detail
        let detailRedirectIdlix = false;
        let detailRedirectAnichin = false;
        if (window.idlixManager) {
          const origOpen = window.idlixManager.openDetail;
          window.idlixManager.openDetail = async () => { detailRedirectIdlix = true; };
          await lib.resumePlaylistItem({ id: 'idlix:999', source: 'idlix', type: 'movie', title: 'Inception' });
          window.idlixManager.openDetail = origOpen;
        }

        if (window.otakudesuManager) {
          const origOpenAnichin = window.otakudesuManager.openAnichinDetail;
          window.otakudesuManager.openAnichinDetail = async () => { detailRedirectAnichin = true; };
          await lib.resumePlaylistItem({ id: 'anichin-btth', source: 'anichin', isAnichin: true, title: 'BTTH' });
          window.otakudesuManager.openAnichinDetail = origOpenAnichin;
        }

        resumeRedirectTested = detailRedirectIdlix && detailRedirectAnichin;
      }

      return {
        skipIntroText,
        idlixHeaderBarRemoved,
        idlixBillboardGuarded,
        idlixDetailTested,
        donghuaBannerCardTested,
        noDonghuaHeadBanner,
        wishlistTabTested,
        historyTabTested,
        wishlistCardTested,
        compactCardTested,
        resumeRedirectTested
      };
    })()
  `);

  console.log('ELECTRON VERIFICATION RESULTS:\n', JSON.stringify(result, null, 2));

  if (result.skipIntroText !== '85s') throw new Error('Skip intro text is not 85s: ' + result.skipIntroText);
  if (!result.idlixHeaderBarRemoved) throw new Error('Idlix header bar not removed or close button missing');
  if (!result.idlixBillboardGuarded) throw new Error('Idlix billboard was not guarded when detail is open');
  if (!result.idlixDetailTested) throw new Error('Idlix detail close failed');
  if (!result.donghuaBannerCardTested) throw new Error('Donghua banner card structure test failed');
  if (!result.noDonghuaHeadBanner) throw new Error('Donghua head banner was not removed');
  if (!result.wishlistTabTested) throw new Error('Daftar Putar (Wishlist) tab navigation failed');
  if (!result.historyTabTested) throw new Error('Riwayat Tontonan tab navigation failed');
  if (!result.wishlistCardTested) throw new Error('Wishlist 1-column card structure failed');
  if (!result.compactCardTested) throw new Error('Compact mode card structure failed');
  if (!result.resumeRedirectTested) throw new Error('Resume button detail redirect failed');

  console.log('\n✓ PASS: ALL 5 TURN 6 FEATURES VERIFIED IN LIVE ELECTRON RUNTIME!');
  app.quit();
});
