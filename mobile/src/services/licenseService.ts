/**
 * KEIOL Mobile License Service
 * - Hardware-bound device identity via KeiolBridgePlugin (Android ANDROID_ID + Build props)
 * - Non-extractable ECDSA P-256 device keypair stored in IndexedDB
 * - Proof-of-Possession signed requests + Pinned Server ECDSA signature verification
 * - Cloudflare Worker update check & authenticated private APK ticket request
 */

import { Capacitor } from '@capacitor/core';
import { keiolBridge } from './keiolBridge';
import {
  getLicenseApiBase,
  getPinnedServerPublicJwk,
  MOBILE_FALLBACK_VERSION
} from './licenseConfig';

export interface StoredLicenseSession {
  licenseToken: string;
  username: string;
  keyHint: string;
  deviceId: string;
  deviceName: string;
  signedData: string;
  serverSignature: string;
  expiresAt: number;
  licenseExpiresAt: number | null;
  verifiedAt: number;
}

export interface LicenseStatusResult {
  licensed: boolean;
  offlineGrace?: boolean;
  code?: string;
  message?: string;
  session?: StoredLicenseSession | null;
}

export interface MobileUpdateCheckResult {
  hasUpdate: boolean;
  forceUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  minSupportedVersion: string;
  changelog: string;
  forceUpdateMessage: string;
  releaseDate: string;
  downloadUrl: string;
  assetFilename: string;
}

interface DeviceKeyRecord {
  id: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  publicJwk: JsonWebKey;
}

const SESSION_STORAGE_KEY = 'keiol_license_session_v1';
const FALLBACK_DEV_ID_KEY = 'keiol_web_fallback_device_id';
const KEYSTORE_DB_NAME = 'keiol_secure_keystore_v1';
const KEYSTORE_STORE_NAME = 'device_keys';
const KEY_RECORD_ID = 'ecdsa_p256_primary';
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

function toBase64Url(bytes: ArrayBuffer | Uint8Array): string {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = String(str).replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((String(str).length + 3) % 4);
  const binary = atob(padded);
  const buf = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buf);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function generateNonce(): string {
  const buf = new Uint8Array(16);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function normalizeLicenseKeyInput(raw: string): string | null {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned.startsWith('KEIOL') || cleaned.length !== 25) return null;
  const body = cleaned.slice(5);
  for (const ch of body) {
    if (!KEY_ALPHABET.includes(ch)) return null;
  }
  return `KEIOL-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}-${body.slice(15, 20)}`;
}

export function formatLicenseKeyMask(raw: string): string {
  const cleaned = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned) return '';
  const body = cleaned.startsWith('KEIOL') ? cleaned.slice(5) : cleaned;
  const groups = ['KEIOL'];
  for (let i = 0; i < body.length && i < 20; i += 5) {
    groups.push(body.slice(i, i + 5));
  }
  return groups.join('-');
}

function compareSemver(v1: string, v2: string): number {
  const p1 = String(v1 || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  const p2 = String(v2 || '0.0.0').replace(/^v/, '').split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(p1.length, p2.length, 3); i++) {
    const a = p1[i] || 0;
    const b = p2[i] || 0;
    if (a > b) return 1;
    if (a < b) return -1;
  }
  return 0;
}

async function openKeystoreDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEYSTORE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEYSTORE_STORE_NAME)) {
        db.createObjectStore(KEYSTORE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Gagal membuka keystore perangkat'));
  });
}

async function getExistingIndexedDbKeyPair(): Promise<DeviceKeyRecord | null> {
  if (!globalThis.crypto?.subtle || typeof indexedDB === 'undefined') return null;
  try {
    const db = await openKeystoreDb();
    const existing = await new Promise<DeviceKeyRecord | null>((resolve, reject) => {
      const tx = db.transaction(KEYSTORE_STORE_NAME, 'readonly');
      const req = tx.objectStore(KEYSTORE_STORE_NAME).get(KEY_RECORD_ID);
      req.onsuccess = () => resolve((req.result as DeviceKeyRecord) || null);
      req.onerror = () => reject(req.error);
    });
    db.close();
    if (existing && existing.privateKey && existing.publicJwk) {
      return existing;
    }
  } catch (_) {}
  return null;
}

async function getOrCreateDeviceKeyPair(): Promise<DeviceKeyRecord> {
  if (!globalThis.crypto?.subtle) {
    throw new Error('WebCrypto tidak tersedia di konteks browser ini.');
  }

  const existing = await getExistingIndexedDbKeyPair();
  if (existing) {
    return existing;
  }

  // Request persistent WebView storage so Android avoids evicting IndexedDB keys
  try {
    await (navigator as any)?.storage?.persist?.();
  } catch (_) {}

  const db = await openKeystoreDb();
  // Non-extractable private key: raw bytes can never be read by scripts
  const kp = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign', 'verify']
  );
  const publicJwk = await crypto.subtle.exportKey('jwk', kp.publicKey);
  const record: DeviceKeyRecord = {
    id: KEY_RECORD_ID,
    privateKey: kp.privateKey,
    publicKey: kp.publicKey,
    publicJwk: {
      kty: publicJwk.kty,
      crv: publicJwk.crv,
      x: publicJwk.x,
      y: publicJwk.y,
      ext: true
    }
  };

  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(KEYSTORE_STORE_NAME, 'readwrite');
    const req = tx.objectStore(KEYSTORE_STORE_NAME).put(record);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
  db.close();
  return record;
}

async function signWithDeviceKey(message: string): Promise<{ signature: string; publicJwk: JsonWebKey }> {
  // Backward-compatible: keep using existing IndexedDB key if this device already activated with one,
  // otherwise use persistent AndroidKeyStore native signing so WebView storage clears never lose the keypair.
  if (Capacitor.isNativePlatform()) {
    const existingIdb = await getExistingIndexedDbKeyPair();
    if (existingIdb) {
      const sigBuf = await crypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        existingIdb.privateKey,
        textEncoder.encode(message)
      );
      return {
        signature: toBase64Url(sigBuf),
        publicJwk: existingIdb.publicJwk
      };
    }
    const nativeSig = await keiolBridge.signWithNativeDeviceKey(message);
    if (nativeSig && nativeSig.signature && nativeSig.publicJwk) {
      return nativeSig;
    }
  }

  const rec = await getOrCreateDeviceKeyPair();
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    rec.privateKey,
    textEncoder.encode(message)
  );
  return {
    signature: toBase64Url(sigBuf),
    publicJwk: rec.publicJwk
  };
}

async function verifyServerSignedPayload(
  signedData: string,
  serverSignature: string,
  expectedDeviceId: string,
  expectedNonce?: string
): Promise<any> {
  const pinnedJwk = getPinnedServerPublicJwk();
  if (!pinnedJwk) {
    throw new Error('Kunci publik server lisensi belum dikonfigurasi pada build APK ini.');
  }
  const pubKey = await crypto.subtle.importKey(
    'jwk',
    pinnedJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  const ok = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pubKey,
    fromBase64Url(serverSignature),
    textEncoder.encode(signedData)
  );
  if (!ok) {
    throw new Error('Tanda tangan kriptografi server lisensi tidak valid.');
  }

  const parsed = JSON.parse(signedData);
  if (!parsed || parsed.valid !== true) {
    throw new Error('Payload lisensi tidak valid.');
  }
  if (parsed.deviceId !== expectedDeviceId) {
    throw new Error('Identitas perangkat pada sertifikat lisensi tidak cocok.');
  }
  if (expectedNonce && parsed.nonce !== expectedNonce) {
    throw new Error('Nonce verifikasi server tidak cocok.');
  }
  return parsed;
}

async function requestApiJson(path: string, method: 'GET' | 'POST', bodyObj?: unknown): Promise<{ status: number; data: any }> {
  const base = getLicenseApiBase();
  if (!base) {
    throw new Error('Server lisensi Cloudflare belum dikonfigurasi (VITE_KEIOL_API_URL).');
  }
  const url = `${base}${path}`;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const body = bodyObj !== undefined ? JSON.stringify(bodyObj) : undefined;
  if (body) headers['Content-Type'] = 'application/json';

  try {
    const res = await fetch(url, { method, headers, body });
    const text = await res.text();
    let data: any = {};
    try { data = text ? JSON.parse(text) : {}; } catch (_) {}
    return { status: res.status, data };
  } catch (fetchErr) {
    if (Capacitor.isNativePlatform()) {
      const dohRes = await keiolBridge.dohRequest({ url, method, headers, body, timeoutMs: 12000 });
      let data: any = {};
      try { data = dohRes.data ? JSON.parse(dohRes.data) : {}; } catch (_) {}
      return { status: dohRes.status, data };
    }
    throw fetchErr;
  }
}

function normalizeSemverString(raw: string): string {
  const cleaned = String(raw || '').trim().replace(/^v/, '');
  if (!cleaned) return MOBILE_FALLBACK_VERSION;
  const parts = cleaned.split('.');
  if (parts.length === 2 && /^\d+$/.test(parts[0]) && /^\d+$/.test(parts[1])) {
    return `${parts[0]}.${parts[1]}.0`;
  }
  return cleaned;
}

class MobileLicenseService {
  private cachedDeviceId: string | null = null;
  private cachedDeviceName = 'Android Device';
  private cachedAppVersion = MOBILE_FALLBACK_VERSION;
  private heartbeatTimer: number | null = null;

  async getDeviceIdentity(): Promise<{ deviceId: string; deviceName: string; appVersion: string }> {
    if (this.cachedDeviceId) {
      return {
        deviceId: this.cachedDeviceId,
        deviceName: this.cachedDeviceName,
        appVersion: this.cachedAppVersion
      };
    }

    try {
      const verInfo = await keiolBridge.getAppVersionInfo();
      if (verInfo?.versionName) {
        this.cachedAppVersion = normalizeSemverString(verInfo.versionName);
      }
    } catch (_) {}

    if (Capacitor.isNativePlatform()) {
      const nativeId = await keiolBridge.getDeviceIdentity();
      if (nativeId && nativeId.deviceId) {
        this.cachedDeviceId = nativeId.deviceId;
        this.cachedDeviceName = nativeId.deviceName || 'Android Device';
        return {
          deviceId: this.cachedDeviceId,
          deviceName: this.cachedDeviceName,
          appVersion: this.cachedAppVersion
        };
      }
    }

    // Browser dev fallback (non-native preview)
    let webId = localStorage.getItem(FALLBACK_DEV_ID_KEY);
    if (!webId) {
      const seed = `${navigator.userAgent}:${navigator.language}:${screen.width}x${screen.height}:${generateNonce()}`;
      const digest = await crypto.subtle.digest('SHA-256', textEncoder.encode(seed));
      const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
      webId = `web_${hex.slice(0, 40)}`;
      localStorage.setItem(FALLBACK_DEV_ID_KEY, webId);
    }
    this.cachedDeviceId = webId;
    this.cachedDeviceName = 'Browser Preview';
    return {
      deviceId: this.cachedDeviceId,
      deviceName: this.cachedDeviceName,
      appVersion: this.cachedAppVersion
    };
  }

  getStoredSession(): StoredLicenseSession | null {
    try {
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as StoredLicenseSession;
      if (!parsed || !parsed.licenseToken || !parsed.signedData || !parsed.serverSignature) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  private async persistSession(session: StoredLicenseSession): Promise<void> {
    const json = JSON.stringify(session);
    try {
      localStorage.setItem(SESSION_STORAGE_KEY, json);
    } catch (_) {}
    if (Capacitor.isNativePlatform()) {
      await keiolBridge.saveLicenseSession(json).catch(() => {});
    }
  }

  private async loadSessionWithNativeFallback(): Promise<StoredLicenseSession | null> {
    const local = this.getStoredSession();
    if (local) {
      if (Capacitor.isNativePlatform()) {
        // Ensure native filesDir backup is populated for existing sessions
        keiolBridge.saveLicenseSession(JSON.stringify(local)).catch(() => {});
      }
      return local;
    }
    if (Capacitor.isNativePlatform()) {
      try {
        const nativeJson = await keiolBridge.loadLicenseSession();
        if (nativeJson) {
          const parsed = JSON.parse(nativeJson) as StoredLicenseSession;
          if (parsed && parsed.licenseToken && parsed.signedData && parsed.serverSignature) {
            try { localStorage.setItem(SESSION_STORAGE_KEY, nativeJson); } catch (_) {}
            return parsed;
          }
        }
      } catch (_) {}
    }
    return null;
  }

  clearStoredSession(): void {
    try {
      localStorage.removeItem(SESSION_STORAGE_KEY);
    } catch (_) {}
    if (Capacitor.isNativePlatform()) {
      keiolBridge.clearLicenseSession().catch(() => {});
    }
  }

  async activate(username: string, licenseKeyInput: string): Promise<StoredLicenseSession> {
    const cleanUser = String(username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
      throw new Error('Username harus 3-32 karakter (huruf, angka, ., _, atau -).');
    }
    const normalizedKey = normalizeLicenseKeyInput(licenseKeyInput);
    if (!normalizedKey) {
      throw new Error('Format License Key tidak valid (contoh: KEIOL-XXXXX-XXXXX-XXXXX-XXXXX).');
    }

    const { deviceId, deviceName, appVersion } = await this.getDeviceIdentity();
    const nonce = generateNonce();
    const timestamp = Date.now();
    const popMsg = `keiol-activate:${nonce}:${timestamp}:${cleanUser.toLowerCase()}:${deviceId}`;
    const { signature, publicJwk } = await signWithDeviceKey(popMsg);

    const { status, data } = await requestApiJson('/api/license/activate', 'POST', {
      username: cleanUser,
      licenseKey: normalizedKey,
      deviceId,
      devicePublicKey: publicJwk,
      deviceName,
      platform: 'mobile',
      appVersion,
      nonce,
      timestamp,
      popSignature: signature
    });

    if (status < 200 || status >= 300 || !data?.valid || !data?.licenseToken) {
      throw new Error(data?.error || 'Aktivasi lisensi gagal.');
    }

    const verifiedPayload = await verifyServerSignedPayload(
      data.signedData,
      data.serverSignature,
      deviceId,
      nonce
    );

    const session: StoredLicenseSession = {
      licenseToken: data.licenseToken,
      username: verifiedPayload.username || cleanUser,
      keyHint: verifiedPayload.keyHint || '',
      deviceId,
      deviceName,
      signedData: data.signedData,
      serverSignature: data.serverSignature,
      expiresAt: verifiedPayload.expiresAt || (Date.now() + 30 * 24 * 60 * 60 * 1000),
      licenseExpiresAt: verifiedPayload.licenseExpiresAt || null,
      verifiedAt: Date.now()
    };

    await this.persistSession(session);
    window.dispatchEvent(new CustomEvent('keiol-license-updated', { detail: session }));
    return session;
  }

  async verifySession(): Promise<LicenseStatusResult> {
    const session = await this.loadSessionWithNativeFallback();
    if (!session) {
      return { licensed: false, code: 'NOT_ACTIVATED', message: 'Aplikasi belum diaktivasi.' };
    }

    const { deviceId, appVersion } = await this.getDeviceIdentity();

    // 1. Local cryptographic verification against pinned server public key & hardware ID
    try {
      await verifyServerSignedPayload(session.signedData, session.serverSignature, deviceId);
    } catch (tamperErr: any) {
      this.clearStoredSession();
      return {
        licensed: false,
        code: 'TAMPERED_OR_MOVED',
        message: tamperErr?.message || 'Sesi lisensi tidak valid di perangkat ini.'
      };
    }

    // 2. Online verification & heartbeat against Cloudflare D1
    try {
      const nonce = generateNonce();
      const timestamp = Date.now();
      const popMsg = `keiol-verify:${nonce}:${timestamp}:${deviceId}:${session.licenseToken}`;
      const { signature } = await signWithDeviceKey(popMsg);

      const { status, data } = await requestApiJson('/api/license/verify', 'POST', {
        token: session.licenseToken,
        deviceId,
        nonce,
        timestamp,
        popSignature: signature,
        appVersion
      });

      if (status === 401 || status === 403) {
        this.clearStoredSession();
        const msg = data?.error || 'Lisensi Anda telah dicabut atau tidak berlaku.';
        window.dispatchEvent(new CustomEvent('keiol-license-revoked', { detail: { code: data?.code, message: msg } }));
        return { licensed: false, code: data?.code || 'LICENSE_REVOKED', message: msg };
      }

      if (status >= 200 && status < 300 && data?.valid && data?.licenseToken) {
        const verifiedPayload = await verifyServerSignedPayload(
          data.signedData,
          data.serverSignature,
          deviceId,
          nonce
        );
        const refreshed: StoredLicenseSession = {
          ...session,
          licenseToken: data.licenseToken,
          username: verifiedPayload.username || session.username,
          keyHint: verifiedPayload.keyHint || session.keyHint,
          signedData: data.signedData,
          serverSignature: data.serverSignature,
          expiresAt: verifiedPayload.expiresAt || (Date.now() + 30 * 24 * 60 * 60 * 1000),
          licenseExpiresAt: verifiedPayload.licenseExpiresAt || null,
          verifiedAt: Date.now()
        };
        await this.persistSession(refreshed);
        return { licensed: true, session: refreshed };
      }
    } catch (_) {
      // Network unreachable: allow offline grace ONLY if cryptographic session has not expired
    }

    const now = Date.now();
    if (session.expiresAt > now && (now - session.verifiedAt) <= 7 * 24 * 60 * 60 * 1000) {
      return { licensed: true, offlineGrace: true, session };
    }

    return {
      licensed: false,
      code: 'OFFLINE_EXPIRED',
      message: 'Diperlukan koneksi internet untuk memverifikasi ulang lisensi KEIOL.'
    };
  }

  async logout(): Promise<void> {
    const session = await this.loadSessionWithNativeFallback();
    if (session) {
      try {
        const { deviceId } = await this.getDeviceIdentity();
        const nonce = generateNonce();
        const timestamp = Date.now();
        const popMsg = `keiol-logout:${nonce}:${timestamp}:${deviceId}:${session.licenseToken}`;
        const { signature } = await signWithDeviceKey(popMsg);
        await requestApiJson('/api/license/logout', 'POST', {
          token: session.licenseToken,
          deviceId,
          nonce,
          timestamp,
          popSignature: signature
        });
      } catch (_) {}
    }
    this.clearStoredSession();
    window.dispatchEvent(new CustomEvent('keiol-license-revoked', { detail: { code: 'LOGOUT', message: 'Anda telah keluar dari lisensi.' } }));
  }

  startHeartbeat(onRevoked: (info: { code?: string; message?: string }) => void): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = window.setInterval(async () => {
      const res = await this.verifySession();
      if (!res.licensed) {
        onRevoked({ code: res.code, message: res.message });
      }
    }, 15 * 60 * 1000);
  }

  async checkMobileUpdate(): Promise<MobileUpdateCheckResult> {
    const { appVersion } = await this.getDeviceIdentity();
    const { status, data } = await requestApiJson('/api/update/check?platform=mobile', 'GET');
    if (status < 200 || status >= 300 || !data?.version) {
      throw new Error(data?.error || 'Gagal memeriksa pembaruan ke server KEIOL.');
    }
    const latestVersion = String(data.mobileVersion || data.version);
    const minSupportedVersion = String(data.minSupportedVersion || '1.0.0');
    const hasUpdate = compareSemver(latestVersion, appVersion) > 0;
    const belowMin = compareSemver(appVersion, minSupportedVersion) < 0;
    const forceUpdate = hasUpdate && (Boolean(data.forceUpdate) || belowMin);

    return {
      hasUpdate,
      forceUpdate,
      currentVersion: appVersion,
      latestVersion,
      minSupportedVersion,
      changelog: String(data.changelog || ''),
      forceUpdateMessage: String(data.forceUpdateMessage || ''),
      releaseDate: String(data.releaseDate || ''),
      downloadUrl: String(data.downloadUrl || ''),
      assetFilename: String(data.assetFilename || 'KEIOL-Mobile.apk')
    };
  }

  async requestPrivateApkDownloadUrl(): Promise<string> {
    const session = await this.loadSessionWithNativeFallback();
    if (!session) throw new Error('Lisensi aktif diperlukan untuk mengunduh pembaruan privat.');
    const { deviceId } = await this.getDeviceIdentity();
    const nonce = generateNonce();
    const timestamp = Date.now();
    const popMsg = `keiol-dl:${nonce}:${timestamp}:${deviceId}:mobile:${session.licenseToken}`;
    const { signature } = await signWithDeviceKey(popMsg);

    const { status, data } = await requestApiJson('/api/update/download-ticket', 'POST', {
      token: session.licenseToken,
      deviceId,
      platform: 'mobile',
      nonce,
      timestamp,
      popSignature: signature
    });
    if (status < 200 || status >= 300 || !data?.downloadUrl) {
      throw new Error(data?.error || 'Gagal membuat tiket unduhan APK privat.');
    }
    return data.downloadUrl;
  }
}

export const mobileLicenseService = new MobileLicenseService();
