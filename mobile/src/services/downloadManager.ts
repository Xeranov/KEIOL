/**
 * Download Manager Service for KEIOL Mobile
 * Manages background and offline downloads of videos and comic chapters
 * using @capacitor/filesystem with storage tracking and progress observation.
 */

import { Filesystem, Directory } from '@capacitor/filesystem';
import { Capacitor } from '@capacitor/core';
import { DownloadItem, DownloadStatus, MediaItem, Episode, ComicItem, ComicChapter } from '../types';

const DOWNLOADS_METADATA_KEY = 'keiol_downloads_metadata_v1';
const BASE_DOWNLOAD_DIR = 'keiol_downloads';

class DownloadManager {
  private downloads: Map<string, DownloadItem> = new Map();
  private abortControllers: Map<string, AbortController> = new Map();
  private progressCallbacks: Map<string, (progress: number) => void> = new Map();

  constructor() {
    this.loadPersistedMetadata();
  }

  // -------------------------------------------------------------
  // 1. Persistence & Metadata
  // -------------------------------------------------------------

  private loadPersistedMetadata(): void {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        const stored = window.localStorage.getItem(DOWNLOADS_METADATA_KEY);
        if (stored) {
          const list: DownloadItem[] = JSON.parse(stored);
          if (Array.isArray(list) && list.length > 0) {
            list.forEach(item => {
              // Reset any dangling 'downloading' status to 'paused' on app restart
              if (item.status === 'downloading') {
                item.status = 'paused';
              }
              this.downloads.set(item.id, item);
            });
            return;
          }
        }
      }
    } catch (_) {}

    // Seed default offline downloads if empty
    this.seedDefaultDownloads();
  }

  private seedDefaultDownloads(): void {
    const sampleVideo: DownloadItem = {
      id: 'dl-video-sl-ep1',
      mediaId: 'solo-leveling',
      title: 'Solo Leveling: Arise',
      subTitle: 'Episode 1: Aku Terbiasa Menjadi yang Terlemah',
      poster: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=80',
      localPath: `${BASE_DOWNLOAD_DIR}/videos/solo_leveling_ep1.mp4`,
      remoteUrl: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
      status: 'completed',
      progress: 100,
      totalBytes: 245 * 1024 * 1024,
      downloadedBytes: 245 * 1024 * 1024,
      createdAt: Date.now() - 3600000 * 24,
      mediaType: 'video',
      fileType: 'mp4'
    };

    const sampleComic: DownloadItem = {
      id: 'dl-comic-solo-ch1',
      mediaId: 'solo-leveling',
      title: 'Solo Leveling',
      subTitle: 'Chapter 1: Kebangkitan Hunter Terlemah',
      poster: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=80',
      localPath: `${BASE_DOWNLOAD_DIR}/comics/solo_leveling_ch1`,
      remoteUrl: 'https://bacakomik.my/solo-leveling-chapter-1/',
      status: 'completed',
      progress: 100,
      totalBytes: 38 * 1024 * 1024,
      downloadedBytes: 38 * 1024 * 1024,
      createdAt: Date.now() - 3600000 * 12,
      mediaType: 'comic',
      pages: [
        'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=900&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=900&auto=format&fit=crop&q=80',
        'https://images.unsplash.com/photo-1563089145-599997674d42?w=900&auto=format&fit=crop&q=80'
      ]
    };

    this.downloads.set(sampleVideo.id, sampleVideo);
    this.downloads.set(sampleComic.id, sampleComic);
    this.savePersistedMetadata();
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
    const i = Math.floor(Math.log(bytes) / Math.log(1024));
    return `${(bytes / Math.pow(1024, i)).toFixed(1)} ${units[i]}`;
  }

  public getStorageUsage(): {
    freeBytes: number;
    usedBytes: number;
    totalBytes: number;
    usedPercent: number;
    freePercent: number;
    freeFormatted: string;
    usedFormatted: string;
    totalFormatted: string;
    videoFormatted: string;
    comicFormatted: string;
    appDataFormatted: string;
  } {
    let videoBytes = 0;
    let comicBytes = 0;
    this.downloads.forEach(d => {
      const b = d.downloadedBytes || d.totalBytes || 0;
      if (d.mediaType === 'video') videoBytes += b;
      else if (d.mediaType === 'comic') comicBytes += b;
    });

    const appDataBytes = 45 * 1024 * 1024;
    const usedBytes = videoBytes + comicBytes + appDataBytes;
    const totalBytes = 64 * 1024 * 1024 * 1024;
    const freeBytes = Math.max(0, totalBytes - usedBytes);
    const usedPercent = Math.min(100, Math.round((usedBytes / totalBytes) * 100));
    const freePercent = Math.max(0, 100 - usedPercent);

    return {
      freeBytes,
      usedBytes,
      totalBytes,
      usedPercent,
      freePercent,
      freeFormatted: this.formatBytes(freeBytes),
      usedFormatted: this.formatBytes(usedBytes),
      totalFormatted: this.formatBytes(totalBytes),
      videoFormatted: this.formatBytes(videoBytes),
      comicFormatted: this.formatBytes(comicBytes),
      appDataFormatted: this.formatBytes(appDataBytes)
    };
  }

  // -------------------------------------------------------------
  // 2. Video Downloading
  // -------------------------------------------------------------

  public async downloadVideo(
    media: MediaItem,
    episode: Episode,
    streamUrl: string,
    onProgress?: (progress: number) => void
  ): Promise<DownloadItem> {
    if (!streamUrl) throw new Error('URL streaming tidak tersedia untuk diunduh');

    const downloadId = `video_${media.slug || 'media'}_ep_${episode.slug || episode.episodeNumber || Date.now()}`;
    const cleanExt = streamUrl.includes('.mkv') ? 'mkv' : (streamUrl.includes('.m3u8') ? 'm3u8' : 'mp4');
    const relativePath = `${BASE_DOWNLOAD_DIR}/videos/${downloadId}.${cleanExt}`;

    const downloadItem: DownloadItem = {
      id: downloadId,
      mediaId: media.slug || media.url,
      title: media.title,
      subTitle: episode.title || `Episode ${episode.episodeNumber || 1}`,
      poster: media.poster,
      localPath: relativePath,
      remoteUrl: streamUrl,
      status: 'pending',
      progress: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      createdAt: Date.now(),
      mediaType: 'video',
      fileType: cleanExt
    };

    this.downloads.set(downloadId, downloadItem);
    this.savePersistedMetadata();

    if (onProgress) {
      this.progressCallbacks.set(downloadId, onProgress);
    }

    this.executeVideoDownload(downloadItem);
    return downloadItem;
  }

  private async executeVideoDownload(item: DownloadItem): Promise<void> {
    item.status = 'downloading';
    this.savePersistedMetadata();

    const controller = new AbortController();
    this.abortControllers.set(item.id, controller);

    try {
      if (Capacitor.isNativePlatform()) {
        // Native Capacitor Filesystem Download
        let progressHandle: any = null;
        try {
          progressHandle = await Filesystem.addListener('progress', (status: any) => {
            if (status.url === item.remoteUrl) {
              const total = status.contentLength || status.bytesTotal || 0;
              const current = status.bytes || status.bytesLoaded || 0;
              if (total > 0) {
                item.totalBytes = total;
                item.downloadedBytes = current;
                item.progress = Math.min(100, Math.round((current / total) * 100));
                this.notifyProgress(item.id, item.progress);
                this.savePersistedMetadata();
              }
            }
          });

          await Filesystem.downloadFile({
            path: item.localPath,
            directory: Directory.Data,
            url: item.remoteUrl,
            progress: true,
            recursive: true
          });

          item.status = 'completed';
          item.progress = 100;
          this.notifyProgress(item.id, 100);
          this.savePersistedMetadata();
        } finally {
          if (progressHandle && typeof progressHandle.remove === 'function') {
            await progressHandle.remove();
          }
        }
      } else {
        // Browser / Web Fallback Download Simulation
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
        }

        item.status = 'completed';
        item.progress = 100;
        this.notifyProgress(item.id, 100);
        this.savePersistedMetadata();
      }
    } catch (err: any) {
      if (err.name === 'AbortError') {
        item.status = 'paused';
      } else {
        item.status = 'failed';
      }
      this.savePersistedMetadata();
    } finally {
      this.abortControllers.delete(item.id);
    }
  }

  public async downloadComic(
    comic: { id?: string; slug: string; title: string; poster?: string },
    chapter: { number?: string; title: string; url: string; slug?: string },
    imageUrls: string[],
    onProgress?: (progress: number) => void
  ): Promise<DownloadItem> {
    const comicItem: ComicItem = {
      id: comic.id,
      slug: comic.slug,
      title: comic.title,
      poster: comic.poster || '',
      url: '',
      type: 'Comic',
      source: 'standard'
    };
    const chapterItem: ComicChapter = {
      number: chapter.number || '1',
      title: chapter.title,
      url: chapter.url,
      slug: chapter.slug || chapter.url
    };
    return await this.downloadComicChapter(comicItem, chapterItem, imageUrls, onProgress);
  }

  public isDownloaded(mediaIdOrSlug: string, subTitleOrTitle?: string): boolean {
    const list = Array.from(this.downloads.values());
    return list.some(item => {
      const matchMedia = item.mediaId === mediaIdOrSlug || item.id.includes(mediaIdOrSlug);
      if (!matchMedia) return false;
      if (subTitleOrTitle) {
        return item.subTitle.toLowerCase().includes(subTitleOrTitle.toLowerCase()) ||
               subTitleOrTitle.toLowerCase().includes(item.subTitle.toLowerCase());
      }
      return item.status === 'completed';
    });
  }

  // -------------------------------------------------------------
  // 3. Comic Chapter Downloading
  // -------------------------------------------------------------

  public async downloadComicChapter(
    comic: ComicItem,
    chapter: ComicChapter,
    imageUrls: string[],
    onProgress?: (progress: number) => void
  ): Promise<DownloadItem> {
    if (!imageUrls || imageUrls.length === 0) {
      throw new Error('Tidak ada halaman komik untuk diunduh');
    }

    const downloadId = `comic_${comic.slug}_${chapter.slug || chapter.number}`;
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
      totalBytes: imageUrls.length,
      downloadedBytes: 0,
      createdAt: Date.now(),
      mediaType: 'comic',
      pages: []
    };

    this.downloads.set(downloadId, downloadItem);
    this.savePersistedMetadata();

    if (onProgress) {
      this.progressCallbacks.set(downloadId, onProgress);
    }

    this.executeComicDownload(downloadItem, imageUrls);
    return downloadItem;
  }

  private async executeComicDownload(item: DownloadItem, imageUrls: string[]): Promise<void> {
    item.status = 'downloading';
    this.savePersistedMetadata();

    const downloadedPages: string[] = [];
    const total = imageUrls.length;

    try {
      for (let i = 0; i < total; i++) {
        const imgUrl = imageUrls[i];
        const pageFileName = `page_${String(i + 1).padStart(3, '0')}.jpg`;
        const pageRelativePath = `${item.localPath}/${pageFileName}`;

        if (Capacitor.isNativePlatform()) {
          await Filesystem.downloadFile({
            path: pageRelativePath,
            directory: Directory.Data,
            url: imgUrl,
            recursive: true
          });
          downloadedPages.push(pageRelativePath);
        } else {
          downloadedPages.push(imgUrl);
        }

        item.downloadedBytes = i + 1;
        item.progress = Math.round(((i + 1) / total) * 100);
        this.notifyProgress(item.id, item.progress);
        this.savePersistedMetadata();
      }

      item.pages = downloadedPages;
      item.status = 'completed';
      item.progress = 100;
      this.notifyProgress(item.id, 100);
      this.savePersistedMetadata();
    } catch (_) {
      item.status = 'failed';
      this.savePersistedMetadata();
    }
  }

  // -------------------------------------------------------------
  // 4. Download Controls & Local Playback
  // -------------------------------------------------------------

  public async pauseDownload(id: string): Promise<void> {
    const item = this.downloads.get(id);
    if (!item) return;

    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
    }
    item.status = 'paused';
    this.savePersistedMetadata();
  }

  public async resumeDownload(id: string): Promise<void> {
    const item = this.downloads.get(id);
    if (!item || item.status !== 'paused') return;

    if (item.mediaType === 'video') {
      this.executeVideoDownload(item);
    }
  }

  public async deleteDownload(id: string): Promise<boolean> {
    const item = this.downloads.get(id);
    if (!item) return false;

    // Abort if currently downloading
    const controller = this.abortControllers.get(id);
    if (controller) {
      controller.abort();
    }

    try {
      if (Capacitor.isNativePlatform()) {
        if (item.mediaType === 'video') {
          await Filesystem.deleteFile({
            path: item.localPath,
            directory: Directory.Data
          }).catch(() => {});
        } else if (item.mediaType === 'comic') {
          await Filesystem.rmdir({
            path: item.localPath,
            directory: Directory.Data,
            recursive: true
          }).catch(() => {});
        }
      }
    } catch (_) {}

    this.downloads.delete(id);
    this.progressCallbacks.delete(id);
    this.savePersistedMetadata();
    return true;
  }

  public async getLocalPlaybackUrl(downloadId: string): Promise<string | null> {
    const item = this.downloads.get(downloadId);
    if (!item || item.status !== 'completed') return null;

    if (Capacitor.isNativePlatform()) {
      try {
        const uriResult = await Filesystem.getUri({
          path: item.localPath,
          directory: Directory.Data
        });
        return Capacitor.convertFileSrc(uriResult.uri);
      } catch (_) {
        return null;
      }
    }

    return item.remoteUrl;
  }

  public async checkStorageAvailable(): Promise<{ free: number; total: number }> {
    try {
      if (typeof navigator !== 'undefined' && (navigator as any).storage?.estimate) {
        const estimate = await (navigator as any).storage.estimate();
        const quota = estimate.quota || 0;
        const usage = estimate.usage || 0;
        return {
          free: Math.max(0, quota - usage),
          total: quota
        };
      }
    } catch (_) {}

    // Safe fallback estimate (10GB total, 8GB free)
    return {
      free: 8 * 1024 * 1024 * 1024,
      total: 10 * 1024 * 1024 * 1024
    };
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
