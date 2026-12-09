/**
 * Watch History, Bookmarks & Preferences Storage Service
 * Manages "Continue Watching", playback timestamps, bookmarks/favorites,
 * comic reading progress, and player preferences with robust persistence.
 */

import { WatchHistoryItem, MediaItem, ComicItem, ComicChapter } from '../types';

const STORAGE_KEYS = {
  WATCH_HISTORY: 'keiol_watch_history_v1',
  BOOKMARKS: 'keiol_bookmarks_v1',
  SETTINGS: 'keiol_settings_v1'
};

class HistoryStorageService {
  private historyCache: WatchHistoryItem[] | null = null;
  private bookmarksCache: MediaItem[] | null = null;
  private settingsCache: Record<string, any> | null = null;

  // -------------------------------------------------------------
  // Internal Storage Helpers
  // -------------------------------------------------------------

  private readStorage<T>(key: string, defaultValue: T): T {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const raw = window.localStorage.getItem(key);
        if (raw) return JSON.parse(raw);
      }
    } catch (_) {}
    return defaultValue;
  }

  private writeStorage<T>(key: string, value: T): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (_) {}
  }

  // -------------------------------------------------------------
  // 1. Watch History & Continue Watching
  // -------------------------------------------------------------

  public async getHistory(): Promise<WatchHistoryItem[]> {
    if (this.historyCache) return this.historyCache;
    const history = this.readStorage<WatchHistoryItem[]>(STORAGE_KEYS.WATCH_HISTORY, []);
    // Sort descending by lastWatchedAt
    history.sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);
    this.historyCache = history;
    return history;
  }

  public async getContinueWatching(limit = 10): Promise<WatchHistoryItem[]> {
    const list = await this.getHistory();
    // Return unfinished or recently active items
    return list.filter(item => !item.completed || item.progressPercent < 90).slice(0, limit);
  }

  public async getItemHistory(mediaIdOrSlug: string): Promise<WatchHistoryItem | null> {
    const list = await this.getHistory();
    const found = list.find(h => h.mediaId === mediaIdOrSlug || h.id.includes(mediaIdOrSlug));
    return found || null;
  }

  public async saveWatchProgress(data: {
    id: string;
    mediaId: string;
    mediaType: WatchHistoryItem['mediaType'];
    title: string;
    poster: string;
    episodeTitle?: string;
    episodeNumber?: string | number;
    episodeUrl?: string;
    timestamp: number;
    duration: number;
    source?: string;
  }): Promise<void> {
    const list = await this.getHistory();
    const progressPercent = data.duration > 0
      ? Math.min(100, Math.round((data.timestamp / data.duration) * 100))
      : 0;

    const completed = progressPercent >= 92;

    const existingIdx = list.findIndex(h => h.id === data.id || (h.mediaId === data.mediaId && h.episodeNumber === data.episodeNumber));

    const item: WatchHistoryItem = {
      ...data,
      progressPercent,
      completed,
      lastWatchedAt: Date.now()
    };

    if (existingIdx >= 0) {
      list[existingIdx] = item;
    } else {
      list.unshift(item);
    }

    // Keep max 200 items in history
    const trimmed = list.slice(0, 200);
    trimmed.sort((a, b) => b.lastWatchedAt - a.lastWatchedAt);
    this.historyCache = trimmed;
    this.writeStorage(STORAGE_KEYS.WATCH_HISTORY, trimmed);
  }

  public async saveComicProgress(
    comic: ComicItem,
    chapter: ComicChapter,
    pageIndex: number,
    totalPages: number
  ): Promise<void> {
    const id = `comic:${comic.slug}:${chapter.slug}`;
    const mediaId = comic.slug || comic.url;
    const progressPercent = totalPages > 0 ? Math.round(((pageIndex + 1) / totalPages) * 100) : 0;

    await this.saveWatchProgress({
      id,
      mediaId,
      mediaType: 'comic',
      title: comic.title,
      poster: comic.poster,
      episodeTitle: chapter.title,
      episodeNumber: chapter.number,
      episodeUrl: chapter.url,
      timestamp: pageIndex + 1,
      duration: totalPages,
      source: comic.source
    });
  }

  public async removeHistory(id: string): Promise<void> {
    const list = await this.getHistory();
    const updated = list.filter(h => h.id !== id && h.mediaId !== id);
    this.historyCache = updated;
    this.writeStorage(STORAGE_KEYS.WATCH_HISTORY, updated);
  }

  public async clearHistory(): Promise<void> {
    this.historyCache = [];
    this.writeStorage(STORAGE_KEYS.WATCH_HISTORY, []);
  }

  // -------------------------------------------------------------
  // 2. Bookmarks & Favorites
  // -------------------------------------------------------------

  public async getBookmarks(): Promise<MediaItem[]> {
    if (this.bookmarksCache) return this.bookmarksCache;
    const bookmarks = this.readStorage<MediaItem[]>(STORAGE_KEYS.BOOKMARKS, []);
    this.bookmarksCache = bookmarks;
    return bookmarks;
  }

  public async isBookmarked(idOrSlug: string): Promise<boolean> {
    const bookmarks = await this.getBookmarks();
    return bookmarks.some(b => b.slug === idOrSlug || b.id === idOrSlug || b.url === idOrSlug);
  }

  public async toggleBookmark(item: MediaItem): Promise<boolean> {
    const bookmarks = await this.getBookmarks();
    const id = item.slug || item.id || item.url;
    const index = bookmarks.findIndex(b => (b.slug || b.id || b.url) === id);

    let isAdded = false;
    if (index >= 0) {
      bookmarks.splice(index, 1);
      isAdded = false;
    } else {
      bookmarks.unshift(item);
      isAdded = true;
    }

    this.bookmarksCache = bookmarks;
    this.writeStorage(STORAGE_KEYS.BOOKMARKS, bookmarks);
    return isAdded;
  }

  public async removeBookmark(idOrSlug: string): Promise<void> {
    const bookmarks = await this.getBookmarks();
    const updated = bookmarks.filter(b => (b.slug || b.id || b.url) !== idOrSlug);
    this.bookmarksCache = updated;
    this.writeStorage(STORAGE_KEYS.BOOKMARKS, updated);
  }

  // -------------------------------------------------------------
  // 3. User Preferences & Settings
  // -------------------------------------------------------------

  public async getSetting<T>(key: string, defaultValue: T): Promise<T> {
    if (!this.settingsCache) {
      this.settingsCache = this.readStorage<Record<string, any>>(STORAGE_KEYS.SETTINGS, {});
    }
    return this.settingsCache[key] !== undefined ? this.settingsCache[key] : defaultValue;
  }

  public async setSetting<T>(key: string, value: T): Promise<void> {
    if (!this.settingsCache) {
      this.settingsCache = this.readStorage<Record<string, any>>(STORAGE_KEYS.SETTINGS, {});
    }
    this.settingsCache[key] = value;
    this.writeStorage(STORAGE_KEYS.SETTINGS, this.settingsCache);
  }
}

export const historyStorage = new HistoryStorageService();
export default historyStorage;
