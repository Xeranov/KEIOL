const fs = require('fs');
const path = require('path');
const { app } = require('electron');

const VIDEO_EXTENSIONS = new Set([
  '.mp4', '.mkv', '.avi', '.webm', '.mov', '.ts', '.flv', '.wmv', '.m4v'
]);

const IMAGE_EXTENSIONS = new Set([
  '.jpg', '.jpeg', '.png', '.webp'
]);

class LibraryService {
  constructor(customUserDataPath = null) {
    this.userDataPath = customUserDataPath || (app ? app.getPath('userData') : path.join(__dirname, '../../'));
    this.configFile = path.join(this.userDataPath, 'library_config.json');
    this.historyFile = path.join(this.userDataPath, 'watch_history.json');

    this.libraryPath = this.loadLibraryPath();
    this.downloadPath = this.loadDownloadPath();
    this.history = this.loadHistory();
  }

  loadLibraryPath() {
    try {
      if (fs.existsSync(this.configFile)) {
        const text = fs.readFileSync(this.configFile, 'utf-8').trim();
        if (text) {
          const data = JSON.parse(text);
          if (data.downloadPath && fs.existsSync(data.downloadPath)) {
            return data.downloadPath;
          }
          if (data.libraryPath && fs.existsSync(data.libraryPath)) {
            return data.libraryPath;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading library config:', e.message);
    }

    const defaultFolder = path.join(process.cwd(), 'download');
    if (!fs.existsSync(defaultFolder)) {
      try {
        fs.mkdirSync(defaultFolder, { recursive: true });
      } catch (err) {}
    }
    return defaultFolder;
  }

  setLibraryPath(newPath) {
    if (!newPath || !fs.existsSync(newPath)) {
      throw new Error('Folder library tidak ditemukan');
    }
    this.libraryPath = newPath;
    this.downloadPath = newPath;
    try {
      let config = {};
      if (fs.existsSync(this.configFile)) {
        try { config = JSON.parse(fs.readFileSync(this.configFile, 'utf-8')); } catch (e) {}
      }
      config.libraryPath = newPath;
      config.downloadPath = newPath;
      fs.writeFileSync(this.configFile, JSON.stringify(config, null, 2));
    } catch (e) {
      console.error('Error saving library config:', e);
    }
    return this.libraryPath;
  }

  getLibraryPath() {
    return this.libraryPath;
  }

  loadDownloadPath() {
    try {
      if (fs.existsSync(this.configFile)) {
        const text = fs.readFileSync(this.configFile, 'utf-8').trim();
        if (text) {
          const data = JSON.parse(text);
          if (data.downloadPath && fs.existsSync(data.downloadPath)) {
            return data.downloadPath;
          }
          if (data.libraryPath && fs.existsSync(data.libraryPath)) {
            return data.libraryPath;
          }
        }
      }
    } catch (e) {
      console.warn('Error reading download config:', e.message);
    }

    // Default folder tunggal unduhan: \download
    const defaultFolder = path.join(process.cwd(), 'download');
    if (!fs.existsSync(defaultFolder)) {
      try { fs.mkdirSync(defaultFolder, { recursive: true }); } catch (err) {}
    }
    return defaultFolder;
  }

  setDownloadPath(newPath) {
    if (!newPath || !fs.existsSync(newPath)) {
      throw new Error('Folder download tidak ditemukan');
    }
    this.downloadPath = newPath;
    this.libraryPath = newPath;
    try {
      let config = {};
      if (fs.existsSync(this.configFile)) {
        try { config = JSON.parse(fs.readFileSync(this.configFile, 'utf-8')); } catch (e) {}
      }
      config.downloadPath = newPath;
      config.libraryPath = newPath;
      fs.writeFileSync(this.configFile, JSON.stringify(config, null, 2));
    } catch (e) {
      console.error('Error saving download config:', e);
    }
    return this.downloadPath;
  }

  getDownloadPath() {
    return this.downloadPath || this.loadDownloadPath();
  }

  loadHistory() {
    try {
      if (fs.existsSync(this.historyFile)) {
        const text = fs.readFileSync(this.historyFile, 'utf-8').trim();
        if (text) {
          const parsed = JSON.parse(text);
          if (!parsed.onlineHistory) parsed.onlineHistory = {};
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Error reading watch history:', e.message);
    }
    return {
      seriesList: {},
      episodes: {},
      onlineHistory: {}
    };
  }

  saveProgress(seriesPath, episodePath, episodeName, currentTime, duration) {
    if (!episodePath) return;

    const now = Date.now();
    const completed = duration > 0 ? (currentTime / duration >= 0.92) : false;

    if (!this.history.episodes) this.history.episodes = {};
    this.history.episodes[episodePath] = {
      currentTime,
      duration,
      completed,
      lastWatched: now
    };

    if (seriesPath) {
      if (!this.history.seriesList) this.history.seriesList = {};
      this.history.seriesList[seriesPath] = {
        lastEpisodePath: episodePath,
        episodeName: episodeName || path.basename(episodePath),
        currentTime,
        duration,
        lastWatched: now
      };
    }

    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
    } catch (e) {
      console.error('Error saving watch history:', e);
    }
  }

  saveOnlineProgress(animeSlug, animeTitle, episodeUrl, episodeTitle, currentTime, duration, poster = null, extra = null) {
    if (!animeSlug || !episodeUrl) return;
    const now = Date.now();
    const completed = duration > 0 ? (currentTime / duration >= 0.90) : false;

    if (!this.history.onlineHistory) this.history.onlineHistory = {};
    if (!this.history.onlineHistory[animeSlug]) {
      this.history.onlineHistory[animeSlug] = {
        animeSlug,
        animeTitle: animeTitle || animeSlug,
        poster: poster || null,
        episodes: {}
      };
    }

    const animeEntry = this.history.onlineHistory[animeSlug];
    if (poster && !animeEntry.poster) animeEntry.poster = poster;
    if (animeTitle) animeEntry.animeTitle = animeTitle;
    if (!animeEntry.episodes) animeEntry.episodes = {};

    // Strictly identify source: idlix vs anichin vs anime
    const isIdlix = (episodeUrl && episodeUrl.startsWith('idlix://')) ||
                    (extra && extra.source === 'idlix') ||
                    (animeSlug && animeSlug.startsWith('idlix:'));
    const isAnichin = (extra && (extra.source === 'anichin' || extra.isAnichin)) ||
                      (episodeUrl && episodeUrl.includes('anichin')) ||
                      (animeSlug && animeSlug.includes('anichin'));
    animeEntry.source = isIdlix ? 'idlix' : (isAnichin ? 'anichin' : (extra?.source || animeEntry.source || 'anime'));
    animeEntry.isAnichin = isAnichin;
    animeEntry.animeSlug = animeSlug;

    if (extra?.mediaObj) animeEntry.mediaObj = extra.mediaObj;
    if (extra?.episodeObj) animeEntry.episodeObj = extra.episodeObj;
    if (extra?.seasonNumber) animeEntry.seasonNumber = extra.seasonNumber;

    animeEntry.episodes[episodeUrl] = {
      episodeUrl,
      episodeTitle: episodeTitle || 'Episode',
      currentTime,
      duration,
      completed,
      lastWatched: now
    };

    animeEntry.lastEpisodeUrl = episodeUrl;
    animeEntry.lastEpisodeTitle = episodeTitle;
    animeEntry.currentTime = currentTime;
    animeEntry.duration = duration;
    animeEntry.lastWatched = now;

    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
    } catch (e) {
      console.error('Error saving online watch history:', e);
    }
  }

  deleteOnlineProgress(slug) {
    if (!slug || !this.history?.onlineHistory) return;
    delete this.history.onlineHistory[slug];
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
    } catch (e) {
      console.error('Error deleting online watch history:', e);
    }
  }

  deleteHistoryItem(id, type) {
    if (!this.history) return false;
    if (type === 'online' || type === 'anime' || type === 'idlix' || type === 'lk21' || type === 'movie' || type === 'series') {
      if (this.history.onlineHistory && this.history.onlineHistory[id]) {
        delete this.history.onlineHistory[id];
      }
    } else if (type === 'local') {
      if (this.history.seriesList && this.history.seriesList[id]) {
        delete this.history.seriesList[id];
      }
      if (this.history.episodes && this.history.episodes[id]) {
        delete this.history.episodes[id];
      }
    }
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
      return true;
    } catch (e) {
      console.error('Error deleting watch history item:', e);
      return false;
    }
  }

  clearAllHistory() {
    this.history = {
      seriesList: {},
      episodes: {},
      onlineHistory: {}
    };
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
      return true;
    } catch (e) {
      console.error('Error clearing watch history:', e);
      return false;
    }
  }

  clearContinueWatching() {
    if (this.history) {
      this.history.seriesList = {};
      this.history.episodes = {};
      if (this.history.onlineHistory) {
        for (const key of Object.keys(this.history.onlineHistory)) {
          if (this.history.onlineHistory[key]) {
            delete this.history.onlineHistory[key].lastEpisodeUrl;
            delete this.history.onlineHistory[key].lastEpisodeTitle;
            delete this.history.onlineHistory[key].currentTime;
          }
        }
      }
      try {
        fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
        return true;
      } catch (e) {
        console.error('Error clearing continue watching:', e);
        return false;
      }
    }
    return true;
  }

  getAllWatchHistory() {
    const list = [];
    const seenIds = new Set();

    // 1. Process Online History (Anime, Idlix Movies & Series)
    if (this.history && this.history.onlineHistory) {
      for (const [slug, entry] of Object.entries(this.history.onlineHistory)) {
        if (!entry) continue;
        const isIdlix = entry.source === 'idlix' || (entry.lastEpisodeUrl && entry.lastEpisodeUrl.startsWith('idlix://')) || slug.startsWith('idlix:');
        const isLk21 = entry.source === 'lk21' || (entry.lastEpisodeUrl && entry.lastEpisodeUrl.startsWith('lk21://')) || slug.startsWith('lk21:');
        const isFilm = isIdlix || isLk21;
        const isSeries = isFilm ? (!!entry.episodeObj || (entry.mediaObj && (entry.mediaObj.contentType === 'tv_series' || entry.mediaObj.isSeries))) : true;
        const curTime = entry.currentTime || 0;
        const dur = entry.duration || 0;
        const pct = dur > 0 ? Math.min(100, Math.round((curTime / dur) * 100)) : 0;

        let contentType = 'anime';
        if (isFilm) {
          contentType = isSeries ? 'series' : 'movie';
        }

        const isAnichin = entry.source === 'anichin' || entry.isAnichin ||
                          (entry.lastEpisodeUrl && entry.lastEpisodeUrl.includes('anichin')) ||
                          (slug && slug.includes('anichin'));
        const resolvedSource = isLk21 ? 'lk21' : (isIdlix ? 'idlix' : (isAnichin ? 'anichin' : 'anime'));

        seenIds.add(slug);
        list.push({
          id: slug,
          source: resolvedSource,
          type: contentType,
          title: entry.animeTitle || entry.mediaObj?.title || slug,
          episodeTitle: entry.lastEpisodeTitle || (isSeries ? 'Episode' : 'Film'),
          poster: entry.poster || (entry.mediaObj?.posterPath ? `https://image.tmdb.org/t/p/w500${entry.mediaObj.posterPath}` : null),
          currentTime: curTime,
          duration: dur,
          progressPercent: pct,
          completed: pct >= 90,
          lastWatched: entry.lastWatched || 0,
          episodeUrl: entry.lastEpisodeUrl,
          animeSlug: entry.animeSlug || slug,
          isAnichin: isAnichin,
          rawEntry: entry
        });
      }
    }

    // 2. Process Local History
    if (this.history && this.history.seriesList) {
      for (const [seriesPath, info] of Object.entries(this.history.seriesList)) {
        if (!info || !info.lastEpisodePath || seenIds.has(seriesPath)) continue;
        seenIds.add(seriesPath);
        const curTime = info.currentTime || 0;
        const dur = info.duration || 0;
        const pct = dur > 0 ? Math.min(100, Math.round((curTime / dur) * 100)) : 0;
        list.push({
          id: seriesPath,
          source: 'local',
          type: 'local',
          title: path.basename(seriesPath),
          episodeTitle: info.episodeName || path.basename(info.lastEpisodePath),
          filePath: info.lastEpisodePath,
          seriesPath: seriesPath,
          currentTime: curTime,
          duration: dur,
          progressPercent: pct,
          completed: pct >= 90,
          lastWatched: info.lastWatched || 0
        });
      }
    }

    // Sort descending: newest watched first
    list.sort((a, b) => (b.lastWatched || 0) - (a.lastWatched || 0));
    return list;
  }

  getOnlineHistory() {
    return (this.history && this.history.onlineHistory) || {};
  }

  getContinueWatching() {
    if (!this.history.seriesList && !this.history.episodes) return null;

    let latest = null;
    let latestTime = 0;
    let latestSeriesPath = null;

    if (this.history.seriesList) {
      for (const [seriesPath, info] of Object.entries(this.history.seriesList)) {
        if (info && info.lastWatched > latestTime) {
          if (fs.existsSync(info.lastEpisodePath)) {
            latestTime = info.lastWatched;
            latest = info;
            latestSeriesPath = seriesPath;
          }
        }
      }
    }

    if (this.history.episodes) {
      for (const [epPath, epInfo] of Object.entries(this.history.episodes)) {
        if (epInfo && epInfo.lastWatched > latestTime) {
          if (fs.existsSync(epPath)) {
            latestTime = epInfo.lastWatched;
            latest = {
              lastEpisodePath: epPath,
              episodeName: path.basename(epPath),
              currentTime: epInfo.currentTime || 0,
              duration: epInfo.duration || 0,
              lastWatched: epInfo.lastWatched
            };
            latestSeriesPath = path.dirname(epPath);
          }
        }
      }
    }

    if (!latest) return null;

    return {
      seriesPath: latestSeriesPath,
      title: path.basename(latestSeriesPath),
      episodePath: latest.lastEpisodePath,
      episodeName: latest.episodeName,
      currentTime: latest.currentTime || 0,
      duration: latest.duration || 0,
      lastWatched: latest.lastWatched
    };
  }

  scanLibrary() {
    return this.scanDirectory(this.libraryPath);
  }

  scanDownloads() {
    return this.scanDirectory(this.getDownloadPath());
  }

  scanDirectory(rootDir) {
    if (!rootDir || !fs.existsSync(rootDir)) {
      return { libraryPath: rootDir, seriesList: [], movies: [], animeList: [], continueWatching: null };
    }

    const entries = fs.readdirSync(rootDir, { withFileTypes: true });

    const seriesList = [];
    const movies = [];

    // 1. Detect standalone video files directly in root as Movies (Film)
    for (const entry of entries) {
      if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        if (VIDEO_EXTENSIONS.has(ext)) {
          const filePath = path.join(rootDir, entry.name);
          const stat = fs.statSync(filePath);
          const epHist = (this.history.episodes && this.history.episodes[filePath]) || null;

          movies.push({
            name: entry.name,
            title: path.parse(entry.name).name,
            path: filePath,
            size: stat.size,
            currentTime: epHist ? epHist.currentTime : 0,
            duration: epHist ? epHist.duration : 0,
            completed: epHist ? epHist.completed : false
          });
        }
      }
    }

    // 2. Detect subdirectories as Series / Anime
    const subfolders = entries.filter(e => e.isDirectory());

    for (const folder of subfolders) {
      const folderPath = path.join(rootDir, folder.name);
      const episodes = [];
      let posterPath = null;

      // Recursive scan of files within subfolder
      this.collectVideosAndPoster(folderPath, episodes, (img) => {
        if (!posterPath) posterPath = img;
      });

      // Natural alphanumeric sort for episodes
      episodes.sort((a, b) => {
        return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
      });

      if (episodes.length > 0) {
        const seriesHist = (this.history.seriesList && this.history.seriesList[folderPath]) || null;
        let metadata = null;
        const infoPath = path.join(folderPath, 'info.json');
        if (fs.existsSync(infoPath)) {
          try {
            metadata = JSON.parse(fs.readFileSync(infoPath, 'utf8'));
          } catch (e) {}
        }

        seriesList.push({
          title: (metadata && metadata.title) || folder.name,
          rawFolder: folder.name,
          path: folderPath,
          posterPath: posterPath ? posterPath.replace(/\\/g, '/') : (episodes[0] ? episodes[0].path.replace(/\\/g, '/') : null),
          synopsis: metadata ? metadata.synopsis : '',
          genres: metadata ? metadata.genres : '',
          episodesCount: episodes.length,
          episodes,
          lastWatched: seriesHist || null
        });
      }
    }

    // Natural sort series by title
    seriesList.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));
    movies.sort((a, b) => a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' }));

    return {
      libraryPath: rootDir,
      seriesList,
      movies,
      animeList: seriesList, // Backwards compatibility alias
      continueWatching: this.getContinueWatching()
    };
  }

  collectVideosAndPoster(dir, episodes, onPosterFound) {
    try {
      const items = fs.readdirSync(dir, { withFileTypes: true });

      for (const item of items) {
        const fullPath = path.join(dir, item.name);
        if (item.isDirectory()) {
          this.collectVideosAndPoster(fullPath, episodes, onPosterFound);
        } else if (item.isFile()) {
          const ext = path.extname(item.name).toLowerCase();
          if (VIDEO_EXTENSIONS.has(ext)) {
            const stat = fs.statSync(fullPath);
            const epHist = (this.history.episodes && this.history.episodes[fullPath]) || null;
            episodes.push({
              name: item.name,
              title: path.parse(item.name).name,
              path: fullPath,
              size: stat.size,
              currentTime: epHist ? epHist.currentTime : 0,
              duration: epHist ? epHist.duration : 0,
              completed: epHist ? epHist.completed : false
            });
          } else if (IMAGE_EXTENSIONS.has(ext)) {
            onPosterFound(fullPath);
          }
        }
      }
    } catch (err) {
      console.warn(`Error reading dir ${dir}:`, err.message);
    }
  }

  /**
   * Menghapus folder serial anime tertentu beserta isinya dari disk
   */
  deleteSeries(seriesPath) {
    if (!seriesPath || !fs.existsSync(seriesPath)) {
      throw new Error('Folder anime tidak ditemukan.');
    }
    // Keamanan: pastikan folder berada dalam libraryPath atau downloadPath
    const resolved = path.resolve(seriesPath);
    const dlPath = path.resolve(this.getDownloadPath());
    const libPath = path.resolve(this.getLibraryPath());

    if (!resolved.startsWith(dlPath) && !resolved.startsWith(libPath)) {
      throw new Error('Akses ditolak: Folder berada di luar direktori aplikasi.');
    }

    fs.rmSync(resolved, { recursive: true, force: true });

    // Hapus juga dari riwayat tontonan jika ada
    if (this.history.seriesList && this.history.seriesList[seriesPath]) {
      delete this.history.seriesList[seriesPath];
    }
    try {
      fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
    } catch (e) {}

    return true;
  }

  /**
   * Menghapus seluruh file dan subfolder yang ada di dalam folder unduhan
   */
  deleteAllDownloads() {
    const dlDir = this.getDownloadPath();
    if (!dlDir || !fs.existsSync(dlDir)) return true;

    const items = fs.readdirSync(dlDir);
    for (const item of items) {
      const fullPath = path.join(dlDir, item);
      try {
        fs.rmSync(fullPath, { recursive: true, force: true });
      } catch (err) {
        console.warn(`Gagal menghapus ${fullPath}:`, err.message);
      }
    }

    return true;
  }

  /**
   * Menghapus cache tontonan dan konfigurasi lokal
   */
  clearCacheAndSettings() {
    this.history = { seriesList: {}, episodes: {}, onlineHistory: {} };
    try {
      if (fs.existsSync(this.historyFile)) {
        fs.writeFileSync(this.historyFile, JSON.stringify(this.history, null, 2));
      }
    } catch (e) {}
    return true;
  }

  /**
   * Factory Reset: Hapus semua file unduhan, riwayat tontonan, dan konfigurasi aplikasi
   */
  factoryReset() {
    this.deleteAllDownloads();
    this.clearCacheAndSettings();
    try {
      if (fs.existsSync(this.configFile)) {
        fs.unlinkSync(this.configFile);
      }
    } catch (e) {}
    return true;
  }
}

const instance = new LibraryService();
instance.LibraryService = LibraryService;
module.exports = instance;

