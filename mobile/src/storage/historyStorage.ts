/**
 * KEIOL Mobile - Watch History Storage
 * Unified storage interface compatible with both synchronous player operations
 * and the asynchronous historyStorageService.
 */

import { historyStorage as serviceHistoryStorage } from "../services/historyStorage";

export interface HistoryItem {
  id?: string;
  title?: string;
  type?: string;
  url?: string;
  episodeUrl: string;
  animeSlug: string;
  animeTitle: string;
  episodeTitle: string;
  currentTime: number;
  duration: number;
  completed: boolean;
  lastWatched: number;
  poster?: string;
  source?: string;
  // Comic specific optional fields
  comicSlug?: string;
  comicTitle?: string;
  chapterUrl?: string;
  chapterTitle?: string;
  chapterNum?: string;
  pageIndex?: number;
  totalPages?: number;
}

export type ComicHistoryItem = HistoryItem;

const STORAGE_KEY = "keiol_mobile_watch_history";
const ADULT_COMIC_STORAGE_KEY = "keiol_adult_comic_history_v1";

const ADULT_COMIC_SOURCES = new Set(["mature", "komiktap", "doujindesu", "nhentai"]);

function isMatureEntry(source?: string, url?: string, slug?: string): boolean {
  if (source && ADULT_COMIC_SOURCES.has(source)) return true;
  const u = (url || "").toLowerCase();
  const s = (slug || "").toLowerCase();
  return (
    u.includes("komiktap") ||
    u.includes("doujindesu") ||
    u.includes("doujin.desu") ||
    u.includes("nhentai") ||
    s.includes("komiktap")
  );
}

class HistoryStorage {
  private cache: Record<string, HistoryItem> | null = null;
  private adultComicCache: Record<string, HistoryItem> | null = null;

  private loadAdultComic(): Record<string, HistoryItem> {
    if (this.adultComicCache !== null) {
      return this.adultComicCache;
    }
    try {
      const raw = localStorage.getItem(ADULT_COMIC_STORAGE_KEY);
      if (raw) {
        this.adultComicCache = JSON.parse(raw);
        return this.adultComicCache || {};
      }
    } catch (e) {
      console.warn("Gagal memuat riwayat komik 18+ dari localStorage:", e);
    }
    this.adultComicCache = {};
    return this.adultComicCache;
  }

  private persistAdultComic(): void {
    if (!this.adultComicCache) return;
    try {
      localStorage.setItem(ADULT_COMIC_STORAGE_KEY, JSON.stringify(this.adultComicCache));
    } catch (e) {
      console.warn("Gagal menyimpan riwayat komik 18+ ke localStorage:", e);
    }
  }

  private load(): Record<string, HistoryItem> {
    if (this.cache !== null) {
      return this.cache;
    }

    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        this.cache = JSON.parse(raw);
        return this.cache || {};
      }
    } catch (e) {
      console.warn("Gagal memuat riwayat tontonan dari localStorage:", e);
    }

    this.cache = {};
    return this.cache;
  }

  private persist(): void {
    if (!this.cache) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.cache));
    } catch (e) {
      console.warn("Gagal menyimpan riwayat tontonan ke localStorage:", e);
    }
  }

  /**
   * Simpan progres tontonan terkini untuk sebuah episode
   */
  public saveProgress(data: {
    episodeUrl: string;
    animeSlug: string;
    animeTitle: string;
    episodeTitle: string;
    currentTime: number;
    duration: number;
    poster?: string;
    source?: string;
  }): void {
    if (!data.episodeUrl) return;

    const all = this.load();
    const isCompleted =
      data.duration > 0 && data.currentTime >= data.duration - 15;

    const item: HistoryItem = {
      episodeUrl: data.episodeUrl,
      animeSlug: data.animeSlug || "unknown",
      animeTitle: data.animeTitle || "Video",
      episodeTitle: data.episodeTitle || "Episode",
      currentTime: Math.max(0, Math.floor(data.currentTime)),
      duration: Math.max(0, Math.floor(data.duration)),
      completed: isCompleted,
      lastWatched: Date.now(),
      poster: data.poster,
      source: data.source,
    };

    all[data.episodeUrl] = item;
    this.persist();

    // Sinkronisasi juga ke serviceHistoryStorage
    serviceHistoryStorage
      .saveWatchProgress({
        id: data.episodeUrl,
        mediaId: data.animeSlug || data.episodeUrl,
        mediaType: "anime",
        title: data.animeTitle,
        poster: data.poster || "",
        episodeTitle: data.episodeTitle,
        episodeUrl: data.episodeUrl,
        timestamp: item.currentTime,
        duration: item.duration,
        source: data.source,
      })
      .catch(() => {});
  }

  /**
   * Simpan progres baca komik terkini
   */
  public saveComicProgress(data: {
    comicSlug?: string;
    comicTitle: string;
    chapterUrl: string;
    chapterTitle: string;
    chapterNum?: string;
    pageIndex: number;
    totalPages: number;
    poster?: string;
    source?: string;
  }): void {
    const fallbackSlug = data.chapterUrl
      ? data.chapterUrl
          .replace(/https?:\/\/[^\/]+\//, "")
          .replace(/\/+$/, "")
          .split("/")
          .filter(Boolean)
          .pop() || "comic"
      : "comic";
    const resolvedSlug =
      (data.comicSlug && data.comicSlug.trim()) || fallbackSlug;

    const isMature = isMatureEntry(data.source, data.chapterUrl, resolvedSlug);
    const resolvedSource = isMature ? (data.source || "mature") : data.source || "standard";

    // Isolated 18+ comic history: stored in a dedicated adult-only key and NEVER synced into standard history
    if (isMature) {
      const adultAll = this.loadAdultComic();
      const adultId = `adult:${resolvedSource}:${resolvedSlug}:${data.chapterUrl}`;
      const normalizedPage = Math.max(1, Number(data.pageIndex) || 1);
      adultAll[adultId] = {
        episodeUrl: data.chapterUrl,
        animeSlug: resolvedSlug,
        animeTitle: data.comicTitle,
        episodeTitle: data.chapterTitle,
        currentTime: normalizedPage,
        duration: data.totalPages,
        completed: data.totalPages > 0 && normalizedPage >= data.totalPages,
        lastWatched: Date.now(),
        poster: data.poster,
        source: resolvedSource,
        comicSlug: resolvedSlug,
        comicTitle: data.comicTitle,
        chapterUrl: data.chapterUrl,
        chapterTitle: data.chapterTitle,
        chapterNum:
          data.chapterNum !== undefined ? String(data.chapterNum) : undefined,
        pageIndex: normalizedPage,
        totalPages: data.totalPages,
      };
      this.persistAdultComic();

      try {
        if (typeof window !== "undefined") {
          window.dispatchEvent(
            new CustomEvent("keiol-comic-history-updated", {
              detail: { comicSlug: resolvedSlug, source: resolvedSource, isAdult: true },
            }),
          );
        }
      } catch (_) {}
      return;
    }

    const all = this.load();
    const id = `comic:${resolvedSlug}:${data.chapterUrl}`;

    all[id] = {
      episodeUrl: data.chapterUrl,
      animeSlug: resolvedSlug,
      animeTitle: data.comicTitle,
      episodeTitle: data.chapterTitle,
      currentTime: data.pageIndex + 1,
      duration: data.totalPages,
      completed: data.totalPages > 0 && data.pageIndex + 1 >= data.totalPages,
      lastWatched: Date.now(),
      poster: data.poster,
      source: resolvedSource,
      comicSlug: resolvedSlug,
      comicTitle: data.comicTitle,
      chapterUrl: data.chapterUrl,
      chapterTitle: data.chapterTitle,
      chapterNum:
        data.chapterNum !== undefined ? String(data.chapterNum) : undefined,
      pageIndex: data.pageIndex,
      totalPages: data.totalPages,
    };

    this.persist();

    serviceHistoryStorage
      .saveWatchProgress({
        id,
        mediaId: resolvedSlug,
        mediaType: "comic",
        title: data.comicTitle,
        poster: data.poster || "",
        episodeTitle: data.chapterTitle,
        episodeNumber: data.chapterNum,
        episodeUrl: data.chapterUrl,
        timestamp: data.pageIndex + 1,
        duration: data.totalPages,
        source: resolvedSource,
      })
      .catch(() => {});

    try {
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("keiol-comic-history-updated", {
            detail: { comicSlug: resolvedSlug, source: resolvedSource },
          }),
        );
      }
    } catch (_) {}
  }

  /**
   * Dapatkan progres tontonan berdasarkan episodeUrl atau chapterUrl
   */
  public getProgress(episodeUrl: string): HistoryItem | null {
    if (!episodeUrl) return null;
    const all = this.load();
    if (all[episodeUrl]) return all[episodeUrl];

    for (const key of Object.keys(all)) {
      const item = all[key];
      if (
        item.episodeUrl === episodeUrl ||
        item.chapterUrl === episodeUrl ||
        item.url === episodeUrl ||
        key.includes(episodeUrl)
      ) {
        return item;
      }
    }
    return null;
  }

  /**
   * Dapatkan progres komik berdasarkan slug komik (terbaru yang dibaca)
   */
  public getComicProgress(
    comicSlug: string,
    sourceFilter?: "standard" | "mature",
  ): HistoryItem | null {
    if (!comicSlug) return null;
    const all = this.load();
    let latest: HistoryItem | null = null;
    for (const key of Object.keys(all)) {
      const item = all[key];
      if (item.comicSlug === comicSlug || item.animeSlug === comicSlug) {
        if (sourceFilter) {
          const isMature = isMatureEntry(item.source, item.chapterUrl || item.episodeUrl, item.comicSlug);
          if (sourceFilter === "mature" && !isMature) continue;
          if (sourceFilter === "standard" && isMature) continue;
        }
        if (!latest || item.lastWatched > latest.lastWatched) {
          latest = item;
        }
      }
    }
    return latest;
  }

  /**
   * Dapatkan daftar komik yang baru-baru ini dibaca dengan pemisahan ketat antar sumber komik
   */
  public getRecentComicList(
    limit = 10,
    sourceFilter: "standard" | "mature" = "standard",
  ): HistoryItem[] {
    const all = this.load();
    const comics = Object.values(all).filter((item) => {
      const isComic = !!(
        item.comicSlug ||
        item.chapterUrl ||
        item.episodeUrl?.includes("chapter") ||
        item.episodeTitle?.toLowerCase().includes("chapter")
      );
      if (!isComic) return false;

      const isMature = isMatureEntry(
        item.source,
        item.chapterUrl || item.episodeUrl,
        item.comicSlug,
      );

      if (sourceFilter === "mature") {
        return isMature;
      }
      return !isMature;
    });

    comics.sort((a, b) => b.lastWatched - a.lastWatched);

    // Deduplikasi per komik berdasarkan slug/judul agar tidak muncul ganda
    const seenSlugs = new Set<string>();
    const uniqueComics: HistoryItem[] = [];
    for (const item of comics) {
      const key = item.comicSlug || item.comicTitle || item.chapterUrl;
      if (key && !seenSlugs.has(key)) {
        seenSlugs.add(key);
        uniqueComics.push(item);
        if (uniqueComics.length >= limit) break;
      }
    }
    return uniqueComics;
  }

  public getAdultComicProgress(comicSlug: string): HistoryItem | null {
    if (!comicSlug) return null;
    const all = this.loadAdultComic();
    let latest: HistoryItem | null = null;
    for (const key of Object.keys(all)) {
      const item = all[key];
      if (item.comicSlug === comicSlug || item.animeSlug === comicSlug) {
        if (!latest || item.lastWatched > latest.lastWatched) {
          latest = item;
        }
      }
    }
    return latest;
  }

  public getRecentAdultComicList(limit = 12): HistoryItem[] {
    const all = this.loadAdultComic();
    const list = Object.values(all).filter(
      (item) => !!(item.comicSlug || item.chapterUrl || item.episodeUrl),
    );
    list.sort((a, b) => b.lastWatched - a.lastWatched);

    const seenKeys = new Set<string>();
    const uniqueComics: HistoryItem[] = [];
    for (const item of list) {
      const key = `${item.source || "mature"}:${item.comicSlug || item.comicTitle || item.chapterUrl}`;
      if (key && !seenKeys.has(key)) {
        seenKeys.add(key);
        uniqueComics.push(item);
        if (uniqueComics.length >= limit) break;
      }
    }
    return uniqueComics;
  }

  public clearAdultComicHistory(): void {
    this.adultComicCache = {};
    try {
      localStorage.removeItem(ADULT_COMIC_STORAGE_KEY);
    } catch (e) {
      console.warn("Gagal membersihkan riwayat komik 18+:", e);
    }
  }

  /**
   * Dapatkan episode terakhir yang ditonton untuk anime tertentu
   */
  public getLatestForAnime(animeSlug: string): HistoryItem | null {
    if (!animeSlug) return null;
    const all = this.load();
    let latest: HistoryItem | null = null;

    for (const key of Object.keys(all)) {
      const item = all[key];
      if (item.animeSlug === animeSlug) {
        if (!latest || item.lastWatched > latest.lastWatched) {
          latest = item;
        }
      }
    }

    return latest;
  }

  /**
   * Dapatkan seluruh riwayat tontonan sebagai array
   */
  public getAll(): HistoryItem[] {
    return Object.values(this.load());
  }

  /**
   * Dapatkan seluruh riwayat tontonan
   */
  public getAllHistory(): Record<string, HistoryItem> {
    return { ...this.load() };
  }

  /**
   * Dapatkan daftar video yang baru-baru ini ditonton
   */
  public getRecentWatchList(limit = 10): HistoryItem[] {
    const all = this.load();
    const list = Object.values(all).filter(
      (item) =>
        !item.comicSlug &&
        !item.chapterUrl &&
        !item.episodeUrl?.includes("chapter") &&
        !isMatureEntry(item.source, item.episodeUrl, item.animeSlug),
    );
    list.sort((a, b) => b.lastWatched - a.lastWatched);
    return list.slice(0, limit);
  }

  /**
   * Hapus riwayat untuk episode atau slug tertentu
   */
  public remove(episodeUrlOrKey: string): void {
    const all = this.load();
    let changed = false;
    if (all[episodeUrlOrKey]) {
      delete all[episodeUrlOrKey];
      changed = true;
    } else {
      for (const k of Object.keys(all)) {
        const it = all[k];
        if (
          k === episodeUrlOrKey ||
          it.episodeUrl === episodeUrlOrKey ||
          it.chapterUrl === episodeUrlOrKey ||
          it.animeSlug === episodeUrlOrKey ||
          it.comicSlug === episodeUrlOrKey
        ) {
          delete all[k];
          changed = true;
        }
      }
    }
    if (changed) this.persist();
  }

  public clearVideoHistory(): void {
    const all = this.load();
    for (const k of Object.keys(all)) {
      const it = all[k];
      if (!it.comicSlug && !it.chapterUrl) {
        delete all[k];
      }
    }
    this.persist();
  }

  public clearContinueWatching(): void {
    const all = this.load();
    for (const k of Object.keys(all)) {
      const it = all[k];
      if (!it.comicSlug && !it.chapterUrl) {
        it.currentTime = 0;
        it.completed = true;
      }
    }
    this.persist();
  }

  public clearComicHistory(): void {
    const all = this.load();
    for (const k of Object.keys(all)) {
      const it = all[k];
      if (it.comicSlug || it.chapterUrl) {
        delete all[k];
      }
    }
    this.persist();
  }

  /**
   * Bersihkan semua riwayat tontonan
   */
  public clear(): void {
    this.cache = {};
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch (e) {
      console.warn("Gagal membersihkan riwayat tontonan:", e);
    }
  }

  public clearAll(): void {
    this.clear();
    this.clearAdultComicHistory();
  }
}

export const historyStorage = new HistoryStorage();
