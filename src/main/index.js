const { app, BrowserWindow, ipcMain, dialog, shell, session } = require('electron');
const path = require('path');
const mediaServer = require('./mediaServer');
const { probeMedia } = require('./probeService');
const libraryService = require('./libraryService');
const otakudesuService = require('./otakudesuService');
const kusonimeService = require('./kusonimeService');
const anichinService = require('./anichinService');
const idlixService = require('./idlixService');
const lk21Service = require('./lk21Service');
const { isDebugEnabled, debugLog } = require('./debugLogger');
const bacakomikService = require('./bacakomikService');
const komiktapService = require('./komiktapService');
const comixService = require('./comixService');
const doujindesuService = require('./doujindesuService');
const nhentaiService = require('./nhentaiService');
const downloadManager = require('./downloadManager');
const extractorService = require('./extractorService');
const aniSkipService = require('./aniSkipService');
const trayManager = require('./trayManager');
const updateService = require('./updateService');

let mainWindow = null;

async function createWindow() {
  // Start local streaming server
  await mediaServer.start();

  // Set up request headers for media streaming CDNs (e.g. yourUpload, VidHide, OK.ru, Ani-Chin, etc.)
  session.defaultSession.webRequest.onBeforeSendHeaders((details, callback) => {
    const url = details.url.toLowerCase();
    const requestHeaders = { ...details.requestHeaders };
    if (url.includes('vidcache.net') || url.includes('yourupload.com')) {
      requestHeaders['Referer'] = 'https://www.yourupload.com/';
      requestHeaders['Origin'] = 'https://www.yourupload.com';
    } else if (url.includes('dramiyos-cdn') || url.includes('acek-cdn') || url.includes('vidhide') || url.includes('morencius.com')) {
      requestHeaders['Referer'] = 'https://odvidhide.com/';
    } else if (url.includes('majorplay.net') || url.includes('idlixku.com') || url.includes('/v/z') || url.includes('.majorplay.')) {
      requestHeaders['Referer'] = 'https://z3.idlixku.com/';
      requestHeaders['Origin'] = 'https://z3.idlixku.com';
    } else if (url.includes('desustream') || url.includes('desudrive') || url.includes('playdesu') || url.includes('desuwatch') || url.includes('odesu') || url.includes('moeplay') || url.includes('desudesu')) {
      requestHeaders['Referer'] = 'https://otakudesu.blog/';
    } else if (url.includes('googlevideo.com') || url.includes('videoplayback')) {
      // Google Video CDN: MUST NOT have blogger / foreign referer, and must use standard Chrome User-Agent to prevent 403 Forbidden
      delete requestHeaders['Referer'];
      delete requestHeaders['referer'];
      delete requestHeaders['Origin'];
      delete requestHeaders['origin'];
      delete requestHeaders['User-Agent'];
      delete requestHeaders['user-agent'];
      requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    } else if (url.includes('blogger.com') || url.includes('googleusercontent.com') || url.includes('blogspot.com')) {
      requestHeaders['Referer'] = 'https://odgoingthree.blogspot.com/';
      delete requestHeaders['User-Agent'];
      delete requestHeaders['user-agent'];
      requestHeaders['User-Agent'] = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
    } else if (url.includes('ok.ru') || url.includes('vkuser.net')) {
      requestHeaders['Referer'] = 'https://ok.ru/';
      requestHeaders['Origin'] = 'https://ok.ru';
    } else if (url.includes('ani-chin.id')) {
      requestHeaders['Referer'] = 'https://ani-chin.id/';
    } else if (url.includes('assetsy.de')) {
      requestHeaders['Referer'] = 'https://tv13.lk21official.cc/';
    } else if (url.includes('abyssplayer.com') || url.includes('abyss.to')) {
      const curRef = requestHeaders['Referer'] || requestHeaders['referer'] || '';
      if (!curRef || curRef.startsWith('http://127.0.0.1') || curRef.startsWith('http://localhost')) {
        requestHeaders['Referer'] = 'https://videonode.de/';
      }
    } else if (url.includes('mfw09.org')) {
      requestHeaders['X-Embed-Origin'] = 'https://videonode.de';
      requestHeaders['X-Embed-Referer'] = 'https://videonode.de/';
    } else if (url.includes('bacakomik.my') || url.includes('amatipolanyatirudesainnya') || url.includes('bukansiapasiapa')) {
      requestHeaders['Referer'] = 'https://bacakomik.my/';
    } else if (url.includes('komiktap.info') || url.includes('uqni.net')) {
      requestHeaders['Referer'] = 'https://komiktap.info/';
    }
    callback({ cancel: false, requestHeaders });
  });

  // Izinkan iframe embed streaming untuk anime lawas (hilangkan proteksi frame-ancestors & x-frame-options)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const responseHeaders = { ...details.responseHeaders };
    for (const key of Object.keys(responseHeaders)) {
      if (/^(x-frame-options|content-security-policy|content-security-policy-report-only)$/i.test(key)) {
        delete responseHeaders[key];
      }
    }
    if (!Object.keys(responseHeaders).some(k => k.toLowerCase() === 'access-control-allow-origin')) {
      responseHeaders['Access-Control-Allow-Origin'] = ['*'];
    }
    callback({ cancel: false, responseHeaders });
  });

  const appIcon = process.platform === 'win32'
    ? path.join(__dirname, '../../build/icon.ico')
    : path.join(__dirname, '../../build/icon.png');

  mainWindow = new BrowserWindow({
    title: 'KEIOL',
    icon: appIcon,
    width: 1240,
    height: 760,
    minWidth: 720,
    minHeight: 450,
    backgroundColor: '#0f0f0f',
    frame: false, // Clean custom borderless window without taskbar overlap
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      webSecurity: false
    }
  });

  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  // Block ad popups from iframe embed players while allowing external YouTube trailer links
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\/(?:www\.|m\.)?(?:youtube\.com|youtu\.be)\//i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  // Forward download events to renderer
  downloadManager.onProgress((data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('download:progress', data);
    }
  });

  // Maximize / Unmaximize events
  mainWindow.on('maximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:state-changed', { isMaximized: true });
    }
  });

  mainWindow.on('unmaximize', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:state-changed', { isMaximized: false });
    }
  });

  // Fullscreen events
  mainWindow.on('enter-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullscreen-changed', { isFullScreen: true });
    }
  });

  mainWindow.on('leave-full-screen', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('window:fullscreen-changed', { isFullScreen: false });
    }
  });

  // Handle close event for minimize to tray
  mainWindow.on('close', (event) => {
    if (!app.isQuitting && trayManager.isCloseToTrayEnabled()) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // Stop active playback and HLS renewal sessions whenever window hides to tray
  mainWindow.on('hide', () => {
    mediaServer.closeAllIdlixSessions();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('app:stop-playback');
    }
  });

  // Handle file passed via CLI arguments (e.g. electron . "sample.mkv")
  const initialFile = process.argv.slice(1).find(arg => {
    const ext = path.extname(arg).toLowerCase();
    return ['.mp4', '.mkv', '.avi', '.mov', '.webm', '.flv', '.wmv', '.ts'].includes(ext);
  });

  if (initialFile) {
    mainWindow.webContents.on('did-finish-load', () => {
      mainWindow.webContents.send('app:open-file', path.resolve(initialFile));
    });
  }

  // Initialize Windows System Tray & Update Service
  trayManager.init(mainWindow);
  updateService.init(mainWindow);
}

// IPC Handlers: Dialogs
ipcMain.handle('dialog:openFile', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih File Video',
    properties: ['openFile'],
    filters: [
      {
        name: 'Video Files',
        extensions: ['mp4', 'mkv', 'avi', 'mov', 'webm', 'flv', 'wmv', 'ts', 'm4v', 'vob', '3gp', 'mpg', 'mpeg', 'ogv']
      },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

ipcMain.handle('dialog:openSubtitle', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih File Subtitle',
    properties: ['openFile'],
    filters: [
      { name: 'Subtitles', extensions: ['srt', 'vtt', 'ass', 'ssa'] },
      { name: 'All Files', extensions: ['*'] }
    ]
  });

  if (!result.canceled && result.filePaths.length > 0) {
    return result.filePaths[0];
  }
  return null;
});

// IPC Handlers: Media Engine
ipcMain.handle('media:probe', async (_event, filePath) => {
  return await probeMedia(filePath);
});

ipcMain.handle('server:getPort', () => {
  return mediaServer.port;
});

// IPC Handlers: Library & Gallery
ipcMain.handle('library:scan', () => {
  return libraryService.scanLibrary();
});

ipcMain.handle('library:getPath', () => {
  return libraryService.getLibraryPath();
});

ipcMain.handle('library:setPath', (_event, newPath) => {
  return libraryService.setLibraryPath(newPath);
});

ipcMain.handle('library:chooseFolder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih Folder Utama Anime',
    properties: ['openDirectory', 'createDirectory']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const chosen = result.filePaths[0];
    libraryService.setLibraryPath(chosen);
    return libraryService.scanLibrary();
  }
  return null;
});

ipcMain.handle('library:openFolderInExplorer', async (_event, customPath) => {
  const fs = require('fs');
  const targetDir = customPath || libraryService.getLibraryPath();
  if (targetDir) {
    if (!fs.existsSync(targetDir)) {
      try {
        fs.mkdirSync(targetDir, { recursive: true });
      } catch (err) {}
    }
    await shell.openPath(targetDir);
    return true;
  }
  return false;
});

ipcMain.handle('library:saveProgress', (_event, animePath, episodePath, episodeName, currentTime, duration) => {
  libraryService.saveProgress(animePath, episodePath, episodeName, currentTime, duration);
  return true;
});

ipcMain.handle('library:getContinueWatching', () => {
  return libraryService.getContinueWatching();
});

// IPC Handlers: Download Folder Settings
ipcMain.handle('library:getDownloadPath', () => {
  return libraryService.getDownloadPath();
});

ipcMain.handle('library:setDownloadPath', (_event, newPath) => {
  return libraryService.setDownloadPath(newPath);
});

ipcMain.handle('library:chooseDownloadFolder', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    title: 'Pilih Folder Unduhan Web',
    properties: ['openDirectory', 'createDirectory']
  });
  if (!result.canceled && result.filePaths.length > 0) {
    const chosen = result.filePaths[0];
    libraryService.setDownloadPath(chosen);
    return chosen;
  }
  return null;
});

ipcMain.handle('library:openDownloadFolder', async () => {
  const fs = require('fs');
  const targetDir = libraryService.getDownloadPath();
  if (targetDir) {
    if (!fs.existsSync(targetDir)) {
      try { fs.mkdirSync(targetDir, { recursive: true }); } catch (err) {}
    }
    await shell.openPath(targetDir);
    return true;
  }
  return false;
});

// IPC Handler: Scan khusus folder unduhan (terpisah dari library Beranda)
ipcMain.handle('library:scanDownloads', () => {
  return libraryService.scanDownloads();
});

// IPC Handler: Hapus satu serial anime dari disk
ipcMain.handle('library:deleteSeries', async (_event, seriesPath) => {
  return libraryService.deleteSeries(seriesPath);
});

// IPC Handler: Hapus semua file di folder unduhan
ipcMain.handle('library:deleteAllDownloads', async () => {
  return libraryService.deleteAllDownloads();
});

// IPC Handler: Hapus cache & reset preferensi
ipcMain.handle('app:clearCacheSettings', async () => {
  return libraryService.clearCacheAndSettings();
});

// IPC Handler: Factory Reset total
ipcMain.handle('app:factoryReset', async () => {
  return libraryService.factoryReset();
});

// IPC Handlers: Batch Archive Extractor
ipcMain.handle('archive:isArchive', (_event, filePath) => {
  return extractorService.isArchive(filePath);
});

ipcMain.handle('archive:extract', async (_event, archivePath, targetDir, options) => {
  return await extractorService.extractArchive(archivePath, targetDir, options);
});

// IPC Handler: Buka URL di browser sistem default
ipcMain.handle('shell:openExternal', async (_event, url) => {
  if (url && typeof url === 'string' && (url.startsWith('http://') || url.startsWith('https://'))) {
    await shell.openExternal(url);
    return true;
  }
  return false;
});

// IPC Handlers: Online Watch History
ipcMain.handle('library:saveOnlineProgress', (_event, animeSlug, animeTitle, episodeUrl, episodeTitle, currentTime, duration, poster, extra) => {
  libraryService.saveOnlineProgress(animeSlug, animeTitle, episodeUrl, episodeTitle, currentTime, duration, poster, extra);
  return true;
});

ipcMain.handle('library:getOnlineHistory', () => {
  return libraryService.getOnlineHistory();
});

ipcMain.handle('library:getAllWatchHistory', () => {
  return libraryService.getAllWatchHistory();
});

ipcMain.handle('library:deleteOnlineProgress', (_event, slug) => {
  libraryService.deleteOnlineProgress(slug);
  return true;
});

ipcMain.handle('library:deleteHistoryItem', (_event, id, type) => {
  return libraryService.deleteHistoryItem(id, type);
});

ipcMain.handle('library:clearAllHistory', () => {
  return libraryService.clearAllHistory();
});

ipcMain.handle('library:clearContinueWatching', () => {
  return libraryService.clearContinueWatching();
});

// IPC Handlers: Otakudesu Integration
ipcMain.handle('otakudesu:getOngoing', async (_event, page) => {
  return await otakudesuService.getOngoing(page);
});

ipcMain.handle('otakudesu:getSchedule', async () => {
  return await otakudesuService.getSchedule();
});

ipcMain.handle('otakudesu:getGenres', async () => {
  return await otakudesuService.getGenres();
});

ipcMain.handle('otakudesu:getAnimeByGenre', async (_event, genreSlug, page) => {
  return await otakudesuService.getAnimeByGenre(genreSlug, page);
});

ipcMain.handle('otakudesu:getAnimeList', async () => {
  return await otakudesuService.getAnimeList();
});

ipcMain.handle('otakudesu:search', async (_event, query) => {
  return await otakudesuService.search(query);
});

ipcMain.handle('otakudesu:getDetail', async (_event, urlOrSlug) => {
  return await otakudesuService.getAnimeDetail(urlOrSlug);
});

ipcMain.handle('otakudesu:getEpisodeStream', async (_event, urlOrSlug) => {
  return await otakudesuService.getEpisodeStream(urlOrSlug);
});

ipcMain.handle('otakudesu:resolveStreamUrl', async (_event, embedUrl) => {
  return await otakudesuService.resolveStreamUrl(embedUrl);
});

ipcMain.handle('otakudesu:resolveMirrorServer', async (_event, payload) => {
  return await otakudesuService.resolveMirrorServer(payload);
});

ipcMain.handle('otakudesu:getBatchDetails', async (_event, urlOrSlug) => {
  return await otakudesuService.getBatchDetails(urlOrSlug);
});

// IPC Handlers: Kusonime Integration (Batch Download Source)
ipcMain.handle('kusonime:search', async (_event, query) => {
  return await kusonimeService.search(query);
});

ipcMain.handle('kusonime:getDetail', async (_event, urlOrSlug) => {
  return await kusonimeService.getAnimeDetail(urlOrSlug);
});

ipcMain.handle('kusonime:getAnimeList', async () => {
  return await kusonimeService.getAnimeList();
});

// IPC Handlers: Ani-Chin Integration (Donghua Streaming & Downloads)
ipcMain.handle('anichin:getOngoing', async (_event, page) => {
  return await anichinService.getOngoing(page);
});

ipcMain.handle('anichin:getSchedule', async () => {
  return await anichinService.getSchedule();
});

ipcMain.handle('anichin:getAnimeList', async () => {
  return await anichinService.getAnimeList();
});

ipcMain.handle('anichin:getDetail', async (_event, urlOrSlug) => {
  return await anichinService.getDetail(urlOrSlug);
});

ipcMain.handle('anichin:getAnimeDetail', async (_event, urlOrSlug) => {
  return await anichinService.getDetail(urlOrSlug);
});

ipcMain.handle('anichin:getEpisodeStream', async (_event, urlOrSlug) => {
  return await anichinService.getEpisodeStream(urlOrSlug);
});

ipcMain.handle('anichin:resolveServer', async (_event, embedUrl, serverName) => {
  return await anichinService.resolveServerEmbed(embedUrl, serverName);
});

ipcMain.handle('anichin:search', async (_event, query) => {
  return await anichinService.search(query);
});

// IPC Handlers: Idlix Movies & TV Series Integration
ipcMain.handle('idlix:getMovies', async (_event, options) => {
  return await idlixService.getMovies(options);
});

ipcMain.handle('idlix:getSeries', async (_event, options) => {
  return await idlixService.getSeries(options);
});

ipcMain.handle('idlix:getMovieDetail', async (_event, slug) => {
  return await idlixService.getMovieDetail(slug);
});

ipcMain.handle('idlix:getSeriesDetail', async (_event, slug) => {
  return await idlixService.getSeriesDetail(slug);
});

ipcMain.handle('idlix:getSeasonEpisodes', async (_event, slug, seasonNumber) => {
  return await idlixService.getSeasonEpisodes(slug, seasonNumber);
});

ipcMain.handle('idlix:search', async (_event, query, type) => {
  return await idlixService.search(query, type);
});

ipcMain.handle('idlix:getFilterOptions', async (_event, type) => {
  return await idlixService.getFilterOptions(type);
});

ipcMain.handle('idlix:getTrending', async () => {
  return await idlixService.getTrending();
});

ipcMain.handle('idlix:initiateStreamSession', async (_event, contentType, contentId) => {
  return await idlixService.initiateStreamSession(contentType, contentId);
});

ipcMain.handle('idlix:claimAndRedeemStream', async (_event, gateToken, unlockAt) => {
  return await idlixService.claimAndRedeemStream(gateToken, unlockAt);
});

ipcMain.handle('idlix:getStreamDirect', async (_event, contentType, contentId) => {
  return await idlixService.getStreamDirect(contentType, contentId);
});

ipcMain.handle('idlix:renewStreamSession', async (_event, contentType, contentId) => {
  return await idlixService.renewStreamSession(contentType, contentId);
});

ipcMain.handle('idlix:closeStreamSession', (_event, contentType, contentId) => {
  if (contentType && contentId) {
    mediaServer.closeIdlixSession(`${contentType}:${contentId}`);
  }
  return { success: true };
});

ipcMain.handle('idlix:login', async (_event, identifier, password) => {
  return await idlixService.login(identifier, password);
});

ipcMain.handle('idlix:logout', async () => {
  return await idlixService.logout();
});

ipcMain.handle('idlix:getCurrentUser', async () => {
  return await idlixService.getCurrentUser();
});

// IPC Handlers: LK21 & Nontondrama Movie/Series Service
ipcMain.handle('lk21:getHome', async () => {
  return await lk21Service.getHome();
});

ipcMain.handle('lk21:getMovies', async (_event, options) => {
  return await lk21Service.getMovies(options);
});

ipcMain.handle('lk21:getSeries', async (_event, options) => {
  return await lk21Service.getSeries(options);
});

ipcMain.handle('lk21:getTrending', async (_event, options) => {
  return await lk21Service.getTrending(options);
});

ipcMain.handle('lk21:getDetail', async (_event, slug, contentType) => {
  return await lk21Service.getDetail(slug, contentType);
});

ipcMain.handle('lk21:search', async (_event, query) => {
  return await lk21Service.search(query);
});

ipcMain.handle('lk21:getFilterOptions', () => {
  return lk21Service.getFilterOptions();
});

ipcMain.handle('lk21:resolveStream', async (_event, slug, options) => {
  try {
    return await lk21Service.resolveStream(slug, options);
  } catch (err) {
    return {
      error: true,
      code: err.code || 'LK21_STREAM_ERROR',
      message: err.message,
      targetUrl: err.targetUrl || '',
      embedParent: err.embedParent || '',
      embedOrigin: err.embedOrigin || '',
      serverName: err.serverName || '',
      webUrl: err.webUrl || '',
      servers: err.servers || []
    };
  }
});

ipcMain.handle('lk21:openVerification', async (_event, targetUrl, metaOrReferer) => {
  return await lk21Service.openVerificationWindow(targetUrl, metaOrReferer);
});


// IPC Handler: Application Version
ipcMain.handle('app:getVersion', () => {
  return app.getVersion();
});

// IPC Handler: AniSkip Precise Skip Times & Redundant Validation
ipcMain.handle('aniskip:getSkipTimes', async (_event, animeTitle, episodeNum) => {
  return await aniSkipService.getSkipTimes(animeTitle, episodeNum);
});

ipcMain.handle('aniskip:validateSkipIntervals', (_event, intervals, videoDuration) => {
  return aniSkipService.validateSkipIntervals(intervals, videoDuration);
});

ipcMain.handle('aniskip:extractEpisodeNumber', (_event, rawString, animeTitle) => {
  return aniSkipService.extractEpisodeNumber(rawString, animeTitle);
});

// IPC Handlers: Background Download Manager
ipcMain.handle('download:start', async (_event, options) => {
  return await downloadManager.startDownload(options);
});

ipcMain.handle('download:cancel', (_event, downloadId) => {
  return downloadManager.cancelDownload(downloadId);
});

ipcMain.handle('download:getActive', () => {
  return downloadManager.getActiveDownloads();
});

// IPC Handlers: BacaKomik Integration
ipcMain.handle('bacakomik:getHome', async () => {
  return await bacakomikService.getHome();
});
ipcMain.handle('bacakomik:getList', async (_event, options) => {
  return await bacakomikService.getList(options);
});
ipcMain.handle('bacakomik:search', async (_event, query, page) => {
  return await bacakomikService.search(query, page);
});
ipcMain.handle('bacakomik:getDetail', async (_event, slugOrUrl) => {
  return await bacakomikService.getDetail(slugOrUrl);
});
ipcMain.handle('bacakomik:getChapter', async (_event, slugOrUrl) => {
  return await bacakomikService.getChapter(slugOrUrl);
});

// IPC Handlers: Komiktap Integration (18+ Manhwa / Comic Source)
ipcMain.handle('komiktap:getHome', async () => {
  return await komiktapService.getHome();
});
ipcMain.handle('komiktap:search', async (_event, query, page) => {
  return await komiktapService.search(query, page);
});
ipcMain.handle('komiktap:getDetail', async (_event, slugOrUrl) => {
  return await komiktapService.getDetail(slugOrUrl);
});
ipcMain.handle('komiktap:getChapter', async (_event, slugOrUrl) => {
  return await komiktapService.getChapter(slugOrUrl);
});

// IPC Handlers: Comix.ws Integration (English Comic Source)
ipcMain.handle('comix:getHome', async () => {
  return await comixService.getHome();
});
ipcMain.handle('comix:getList', async (_event, options) => {
  return await comixService.getList(options);
});
ipcMain.handle('comix:search', async (_event, query, page) => {
  return await comixService.search(query, page);
});
ipcMain.handle('comix:getDetail', async (_event, slugOrUrl) => {
  return await comixService.getDetail(slugOrUrl);
});
ipcMain.handle('comix:getChapter', async (_event, slugOrUrl) => {
  return await comixService.getChapter(slugOrUrl);
});
ipcMain.handle('comix:openChallenge', async (_event, targetUrl) => {
  return await comixService.openVerificationWindow(targetUrl);
});

// IPC Handlers: Doujindesu (18+ Comic Source)
ipcMain.handle('doujindesu:getHome', async (_event, page) => {
  return await doujindesuService.getHome(page);
});
ipcMain.handle('doujindesu:search', async (_event, query, page) => {
  return await doujindesuService.search(query, page);
});
ipcMain.handle('doujindesu:getDetail', async (_event, slugOrUrl) => {
  return await doujindesuService.getDetail(slugOrUrl);
});
ipcMain.handle('doujindesu:getChapter', async (_event, chapterUrlOrId) => {
  return await doujindesuService.getChapter(chapterUrlOrId);
});
ipcMain.handle('doujindesu:openChallenge', async (_event, targetUrl) => {
  return await doujindesuService.openVerificationWindow(targetUrl);
});

// IPC Handlers: NHentai (18+ Comic Source)
ipcMain.handle('nhentai:getHome', async (_event, page) => {
  return await nhentaiService.getHome(page);
});
ipcMain.handle('nhentai:search', async (_event, query, page) => {
  return await nhentaiService.search(query, page);
});
ipcMain.handle('nhentai:getDetail', async (_event, slugOrUrl) => {
  return await nhentaiService.getDetail(slugOrUrl);
});
ipcMain.handle('nhentai:getChapter', async (_event, chapterUrlOrId) => {
  return await nhentaiService.getChapter(chapterUrlOrId);
});
ipcMain.handle('nhentai:openChallenge', async (_event, targetUrl) => {
  return await nhentaiService.openVerificationWindow(targetUrl);
});

// IPC Handlers: Window Management
ipcMain.handle('window:minimize', () => {
  if (mainWindow) mainWindow.minimize();
});

ipcMain.handle('window:maximize', () => {
  if (!mainWindow) return false;
  if (mainWindow.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow.maximize();
  }
  return mainWindow.isMaximized();
});

ipcMain.handle('window:close', () => {
  if (mainWindow) mainWindow.close();
});

ipcMain.handle('window:isMaximized', () => {
  return mainWindow ? mainWindow.isMaximized() : false;
});

ipcMain.handle('window:setFullScreen', (_event, flag) => {
  if (mainWindow) {
    mainWindow.setFullScreen(flag);
    return mainWindow.isFullScreen();
  }
  return false;
});

ipcMain.handle('window:isFullScreen', () => {
  return mainWindow ? mainWindow.isFullScreen() : false;
});

// IPC Handlers: Updater & Settings
ipcMain.handle('updater:check', (_event, manual) => {
  return updateService.checkForUpdates(Boolean(manual));
});

ipcMain.handle('updater:start-download', () => {
  return updateService.startDownload();
});

ipcMain.handle('updater:install-and-restart', () => {
  return updateService.installAndRestart();
});

ipcMain.handle('updater:get-status', () => {
  return updateService.getUpdateInfo();
});

ipcMain.handle('settings:get-close-to-tray', () => {
  return trayManager.isCloseToTrayEnabled();
});

ipcMain.handle('settings:set-close-to-tray', (_event, enabled) => {
  return trayManager.setCloseToTray(enabled);
});

app.whenReady().then(async () => {
  // Enable built-in Cloudflare 1.1.1.1 DNS-over-HTTPS for Chromium network requests
  try {
    if (typeof app.configureHostResolver === 'function') {
      app.configureHostResolver({
        enableBuiltInDns: true,
        secureDnsMode: 'secure',
        secureDnsServers: ['https://1.1.1.1/dns-query', 'https://cloudflare-dns.com/dns-query']
      });
    }
  } catch (e) {
    console.warn('Configure 1.1.1.1 DoH resolver warning:', e.message);
  }

  if (isDebugEnabled()) {
    debugLog('App', 'Debug mode enabled (status and redacted API responses active)', {
      hasStoredAuthSession: idlixService.hasStoredAuthSession()
    });
  }
  await createWindow();
  // Idlix session refresh is intentionally deferred until the user opens the Idlix backup source tab.
});

app.on('before-quit', () => {
  lk21Service.destroy();
  comixService.destroy();
  doujindesuService.destroy();
  mediaServer.stop();
});

app.on('window-all-closed', () => {
  lk21Service.destroy();
  comixService.destroy();
  doujindesuService.destroy();
  mediaServer.stop();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
