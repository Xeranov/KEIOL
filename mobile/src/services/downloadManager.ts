/**
 * Download Manager Service for KEIOL Mobile
 * Manages real offline downloads of videos (Direct MP4 & HLS .m3u8) and comic chapters
 * via native KeiolBridge / LocalMediaServer with real StatFs storage tracking.
 */

import { Capacitor } from '@capacitor/core';
import { keiolBridge, getLocalServerPortSync } from './keiolBridge';
import { DownloadItem, MediaItem, Episode, ComicItem, ComicChapter } from '../types';

const DOWNLOADS_METADATA_KEY = 'keiol_downloads_metadata_v1';
const BASE_DOWNLOAD_DIR = 'keiol_downloads';

class DownloadManager {
  private downloads: Map<string, DownloadItem> = new Map();
  private abortControllers: Map<string, AbortController> = new Map();
  private progressCallbacks: Map<string, (progress: number) => void> = new Map();
  private bridgeListenerInitialized = false;

  constructor() {
    this.loadPersistedMetadata();
    this.initBridgeProgressListener();
  }

  private initBridgeProgressListener(): void {
    if (this.bridgeListenerInitialized || !Capacitor.isNativePlatform()) return;
    this.bridgeListenerInitialized = true;
    keiolBridge
      .addProgressListener((data) => {
        const item = this.downloads.get(data.id);
        if (!item) return;
        item.progress = data.progress;
        item.downloadedBytes = data.downloadedBytes;
        if (data.totalBytes > 0) {
          item.totalBytes = data.totalBytes;
        }
        this.notifyProgress(item.id, item.progress);
        this.savePersistedMetadata();
        this.dispatchUpdated();
      })
      .catch(() => {});
  }

  private dispatchUpdated(): void {
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('keiol-downloads-updated'));
      }
    } catch (_) {}
  }

  private loadPersistedMetadata(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(DOWNLOADS_METADATA_KEY);
        if (stored) {
          const list: DownloadItem[] = JSON.parse(stored);
          if (Array.isArray(list)) {
            let removedLegacyMock = false;
            list.forEach((item) => {
              // Purge legacy seeded mock items if present
              if (
                item.id === 'dl-video-sl-ep1' ||
                item.id === 'dl-comic-solo-ch1' ||
                (item.remoteUrl && item.remoteUrl.includes('BigBuckBunny.mp4'))
              ) {
                removedLegacyMock = true;
                return;
              }
              if (item.status === 'downloading' || item.status === 'pending') {
                item.status = 'paused';
              }
              this.downloads.set(item.id, item);
            });
            if (removedLegacyMock) {
              this.savePersistedMetadata();
            }
          }
        }
      }
    } catch (_) {}
  }

  private savePersistedMetadata(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const list = Array.from(this.downloads.values());
        window.localStorage.setItem(DOWNLOADS_METADATA_KEY, JSON.stringify(list));
      }
    } catch (_) {}
  }

  public getDownloads(): DownloadItem[] {
    const list = Array.from(this.downloads.values());
    list.sort((a, b) => b.createdAt - a.createdAt);
    return list;
  }

  public getDownload(id: string): DownloadItem | null {
    return this.downloads.get(id) || null;
  }

  public getDownloadById(id: string): DownloadItem | null {
    return this.downloads.get(id) || null;
  }

  public formatBytes(bytes: number): string {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  public async getStorageUsage(): Promise<{
    freeBytes: number;
    usedBytes: number;
    systemBytes: number;
    totalBytes: number;
    usedPercent: number;
    systemPercent: number;
    freePercent: number;
    freeFormatted: string;
    usedFormatted: string;
    systemFormatted: string;
    totalFormatted: string;
    videoFormatted: string;
    comicFormatted: string;
    cacheFormatted: string;
  }> {
    let videoBytes = 0;
    let comicBytes = 0;
    this.downloads.forEach((d) => {
      const b = d.downloadedBytes || d.totalBytes || 0;
      if (d.mediaType === 'video') videoBytes += b;
      else if (d.mediaType === 'comic') comicBytes += b;
    });

    const nativeStats = await keiolBridge.getStorageStats().catch(() => null);
    if (nativeStats && nativeStats.totalBytes > 0) {
      const realVideo = Math.max(videoBytes, nativeStats.videoBytes || 0);
      const realComic = Math.max(comicBytes, nativeStats.comicBytes || 0);
      const usedBytes = realVideo + realComic;
      const totalBytes = nativeStats.totalBytes;
      const freeBytes = nativeStats.freeBytes;
      const systemBytes = Math.max(0, totalBytes - freeBytes - usedBytes);
      const usedPercent = Math.min(100, Math.round((usedBytes / totalBytes) * 100));
      const systemPercent = Math.min(100 - usedPercent, Math.round((systemBytes / totalBytes) * 100));
      const freePercent = Math.max(0, 100 - usedPercent - systemPercent);

      return {
        freeBytes,
        usedBytes,
        systemBytes,
        totalBytes,
        usedPercent,
        systemPercent,
        freePercent,
        freeFormatted: this.formatBytes(freeBytes),
        usedFormatted: this.formatBytes(usedBytes),
        systemFormatted: this.formatBytes(systemBytes),
        totalFormatted: this.formatBytes(totalBytes),
        videoFormatted: this.formatBytes(realVideo),
        comicFormatted: this.formatBytes(realComic),
        cacheFormatted: this.formatBytes(nativeStats.cacheBytes || 0),
      };
    }

    const avail = await this.checkStorageAvailable();
    const totalBytes = Math.max(avail.total, videoBytes + comicBytes + avail.free);
    const freeBytes = avail.free;
    const usedBytes = videoBytes + comicBytes;
    const systemBytes = Math.max(0, totalBytes - freeBytes - usedBytes);
    const usedPercent = totalBytes > 0 ? Math.min(100, Math.round((usedBytes / totalBytes) * 100)) : 0;
    const systemPercent = totalBytes > 0 ? Math.min(100 - usedPercent, Math.round((systemBytes / totalBytes) * 100)) : 0;

    return {
      freeBytes,
      usedBytes,
      systemBytes,
      totalBytes,
      usedPercent,
      systemPercent,
      freePercent: Math.max(0, 100 - usedPercent - systemPercent),
      freeFormatted: this.formatBytes(freeBytes),
      usedFormatted: this.formatBytes(usedBytes),
      systemFormatted: this.formatBytes(systemBytes),
      totalFormatted: this.formatBytes(totalBytes),
      videoFormatted: this.formatBytes(videoBytes),
      comicFormatted: this.formatBytes(comicBytes),
      cacheFormatted: '0 B',
    };
  }

  // -------------------------------------------------------------
  // Video Downloading (MP4 & HLS .m3u8)
  // -------------------------------------------------------------

  public async downloadVideo(
    media: MediaItem,
    episode: Episode,
    streamUrl: string,
    onProgress?: (progress: number) => void,
    headers?: { referer?: string; origin?: string },
  ): Promise<DownloadItem> {
    if (!streamUrl) throw new Error('URL streaming tidak tersedia untuk diunduh');

    const safeSlug = String(media.slug || media.id || 'media').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeEp = String(episode.slug || episode.episodeNumber || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
    const downloadId = `video_${safeSlug}_ep_${safeEp}`;
    const isHls =
      streamUrl.toLowerCase().includes('.m3u8') ||
      streamUrl.includes('/hls/') ||
      streamUrl.includes('majorplay');
    const cleanExt = isHls
      ? 'm3u8'
      : streamUrl.includes('.mkv')
        ? 'mkv'
        : streamUrl.includes('.webm')
          ? 'webm'
          : 'mp4';
    const relativePath = isHls
      ? `${BASE_DOWNLOAD_DIR}/videos/${downloadId}/index.m3u8`
      : `${BASE_DOWNLOAD_DIR}/videos/${downloadId}.${cleanExt}`;

    const downloadItem: DownloadItem = {
      id: downloadId,
      mediaId: media.slug || media.id || media.url || '',
      title: media.title,
      subTitle: episode.title || `Episode ${episode.episodeNumber || 1}`,
      poster: media.poster || media.posterUrl || '',
      localPath: relativePath,
      remoteUrl: streamUrl,
      status: 'pending',
      progress: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      createdAt: Date.now(),
      mediaType: 'video',
      fileType: cleanExt,
    };

    this.downloads.set(downloadId, downloadItem);
    this.savePersistedMetadata();
    this.dispatchUpdated();

    if (onProgress) {
      this.progressCallbacks.set(downloadId, onProgress);
    }

    this.executeVideoDownload(downloadItem, headers);
    return downloadItem;
  }

  private async executeVideoDownload(
    item: DownloadItem,
    headers?: { referer?: string; origin?: string },
  ): Promise<void> {
    item.status = 'downloading';
    this.savePersistedMetadata();
    this.dispatchUpdated();

    const controller = new AbortController();
    this.abortControllers.set(item.id, controller);

    try {
      if (Capacitor.isNativePlatform()) {
        const res = await keiolBridge.downloadVideo({
          id: item.id,
          url: item.remoteUrl,
          relativePath: item.localPath,
          referer: headers?.referer,
          origin: headers?.origin,
        });
        item.localPath = res.localPath || item.localPath;
        item.downloadedBytes = res.downloadedBytes;
        item.totalBytes = res.totalBytes;
        item.fileType = res.fileType || item.fileType;
        item.status = 'completed';
        item.progress = 100;
        this.notifyProgress(item.id, 100);
        this.savePersistedMetadata();
        this.dispatchUpdated();
      } else {
        const res = await fetch(item.remoteUrl, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);

        const contentLength = res.headers.get('content-length');
        const total = contentLength ? parseInt(contentLength, 10) : 0;
        item.totalBytes = total;

        if (res.body) {
          const reader = res.body.getReader();
          let received = 0;
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            received += value.length;
            item.downloadedBytes = received;
            if (total > 0) {
              item.progress = Math.min(100, Math.round((received / total) * 100));
              this.notifyProgress(item.id, item.progress);
            }
          }
          if (total === 0) item.totalBytes = received;
        }

        item.status = 'completed';
        item.progress = 100;
        this.notifyProgress(item.id, 100);
        this.savePersistedMetadata();
        this.dispatchUpdated();
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      if (err?.name === 'AbortError' || msg.includes('CANCELLED')) {
        item.status = 'paused';
      } else {
        item.status = 'failed';
      }
      this.savePersistedMetadata();
      this.dispatchUpdated();
    } finally {
      this.abortControllers.delete(item.id);
    }
  }

  // -------------------------------------------------------------
  // Comic Chapter Downloading
  // -------------------------------------------------------------

  public async downloadComic(
    comic: { id?: string; slug: string; title: string; poster?: string; source?: string },
    chapter: { number?: string; title: string; url: string; slug?: string },
    imageUrls: string[],
    onProgress?: (progress: number) => void,
  ): Promise<DownloadItem> {
    const comicItem: ComicItem = {
      id: comic.id,
      slug: comic.slug,
      title: comic.title,
      poster: comic.poster || '',
      url: '',
      type: 'Comic',
      source: comic.source || 'standard',
    };
    const chapterItem: ComicChapter = {
      number: chapter.number || '1',
      title: chapter.title,
      url: chapter.url,
      slug: chapter.slug || chapter.url,
    };
    return await this.downloadComicChapter(comicItem, chapterItem, imageUrls, onProgress);
  }

  public isDownloaded(mediaIdOrSlug: string, subTitleOrTitle?: string): boolean {
    const list = Array.from(this.downloads.values());
    return list.some((item) => {
      if (item.status !== 'completed') return false;
      const matchMedia = item.mediaId === mediaIdOrSlug || item.id.includes(mediaIdOrSlug);
      if (!matchMedia) return false;
      if (subTitleOrTitle) {
        return (
          item.subTitle.toLowerCase().includes(subTitleOrTitle.toLowerCase()) ||
          subTitleOrTitle.toLowerCase().includes(item.subTitle.toLowerCase())
        );
      }
      return true;
    });
  }

  public async downloadComicChapter(
    comic: ComicItem,
    chapter: ComicChapter,
    imageUrls: string[],
    onProgress?: (progress: number) => void,
  ): Promise<DownloadItem> {
    if (!imageUrls || imageUrls.length === 0) {
      throw new Error('Tidak ada halaman komik untuk diunduh');
    }

    const safeComic = String(comic.slug || comic.id || 'comic').replace(/[^a-zA-Z0-9_-]/g, '_');
    const safeChap = String(chapter.slug || chapter.number || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '_');
    const downloadId = `comic_${safeComic}_${safeChap}`;
    const relativeDir = `${BASE_DOWNLOAD_DIR}/comics/${downloadId}`;

    const downloadItem: DownloadItem = {
      id: downloadId,
      mediaId: comic.slug || comic.url,
      title: comic.title,
      subTitle: chapter.title || `Chapter ${chapter.number}`,
      poster: comic.poster,
      localPath: relativeDir,
      remoteUrl: chapter.url,
      status: 'pending',
      progress: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      createdAt: Date.now(),
      mediaType: 'comic',
      pages: [],
    };

    this.downloads.set(downloadId, downloadItem);
    this.savePersistedMetadata();
    this.dispatchUpdated();

    if (onProgress) {
      this.progressCallbacks.set(downloadId, onProgress);
    }

    const referer =
      comic.source === 'mature' || comic.source === 'komiktap'
        ? 'https://komiktap.info/'
        : comic.source === 'doujindesu'
          ? 'https://doujin.desu.xxx/'
          : comic.source === 'bacakomik' || comic.source === 'standard'
            ? 'https://bacakomik.my/'
            : '';

    this.executeComicDownload(downloadItem, imageUrls, referer);
    return downloadItem;
  }

  private async executeComicDownload(
    item: DownloadItem,
    imageUrls: string[],
    referer: string,
  ): Promise<void> {
    item.status = 'downloading';
    this.savePersistedMetadata();
    this.dispatchUpdated();

    try {
      if (Capacitor.isNativePlatform()) {
        const res = await keiolBridge.downloadComicChapter({
          id: item.id,
          relativeDir: item.localPath,
          pagesJson: JSON.stringify(imageUrls),
          referer,
        });
        item.pages = res.pages || [];
        item.downloadedBytes = res.downloadedBytes;
        item.totalBytes = res.totalBytes;
        item.status = 'completed';
        item.progress = 100;
        this.notifyProgress(item.id, 100);
        this.savePersistedMetadata();
        this.dispatchUpdated();
      } else {
        let totalBytes = 0;
        const downloadedPages: string[] = [];
        for (let i = 0; i < imageUrls.length; i++) {
          const u = imageUrls[i];
          downloadedPages.push(u);
          try {
            const resp = await fetch(u);
            if (resp.ok) {
              const buf = await resp.arrayBuffer();
              totalBytes += buf.byteLength;
            }
          } catch (_) {}
          item.downloadedBytes = totalBytes;
          item.totalBytes = totalBytes;
          item.progress = Math.round(((i + 1) / imageUrls.length) * 100);
          this.notifyProgress(item.id, item.progress);
          this.savePersistedMetadata();
        }
        item.pages = downloadedPages;
        item.status = 'completed';
        item.progress = 100;
        this.notifyProgress(item.id, 100);
        this.savePersistedMetadata();
        this.dispatchUpdated();
      }
    } catch (err: any) {
      const msg = String(err?.message || '');
      item.status = msg.includes('CANCELLED') ? 'paused' : 'failed';
      this.savePersistedMetadata();
      this.dispatchUpdated();
    }
  }

  // -------------------------------------------------------------
  // Download Controls & Local Playback
  // -------------------------------------------------------------

  public async pauseDownload(id: string): Promise<void> {
    const item = this.downloads.get(id);
    if (!item) return;

    const controller = this.abortControllers.get(id);
    if (controller) controller.abort();
    await keiolBridge.cancelDownload(id).catch(() => {});

    item.status = 'paused';
    this.savePersistedMetadata();
    this.dispatchUpdated();
  }

  public async resumeDownload(id: string): Promise<void> {
    const item = this.downloads.get(id);
    if (!item || (item.status !== 'paused' && item.status !== 'failed')) return;

    if (item.mediaType === 'video') {
      this.executeVideoDownload(item);
    }
  }

  public async deleteDownload(id: string): Promise<boolean> {
    const item = this.downloads.get(id);
    if (!item) return false;

    const controller = this.abortControllers.get(id);
    if (controller) controller.abort();
    await keiolBridge.cancelDownload(id).catch(() => {});

    try {
      if (Capacitor.isNativePlatform()) {
        if (item.mediaType === 'video' && item.fileType === 'm3u8') {
          const dirPath = item.localPath.replace(/\/index\.m3u8$/i, '');
          await keiolBridge.deleteLocalPath(dirPath);
        } else {
          await keiolBridge.deleteLocalPath(item.localPath);
        }
      }
    } catch (_) {}

    this.downloads.delete(id);
    this.progressCallbacks.delete(id);
    this.savePersistedMetadata();
    this.dispatchUpdated();
    return true;
  }

  public async clearAllDownloads(): Promise<void> {
    const ids = Array.from(this.downloads.keys());
    for (const id of ids) {
      await this.deleteDownload(id);
    }
    try {
      if (Capacitor.isNativePlatform()) {
        await keiolBridge.deleteLocalPath(BASE_DOWNLOAD_DIR);
      }
      localStorage.removeItem(DOWNLOADS_METADATA_KEY);
    } catch (_) {}
    this.downloads.clear();
    this.dispatchUpdated();
  }

  public async getLocalPlaybackUrl(downloadId: string): Promise<string | null> {
    const item = this.downloads.get(downloadId);
    if (!item || item.status !== 'completed') return null;

    if (Capacitor.isNativePlatform()) {
      const port = getLocalServerPortSync();
      return `http://127.0.0.1:${port}/offline-file?path=${encodeURIComponent(item.localPath)}`;
    }
    return item.remoteUrl;
  }

  public getOfflineComicPages(downloadId: string): string[] {
    const item = this.downloads.get(downloadId);
    if (!item || item.status !== 'completed' || !Array.isArray(item.pages)) return [];
    if (Capacitor.isNativePlatform()) {
      const port = getLocalServerPortSync();
      return item.pages.map(
        (p) => `http://127.0.0.1:${port}/offline-file?path=${encodeURIComponent(p)}`,
      );
    }
    return item.pages;
  }

  public async checkStorageAvailable(): Promise<{ free: number; total: number }> {
    const nativeStats = await keiolBridge.getStorageStats().catch(() => null);
    if (nativeStats && nativeStats.totalBytes > 0) {
      return { free: nativeStats.freeBytes, total: nativeStats.totalBytes };
    }
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).storage?.estimate) {
        const estimate = await (navigator as any).storage.estimate();
        const quota = estimate.quota || 0;
        const usage = estimate.usage || 0;
        return {
          free: Math.max(0, quota - usage),
          total: quota,
        };
      }
    } catch (_) {}

    return { free: 0, total: 0 };
  }

  private notifyProgress(id: string, progress: number): void {
    const cb = this.progressCallbacks.get(id);
    if (typeof cb === 'function') {
      cb(progress);
    }
  }
}

export const downloadManager = new DownloadManager();
export default downloadManager;
