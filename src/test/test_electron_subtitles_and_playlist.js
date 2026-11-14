/**
 * End-to-End Electron Click-Through & DOM Test
 * Verifies Subtitle Customization Modal, live preview, and Playlist Tab Navigation in Chromium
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
  ipcMain.handle('otakudesu:getOngoing', () => []);
  ipcMain.handle('otakudesu:getSchedule', () => []);
  ipcMain.handle('otakudesu:getGenres', () => []);
  ipcMain.handle('otakudesu:getAnimeList', () => []);
  ipcMain.handle('kusonime:getAnimeList', () => []);
  ipcMain.handle('anichin:getOngoing', () => []);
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

  win.loadFile(path.join(__dirname, '../renderer/index.html'));

  win.webContents.on('did-finish-load', async () => {
    try {
      await new Promise(r => setTimeout(r, 600));

      const results = await win.webContents.executeJavaScript(`
        (async () => {
          const res = {
            hasSubtitleModal: !!document.getElementById('subtitleSettingsModal'),
            hasTabPlaylist: !!document.getElementById('tabPlaylist'),
            hasPlaylistSection: !!document.getElementById('playlistSection'),
            hasSubtitleManager: !!window.subtitleSettingsManager,
            hasLibraryManager: !!window.libraryManager
          };

          // 1. Test Playlist tab via switchNavTab
          if (window.libraryManager) {
            await window.libraryManager.switchNavTab('playlist');
            await new Promise(r => setTimeout(r, 200));

            const playlistSection = document.getElementById('playlistSection');
            const tabPlaylist = document.getElementById('tabPlaylist');
            res.playlistSectionVisible = !playlistSection.classList.contains('hidden');
            res.tabPlaylistActive = tabPlaylist.classList.contains('active');

            const playlistGrid = document.getElementById('playlistGrid');
            res.playlistCardsCount = playlistGrid.querySelectorAll('.playlist-card').length;
          }

          // 2. Test Subtitle Settings Manager & Modal
          const modal = document.getElementById('subtitleSettingsModal');
          window.subtitleSettingsManager.openModal();
          await new Promise(r => setTimeout(r, 50));
          res.modalOpened = !modal.classList.contains('hidden');

          // Change settings
          const selSize = document.getElementById('subFontSize');
          selSize.value = '150';
          selSize.dispatchEvent(new Event('change'));

          const selColor = document.getElementById('subFontColor');
          selColor.value = '#ffff00';
          selColor.dispatchEvent(new Event('change'));

          const selEdge = document.getElementById('subEdgeStyle');
          selEdge.value = 'outline';
          selEdge.dispatchEvent(new Event('change'));

          await new Promise(r => setTimeout(r, 50));

          // Check preview styles
          const previewText = document.getElementById('subPreviewText');
          const subDisplay = document.getElementById('subtitleDisplay');

          res.previewFontSize = previewText.style.fontSize;
          res.previewColor = previewText.style.color;
          res.subDisplayFontSize = subDisplay.style.fontSize;
          res.subDisplayColor = subDisplay.style.color;

          // Test Reset button
          const btnReset = document.getElementById('btnResetSubSettings');
          btnReset.click();
          await new Promise(r => setTimeout(r, 50));

          res.afterResetSize = selSize.value;
          res.afterResetColor = selColor.value;

          // Close modal
          window.subtitleSettingsManager.closeModal();
          res.modalClosed = modal.classList.contains('hidden');

          return res;
        })()
      `);

      console.log('ELECTRON DOM TEST RESULTS:', JSON.stringify(results, null, 2));

      if (
        results.hasSubtitleModal &&
        results.hasTabPlaylist &&
        results.playlistSectionVisible &&
        results.tabPlaylistActive &&
        results.playlistCardsCount === 1 &&
        results.modalOpened &&
        results.previewColor.includes('255, 255, 0') &&
        results.afterResetSize === '100' &&
        results.modalClosed
      ) {
        console.log('✓ PASS: All Electron DOM tests for Subtitle Settings & Playlist Tab passed successfully!');
        app.exit(0);
      } else {
        console.error('❌ FAIL: Some assertions failed in Electron DOM test.');
        app.exit(1);
      }
    } catch (err) {
      console.error('❌ ERROR running Electron DOM test:', err);
      app.exit(1);
    }
  });
});
