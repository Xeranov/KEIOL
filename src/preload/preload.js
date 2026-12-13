const { contextBridge, ipcRenderer, webFrame } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  // Dialogs
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),
  openSubtitleDialog: () => ipcRenderer.invoke('dialog:openSubtitle'),

  // Media Probe & Streaming
  probeFile: (filePath) => ipcRenderer.invoke('media:probe', filePath),
  getServerPort: () => ipcRenderer.invoke('server:getPort'),

  // Anime Library & Watch History
  scanLibrary: () => ipcRenderer.invoke('library:scan'),
  getLibraryPath: () => ipcRenderer.invoke('library:getPath'),
  setLibraryPath: (newPath) => ipcRenderer.invoke('library:setPath', newPath),
  chooseLibraryFolder: () => ipcRenderer.invoke('library:chooseFolder'),
  openFolderInExplorer: (customPath) => ipcRenderer.invoke('library:openFolderInExplorer', customPath),
  saveWatchProgress: (animePath, episodePath, episodeName, currentTime, duration) =>
    ipcRenderer.invoke('library:saveProgress', animePath, episodePath, episodeName, currentTime, duration),
  getContinueWatching: () => ipcRenderer.invoke('library:getContinueWatching'),

  // Download Folder Settings & Downloads Scanner
  getDownloadPath: () => ipcRenderer.invoke('library:getDownloadPath'),
  setDownloadPath: (newPath) => ipcRenderer.invoke('library:setDownloadPath', newPath),
  chooseDownloadFolder: () => ipcRenderer.invoke('library:chooseDownloadFolder'),
  openDownloadFolder: () => ipcRenderer.invoke('library:openDownloadFolder'),
  scanDownloads: () => ipcRenderer.invoke('library:scanDownloads'),
  deleteSeries: (seriesPath) => ipcRenderer.invoke('library:deleteSeries', seriesPath),
  deleteAllDownloads: () => ipcRenderer.invoke('library:deleteAllDownloads'),
  clearCacheSettings: () => ipcRenderer.invoke('app:clearCacheSettings'),
  factoryReset: () => ipcRenderer.invoke('app:factoryReset'),

  // Online & Unified Watch History
  saveOnlineProgress: (...args) => ipcRenderer.invoke('library:saveOnlineProgress', ...args),
  getOnlineHistory: () => ipcRenderer.invoke('library:getOnlineHistory'),
  getAllWatchHistory: () => ipcRenderer.invoke('library:getAllWatchHistory'),
  deleteOnlineProgress: (slug) => ipcRenderer.invoke('library:deleteOnlineProgress', slug),
  deleteHistoryItem: (id, type) => ipcRenderer.invoke('library:deleteHistoryItem', id, type),
  clearAllHistory: () => ipcRenderer.invoke('library:clearAllHistory'),
  clearContinueWatching: () => ipcRenderer.invoke('library:clearContinueWatching'),

  // Otakudesu Integration APIs
  otakudesuGetOngoing: (page) => ipcRenderer.invoke('otakudesu:getOngoing', page),
  otakudesuGetSchedule: () => ipcRenderer.invoke('otakudesu:getSchedule'),
  otakudesuGetGenres: () => ipcRenderer.invoke('otakudesu:getGenres'),
  otakudesuGetAnimeByGenre: (slug, page) => ipcRenderer.invoke('otakudesu:getAnimeByGenre', slug, page),
  otakudesuGetAnimeList: () => ipcRenderer.invoke('otakudesu:getAnimeList'),
  otakudesuSearch: (query) => ipcRenderer.invoke('otakudesu:search', query),
  otakudesuGetDetail: (urlOrSlug) => ipcRenderer.invoke('otakudesu:getDetail', urlOrSlug),
  otakudesuGetEpisodeStream: (urlOrSlug) => ipcRenderer.invoke('otakudesu:getEpisodeStream', urlOrSlug),
  otakudesuResolveStreamUrl: (embedUrl) => ipcRenderer.invoke('otakudesu:resolveStreamUrl', embedUrl),
  otakudesuResolveMirrorServer: (payload) => ipcRenderer.invoke('otakudesu:resolveMirrorServer', payload),
  otakudesuGetBatchDetails: (urlOrSlug) => ipcRenderer.invoke('otakudesu:getBatchDetails', urlOrSlug),
  getAnimeSkipTimes: (animeTitle, episodeNum, episodeLength) => ipcRenderer.invoke('aniskip:getSkipTimes', animeTitle, episodeNum, episodeLength),
  validateAnimeSkipTimes: (intervals, videoDuration) => ipcRenderer.invoke('aniskip:validateSkipIntervals', intervals, videoDuration),
  aniskipExtractEpisodeNumber: (rawString, animeTitle) => ipcRenderer.invoke('aniskip:extractEpisodeNumber', rawString, animeTitle),

  // Kusonime Integration APIs (Batch Download Source)
  kusonimeSearch: (query) => ipcRenderer.invoke('kusonime:search', query),
  kusonimeGetDetail: (urlOrSlug) => ipcRenderer.invoke('kusonime:getDetail', urlOrSlug),
  kusonimeGetAnimeList: () => ipcRenderer.invoke('kusonime:getAnimeList'),

  // Ani-Chin Integration APIs (Donghua Streaming & Downloads)
  anichinGetOngoing: (page) => ipcRenderer.invoke('anichin:getOngoing', page),
  anichinGetSchedule: () => ipcRenderer.invoke('anichin:getSchedule'),
  anichinGetAnimeList: () => ipcRenderer.invoke('anichin:getAnimeList'),
  anichinGetDetail: (urlOrSlug) => ipcRenderer.invoke('anichin:getDetail', urlOrSlug),
  anichinGetAnimeDetail: (urlOrSlug) => ipcRenderer.invoke('anichin:getDetail', urlOrSlug),
  anichinGetEpisodeStream: (urlOrSlug) => ipcRenderer.invoke('anichin:getEpisodeStream', urlOrSlug),
  anichinResolveServer: (embedUrl, serverName) => ipcRenderer.invoke('anichin:resolveServer', embedUrl, serverName),
  anichinSearch: (query) => ipcRenderer.invoke('anichin:search', query),

  // Idlix Integration APIs (Movies & TV Series Streaming)
  idlixGetMovies: (options) => ipcRenderer.invoke('idlix:getMovies', options),
  idlixGetSeries: (options) => ipcRenderer.invoke('idlix:getSeries', options),
  idlixGetMovieDetail: (slug) => ipcRenderer.invoke('idlix:getMovieDetail', slug),
  idlixGetSeriesDetail: (slug) => ipcRenderer.invoke('idlix:getSeriesDetail', slug),
  idlixGetSeasonEpisodes: (slug, seasonNumber) => ipcRenderer.invoke('idlix:getSeasonEpisodes', slug, seasonNumber),
  idlixSearch: (query, type) => ipcRenderer.invoke('idlix:search', query, type),
  idlixGetFilterOptions: (type) => ipcRenderer.invoke('idlix:getFilterOptions', type),
  idlixGetTrending: () => ipcRenderer.invoke('idlix:getTrending'),
  idlixInitiateStreamSession: (contentType, contentId) => ipcRenderer.invoke('idlix:initiateStreamSession', contentType, contentId),
  idlixClaimAndRedeemStream: (gateToken, unlockAt) => ipcRenderer.invoke('idlix:claimAndRedeemStream', gateToken, unlockAt),
  idlixGetStreamDirect: (contentType, contentId) => ipcRenderer.invoke('idlix:getStreamDirect', contentType, contentId),
  idlixRenewStreamSession: (contentType, contentId) => ipcRenderer.invoke('idlix:renewStreamSession', contentType, contentId),
  idlixCloseStreamSession: (contentType, contentId) => ipcRenderer.invoke('idlix:closeStreamSession', contentType, contentId),
  idlixLogin: (identifier, password) => ipcRenderer.invoke('idlix:login', identifier, password),
  idlixLogout: () => ipcRenderer.invoke('idlix:logout'),
  idlixGetCurrentUser: () => ipcRenderer.invoke('idlix:getCurrentUser'),

  // LK21 & Nontondrama Integration APIs (Primary Film & Series Source)
  lk21GetHome: () => ipcRenderer.invoke('lk21:getHome'),
  lk21GetMovies: (options) => ipcRenderer.invoke('lk21:getMovies', options),
  lk21GetSeries: (options) => ipcRenderer.invoke('lk21:getSeries', options),
  lk21GetTrending: (options) => ipcRenderer.invoke('lk21:getTrending', options),
  lk21GetDetail: (slug, contentType) => ipcRenderer.invoke('lk21:getDetail', slug, contentType),
  lk21Search: (query) => ipcRenderer.invoke('lk21:search', query),
  lk21GetFilterOptions: () => ipcRenderer.invoke('lk21:getFilterOptions'),
  lk21ResolveStream: (slug, options) => ipcRenderer.invoke('lk21:resolveStream', slug, options),
  lk21OpenVerification: (targetUrl, pageReferer) => ipcRenderer.invoke('lk21:openVerification', targetUrl, pageReferer),

  // Comic APIs (BacaKomik & Komiktap 18+)
  bacakomikGetHome: () => ipcRenderer.invoke('bacakomik:getHome'),
  bacakomikGetList: (options) => ipcRenderer.invoke('bacakomik:getList', options),
  bacakomikSearch: (query, page) => ipcRenderer.invoke('bacakomik:search', query, page),
  bacakomikGetDetail: (slugOrUrl) => ipcRenderer.invoke('bacakomik:getDetail', slugOrUrl),
  bacakomikGetChapter: (slugOrUrl) => ipcRenderer.invoke('bacakomik:getChapter', slugOrUrl),

  komiktapGetHome: () => ipcRenderer.invoke('komiktap:getHome'),
  komiktapSearch: (query, page) => ipcRenderer.invoke('komiktap:search', query, page),
  komiktapGetDetail: (slugOrUrl) => ipcRenderer.invoke('komiktap:getDetail', slugOrUrl),
  komiktapGetChapter: (slugOrUrl) => ipcRenderer.invoke('komiktap:getChapter', slugOrUrl),

  comixGetHome: () => ipcRenderer.invoke('comix:getHome'),
  comixGetList: (options) => ipcRenderer.invoke('comix:getList', options),
  comixSearch: (query, page) => ipcRenderer.invoke('comix:search', query, page),
  comixGetDetail: (slugOrUrl) => ipcRenderer.invoke('comix:getDetail', slugOrUrl),
  comixGetChapter: (slugOrUrl) => ipcRenderer.invoke('comix:getChapter', slugOrUrl),
  comixOpenChallenge: (targetUrl) => ipcRenderer.invoke('comix:openChallenge', targetUrl),

  doujindesuGetHome: (page) => ipcRenderer.invoke('doujindesu:getHome', page),
  doujindesuSearch: (query, page) => ipcRenderer.invoke('doujindesu:search', query, page),
  doujindesuGetDetail: (slugOrUrl) => ipcRenderer.invoke('doujindesu:getDetail', slugOrUrl),
  doujindesuGetChapter: (chapterUrlOrId) => ipcRenderer.invoke('doujindesu:getChapter', chapterUrlOrId),
  doujindesuOpenChallenge: (targetUrl) => ipcRenderer.invoke('doujindesu:openChallenge', targetUrl),

  nhentaiGetHome: (page) => ipcRenderer.invoke('nhentai:getHome', page),
  nhentaiSearch: (query, page) => ipcRenderer.invoke('nhentai:search', query, page),
  nhentaiGetDetail: (slugOrUrl) => ipcRenderer.invoke('nhentai:getDetail', slugOrUrl),
  nhentaiGetChapter: (chapterUrlOrId) => ipcRenderer.invoke('nhentai:getChapter', chapterUrlOrId),
  nhentaiOpenChallenge: (targetUrl) => ipcRenderer.invoke('nhentai:openChallenge', targetUrl),

  // Application Version
  getAppVersion: () => ipcRenderer.invoke('app:getVersion'),

  // Background Download Manager
  startDownload: (options) => ipcRenderer.invoke('download:start', options),
  cancelDownload: (downloadId) => ipcRenderer.invoke('download:cancel', downloadId),
  getActiveDownloads: () => ipcRenderer.invoke('download:getActive'),
  onDownloadProgress: (callback) => {
    ipcRenderer.on('download:progress', (_event, data) => callback(data));
  },

  // Window Controls
  minimizeWindow: () => ipcRenderer.invoke('window:minimize'),
  maximizeWindow: () => ipcRenderer.invoke('window:maximize'),
  closeWindow: () => ipcRenderer.invoke('window:close'),
  isMaximized: () => ipcRenderer.invoke('window:isMaximized'),
  setFullScreen: (flag) => ipcRenderer.invoke('window:setFullScreen', flag),
  isFullScreen: () => ipcRenderer.invoke('window:isFullScreen'),

  // Event Listeners
  onFileDropFromMain: (callback) => {
    ipcRenderer.on('app:open-file', (_event, filePath) => callback(filePath));
  },
  onFullScreenChanged: (callback) => {
    ipcRenderer.on('window:fullscreen-changed', (_event, data) => callback(data));
  },
  onWindowStateChanged: (callback) => {
    ipcRenderer.on('window:state-changed', (_event, data) => callback(data));
  },

  // KEIOL License & Single-Device Activation
  getLicenseStatus: () => ipcRenderer.invoke('license:getStatus'),
  activateLicense: (username, licenseKey) => ipcRenderer.invoke('license:activate', { username, licenseKey }),
  verifyLicense: () => ipcRenderer.invoke('license:verify'),
  logoutLicense: () => ipcRenderer.invoke('license:logout'),
  onLicenseStatusChanged: (callback) => {
    ipcRenderer.on('license:status-changed', (_event, data) => callback(data));
  },

  // KEIOL Auto-Update & Force-Update System
  checkForUpdates: (manual) => ipcRenderer.invoke('updater:check', manual),
  startUpdateDownload: () => ipcRenderer.invoke('updater:start-download'),
  installUpdateAndRestart: () => ipcRenderer.invoke('updater:install-and-restart'),
  getUpdateStatus: () => ipcRenderer.invoke('updater:get-status'),
  onUpdateAvailable: (callback) => {
    ipcRenderer.on('update:available', (_event, data) => callback(data));
  },
  onForceUpdate: (callback) => {
    ipcRenderer.on('update:force-required', (_event, data) => callback(data));
  },
  onUpdateCheckResult: (callback) => {
    ipcRenderer.on('update:check-result', (_event, data) => callback(data));
  },
  onUpdateProgress: (callback) => {
    ipcRenderer.on('update:download-progress', (_event, data) => callback(data));
  },
  onUpdateComplete: (callback) => {
    ipcRenderer.on('update:download-complete', (_event, data) => callback(data));
  },

  // Settings & System Tray
  getCloseToTray: () => ipcRenderer.invoke('settings:get-close-to-tray'),
  setCloseToTray: (val) => ipcRenderer.invoke('settings:set-close-to-tray', val),
  onOpenSettingsFromMain: (callback) => {
    ipcRenderer.on('app:open-settings', () => callback());
  },
  onTogglePlayFromMain: (callback) => {
    ipcRenderer.on('player:toggle-play', () => callback());
  },
  onStopPlayback: (callback) => {
    ipcRenderer.on('app:stop-playback', () => callback());
  },

  // Screen & UI Zoom Controls
  getZoomFactor: () => webFrame.getZoomFactor(),
  setZoomFactor: (factor) => webFrame.setZoomFactor(factor),
  zoomIn: () => {
    const current = webFrame.getZoomFactor();
    const next = Math.min(Math.round((current + 0.1) * 10) / 10, 3.0);
    webFrame.setZoomFactor(next);
    return next;
  },
  zoomOut: () => {
    const current = webFrame.getZoomFactor();
    const next = Math.max(Math.round((current - 0.1) * 10) / 10, 0.5);
    webFrame.setZoomFactor(next);
    return next;
  },
  resetZoom: () => {
    webFrame.setZoomFactor(1.0);
    return 1.0;
  },

  // External Browser Opener
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),

  // Batch Archive Extractor
  isArchive: (filePath) => ipcRenderer.invoke('archive:isArchive', filePath),
  extractArchive: (archivePath, targetDir, options) => ipcRenderer.invoke('archive:extract', archivePath, targetDir, options)
});
