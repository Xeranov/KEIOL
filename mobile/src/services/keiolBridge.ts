import { Capacitor, registerPlugin } from '@capacitor/core';
import appVersionMeta from '../../../version.json';

export interface DohRequestOptions {
  url: string;
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
}

export interface DohResponse {
  status: number;
  headers: Record<string, string>;
  data: string;
  url: string;
}

export interface VerificationDialogOptions {
  url: string;
  title?: string;
  mode?: 'lk21' | 'cloudflare' | 'comix';
  embedOrigin?: string;
  embedParent?: string;
  pageReferer?: string;
}

export interface VerificationDialogResult {
  verified: boolean;
  streamUrl?: string;
  referer?: string;
  origin?: string;
  cookies?: string;
  finalUrl?: string;
}

export interface StorageStatsResult {
  totalBytes: number;
  freeBytes: number;
  videoBytes: number;
  comicBytes: number;
  cacheBytes: number;
  usedByDownloadsBytes: number;
}

export interface DownloadVideoResult {
  localPath: string;
  downloadedBytes: number;
  totalBytes: number;
  fileType: string;
}

export interface DownloadComicResult {
  pages: string[];
  downloadedBytes: number;
  totalBytes: number;
}

export interface DeviceIdentityResult {
  deviceId: string;
  deviceName: string;
  platform: 'mobile';
  osVersion: string;
}

export interface AppVersionInfoResult {
  versionName: string;
  versionCode: number;
}

export interface KeiolBridgePlugin {
  getLocalServerPort(): Promise<{ port: number }>;
  getDeviceIdentity(): Promise<DeviceIdentityResult>;
  getNativeDevicePublicKey(): Promise<{ publicJwk: JsonWebKey }>;
  signWithNativeDeviceKey(options: { message: string }): Promise<{ signature: string; publicJwk: JsonWebKey }>;
  saveLicenseSession(options: { sessionJson: string }): Promise<void>;
  loadLicenseSession(): Promise<{ sessionJson: string }>;
  clearLicenseSession(): Promise<void>;
  getAppVersionInfo(): Promise<AppVersionInfoResult>;
  openExternalUrl(options: { url: string }): Promise<void>;
  dohRequest(options: DohRequestOptions): Promise<DohResponse>;
  openVerificationDialog(options: VerificationDialogOptions): Promise<VerificationDialogResult>;
  comixInvoke(options: { expr: string; argJson: string; forceReload?: boolean }): Promise<{ json: string }>;
  doujindesuFetch(options: { apiPath: string; origin: string; appSecret: string }): Promise<{ body: string }>;
  getStorageStats(): Promise<StorageStatsResult>;
  clearAppCache(): Promise<{ freedBytes: number }>;
  downloadVideo(options: {
    id: string;
    url: string;
    relativePath: string;
    referer?: string;
    origin?: string;
  }): Promise<DownloadVideoResult>;
  downloadComicChapter(options: {
    id: string;
    relativeDir: string;
    pagesJson: string;
    referer?: string;
  }): Promise<DownloadComicResult>;
  cancelDownload(options: { id: string }): Promise<void>;
  deleteLocalPath(options: { relativePath: string }): Promise<void>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (data: { id: string; progress: number; downloadedBytes: number; totalBytes: number }) => void
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeKeiolBridge = registerPlugin<KeiolBridgePlugin>('KeiolBridge');

let cachedLocalPort = 9876;

export async function initLocalServerPort(): Promise<number> {
  if (!Capacitor.isNativePlatform()) return cachedLocalPort;
  try {
    const res = await NativeKeiolBridge.getLocalServerPort();
    if (res && typeof res.port === 'number' && res.port > 0) {
      cachedLocalPort = res.port;
    }
  } catch (_) {}
  return cachedLocalPort;
}

export function getLocalServerPortSync(): number {
  return cachedLocalPort;
}

export const keiolBridge = {
  isNative(): boolean {
    return Capacitor.isNativePlatform();
  },

  async getDeviceIdentity(): Promise<DeviceIdentityResult | null> {
    if (!Capacitor.isNativePlatform()) return null;
    return NativeKeiolBridge.getDeviceIdentity();
  },

  async signWithNativeDeviceKey(message: string): Promise<{ signature: string; publicJwk: JsonWebKey } | null> {
    if (!Capacitor.isNativePlatform()) return null;
    return NativeKeiolBridge.signWithNativeDeviceKey({ message });
  },

  async saveLicenseSession(sessionJson: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await NativeKeiolBridge.saveLicenseSession({ sessionJson });
  },

  async loadLicenseSession(): Promise<string> {
    if (!Capacitor.isNativePlatform()) return '';
    const res = await NativeKeiolBridge.loadLicenseSession();
    return res?.sessionJson || '';
  },

  async clearLicenseSession(): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    await NativeKeiolBridge.clearLicenseSession();
  },

  async getAppVersionInfo(): Promise<AppVersionInfoResult> {
    if (!Capacitor.isNativePlatform()) {
      return {
        versionName: String((appVersionMeta as any)?.mobileVersion || '1.1.1'),
        versionCode: 10101
      };
    }
    return NativeKeiolBridge.getAppVersionInfo();
  },

  async openExternalUrl(url: string): Promise<void> {
    if (!url.startsWith('https://') && !url.startsWith('http://')) {
      throw new Error('URL tidak valid');
    }
    if (!Capacitor.isNativePlatform()) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }
    await NativeKeiolBridge.openExternalUrl({ url });
  },

  async dohRequest(options: DohRequestOptions): Promise<DohResponse> {
    if (!Capacitor.isNativePlatform()) {
      throw new Error('DoH native bridge hanya tersedia di Android');
    }
    return NativeKeiolBridge.dohRequest(options);
  },

  async openVerificationDialog(options: VerificationDialogOptions): Promise<VerificationDialogResult> {
    if (!Capacitor.isNativePlatform()) {
      window.open(options.url, '_blank', 'noopener');
      return { verified: false };
    }
    return NativeKeiolBridge.openVerificationDialog(options);
  },

  async comixInvoke<T = any>(expr: string, arg: any = null, forceReload = false): Promise<T> {
    if (!Capacitor.isNativePlatform()) {
      throw new Error('COMIX_BRIDGE_UNAVAILABLE');
    }
    const res = await NativeKeiolBridge.comixInvoke({
      expr,
      argJson: JSON.stringify(arg),
      forceReload
    });
    return res?.json ? JSON.parse(res.json) : (null as any);
  },

  async doujindesuFetch(apiPath: string, origin: string, appSecret: string): Promise<any> {
    if (!Capacitor.isNativePlatform()) {
      throw new Error('DOUJINDESU_BRIDGE_UNAVAILABLE');
    }
    const res = await NativeKeiolBridge.doujindesuFetch({ apiPath, origin, appSecret });
    return res?.body ? JSON.parse(res.body) : null;
  },

  async getStorageStats(): Promise<StorageStatsResult | null> {
    if (!Capacitor.isNativePlatform()) return null;
    return NativeKeiolBridge.getStorageStats();
  },

  async clearAppCache(): Promise<{ freedBytes: number }> {
    if (!Capacitor.isNativePlatform()) {
      return { freedBytes: 0 };
    }
    return NativeKeiolBridge.clearAppCache();
  },

  async downloadVideo(options: {
    id: string;
    url: string;
    relativePath: string;
    referer?: string;
    origin?: string;
  }): Promise<DownloadVideoResult> {
    return NativeKeiolBridge.downloadVideo(options);
  },

  async downloadComicChapter(options: {
    id: string;
    relativeDir: string;
    pagesJson: string;
    referer?: string;
  }): Promise<DownloadComicResult> {
    return NativeKeiolBridge.downloadComicChapter(options);
  },

  async cancelDownload(id: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    return NativeKeiolBridge.cancelDownload({ id });
  },

  async deleteLocalPath(relativePath: string): Promise<void> {
    if (!Capacitor.isNativePlatform()) return;
    return NativeKeiolBridge.deleteLocalPath({ relativePath });
  },

  addProgressListener(
    listener: (data: { id: string; progress: number; downloadedBytes: number; totalBytes: number }) => void
  ) {
    if (!Capacitor.isNativePlatform()) {
      return Promise.resolve({ remove: async () => {} });
    }
    return NativeKeiolBridge.addListener('downloadProgress', listener);
  }
};
