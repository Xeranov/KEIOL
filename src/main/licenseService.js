const fs = require('fs');
const path = require('path');
const os = require('os');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { execFile } = require('child_process');
const licenseConfig = require('./licenseConfig');

const subtle = crypto.webcrypto.subtle;
const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let electronApp = null;
let safeStorage = null;
try {
  const electron = require('electron');
  electronApp = electron.app;
  safeStorage = electron.safeStorage;
} catch (_) {}

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((String(str).length + 3) % 4);
  return Buffer.from(b64, 'base64');
}

function normalizeLicenseKey(raw) {
  const cleaned = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned.startsWith('KEIOL') || cleaned.length !== 25) return null;
  const body = cleaned.slice(5);
  for (const ch of body) {
    if (!KEY_ALPHABET.includes(ch)) return null;
  }
  return `KEIOL-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}-${body.slice(15, 20)}`;
}

function readWindowsMachineGuid() {
  return new Promise((resolve) => {
    if (process.platform !== 'win32') return resolve('');
    execFile(
      'reg.exe',
      ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid'],
      { timeout: 3000 },
      (err, stdout) => {
        if (err || !stdout) return resolve('');
        const match = String(stdout).match(/MachineGuid\s+REG_SZ\s+([a-zA-Z0-9-]+)/i);
        resolve(match ? match[1].trim() : '');
      }
    );
  });
}

function requestJson(urlString, method = 'GET', bodyObj = null, timeoutMs = 12000) {
  return new Promise((resolve, reject) => {
    let parsed;
    try {
      parsed = new URL(urlString);
    } catch (e) {
      return reject(new Error('URL server lisensi tidak valid'));
    }

    const client = parsed.protocol === 'http:' ? http : https;
    const payload = bodyObj !== null ? JSON.stringify(bodyObj) : null;
    const headers = {
      Accept: 'application/json',
      'User-Agent': 'KEIOL-Desktop-License/1.0'
    };
    if (payload !== null) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload, 'utf8');
    }

    const req = client.request(
      parsed,
      { method, headers, timeout: timeoutMs },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => { raw += chunk; });
        res.on('end', () => {
          let data = {};
          try { data = raw ? JSON.parse(raw) : {}; } catch (_) {}
          resolve({ status: res.statusCode || 0, data });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy();
      reject(new Error('Koneksi ke server lisensi timeout'));
    });
    if (payload !== null) req.write(payload);
    req.end();
  });
}

class DesktopLicenseService {
  constructor() {
    this.mainWindow = null;
    this.cachedIdentity = null;
    this.vaultData = null;
    this.licensed = false;
    this.heartbeatTimer = null;
    this.lastStatusMessage = '';
  }

  getDataPath() {
    let dir = os.tmpdir();
    if (electronApp && typeof electronApp.getPath === 'function') {
      try { dir = electronApp.getPath('userData'); } catch (_) {}
    }
    return path.join(dir, 'keiol_license.dat');
  }

  async getDeviceIdentity() {
    if (this.cachedIdentity) return this.cachedIdentity;

    const machineGuid = await readWindowsMachineGuid();
    const cpuModel = (os.cpus() && os.cpus()[0] && os.cpus()[0].model) || 'cpu';
    const raw = `${process.platform}:${os.arch()}:${machineGuid || os.hostname()}:${cpuModel}`;
    const digest = crypto.createHash('sha256').update(raw).digest('hex');

    let appVersion = '2.4.0';
    if (electronApp && typeof electronApp.getVersion === 'function') {
      const v = electronApp.getVersion();
      if (v && v !== '0.0.0') appVersion = v;
    }

    this.cachedIdentity = {
      deviceId: `win_${digest.slice(0, 40)}`,
      deviceName: `${os.hostname()} (${process.platform})`.slice(0, 80),
      appVersion
    };
    return this.cachedIdentity;
  }

  _deriveFallbackKey(deviceId) {
    return crypto.createHash('sha256').update(`${deviceId}:keiol-dpapi-fallback`).digest();
  }

  _encryptVault(jsonObj, deviceId) {
    const plain = JSON.stringify(jsonObj);
    if (safeStorage && typeof safeStorage.isEncryptionAvailable === 'function' && safeStorage.isEncryptionAvailable()) {
      const encryptedBuf = safeStorage.encryptString(plain);
      return JSON.stringify({ mode: 'dpapi', data: encryptedBuf.toString('base64') });
    }
    const key = this._deriveFallbackKey(deviceId);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const enc = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return JSON.stringify({
      mode: 'aes',
      iv: iv.toString('hex'),
      tag: tag.toString('hex'),
      data: enc.toString('hex')
    });
  }

  _decryptVault(rawContent, deviceId) {
    const wrapper = JSON.parse(rawContent);
    if (wrapper.mode === 'dpapi') {
      if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
        throw new Error('DPAPI safeStorage tidak tersedia');
      }
      const plain = safeStorage.decryptString(Buffer.from(wrapper.data, 'base64'));
      return JSON.parse(plain);
    }
    if (wrapper.mode === 'aes') {
      const key = this._deriveFallbackKey(deviceId);
      const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(wrapper.iv, 'hex'));
      decipher.setAuthTag(Buffer.from(wrapper.tag, 'hex'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(wrapper.data, 'hex')),
        decipher.final()
      ]).toString('utf8');
      return JSON.parse(plain);
    }
    throw new Error('Format brankas lisensi tidak dikenal');
  }

  async _loadOrCreateVault() {
    const { deviceId } = await this.getDeviceIdentity();
    const filePath = this.getDataPath();

    if (this.vaultData && this.vaultData.privateJwk && this.vaultData.publicJwk) {
      return this.vaultData;
    }

    if (fs.existsSync(filePath)) {
      try {
        const raw = fs.readFileSync(filePath, 'utf8');
        const parsed = this._decryptVault(raw, deviceId);
        if (parsed && parsed.privateJwk && parsed.publicJwk) {
          this.vaultData = parsed;
          return parsed;
        }
      } catch (_) {}
    }

    // Generate a fresh ECDSA P-256 keypair bound to this OS account via DPAPI
    const kp = await subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    );
    const privateJwk = await subtle.exportKey('jwk', kp.privateKey);
    const publicJwk = await subtle.exportKey('jwk', kp.publicKey);
    const cleanPublicJwk = {
      kty: publicJwk.kty,
      crv: publicJwk.crv,
      x: publicJwk.x,
      y: publicJwk.y,
      ext: true
    };

    const freshVault = {
      privateJwk,
      publicJwk: cleanPublicJwk,
      session: null
    };
    this._saveVault(freshVault, deviceId);
    return freshVault;
  }

  _saveVault(vault, deviceId) {
    this.vaultData = vault;
    const encrypted = this._encryptVault(vault, deviceId);
    fs.writeFileSync(this.getDataPath(), encrypted, 'utf8');
  }

  async _signWithDeviceKey(message) {
    const vault = await this._loadOrCreateVault();
    const privKey = await subtle.importKey(
      'jwk',
      vault.privateJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    const sig = await subtle.sign(
      { name: 'ECDSA', hash: 'SHA-256' },
      privKey,
      Buffer.from(message, 'utf8')
    );
    return {
      signature: toBase64Url(sig),
      publicJwk: vault.publicJwk
    };
  }

  async _verifyServerSignature(signedData, serverSignature, expectedDeviceId, expectedNonce = '') {
    const pinnedJwk = licenseConfig.getPinnedServerPublicJwk();
    if (!pinnedJwk) {
      throw new Error('Kunci publik server lisensi belum dikonfigurasi.');
    }
    const pubKey = await subtle.importKey(
      'jwk',
      pinnedJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const ok = await subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      fromBase64Url(serverSignature),
      Buffer.from(signedData, 'utf8')
    );
    if (!ok) {
      throw new Error('Tanda tangan kriptografi server lisensi tidak valid.');
    }
    const parsed = JSON.parse(signedData);
    if (!parsed || parsed.valid !== true || parsed.deviceId !== expectedDeviceId) {
      throw new Error('Sertifikat lisensi tidak cocok dengan perangkat ini.');
    }
    if (expectedNonce && parsed.nonce !== expectedNonce) {
      throw new Error('Nonce verifikasi server tidak cocok.');
    }
    return parsed;
  }

  _notifyRendererStatus(extra = {}) {
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('license:status-changed', {
        ...this.getStatusSync(),
        ...extra
      });
    }
  }

  isLicensed() {
    return Boolean(this.licensed);
  }

  getStatusSync() {
    const session = this.vaultData?.session || null;
    return {
      licensed: Boolean(this.licensed && session),
      username: session?.username || '',
      keyHint: session?.keyHint || '',
      deviceId: this.cachedIdentity?.deviceId || '',
      deviceName: this.cachedIdentity?.deviceName || '',
      appVersion: this.cachedIdentity?.appVersion || '2.4.0',
      expiresAt: session?.expiresAt || null,
      message: this.lastStatusMessage || ''
    };
  }

  async getStatus() {
    await this.getDeviceIdentity();
    if (!this.vaultData) {
      await this._loadOrCreateVault();
    }
    return this.getStatusSync();
  }

  async init(mainWindow) {
    this.mainWindow = mainWindow;
    await this.verifySession();
    this.startHeartbeat();
    return this.getStatusSync();
  }

  startHeartbeat() {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = setInterval(() => {
      this.verifySession().catch(() => {});
    }, 15 * 60 * 1000);
    if (this.heartbeatTimer.unref) this.heartbeatTimer.unref();
  }

  async activate(username, licenseKeyInput) {
    const apiBase = licenseConfig.getLicenseApiBase();
    if (!apiBase) {
      throw new Error('Server lisensi Cloudflare belum dikonfigurasi (.env KEIOL_LICENSE_API_URL).');
    }

    const cleanUser = String(username || '').trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanUser)) {
      throw new Error('Username harus 3-32 karakter (huruf, angka, ., _, atau -).');
    }
    const normalizedKey = normalizeLicenseKey(licenseKeyInput);
    if (!normalizedKey) {
      throw new Error('Format License Key tidak valid (contoh: KEIOL-XXXXX-XXXXX-XXXXX-XXXXX).');
    }

    const { deviceId, deviceName, appVersion } = await this.getDeviceIdentity();
    const vault = await this._loadOrCreateVault();
    const nonce = crypto.randomBytes(16).toString('hex');
    const timestamp = Date.now();
    const popMsg = `keiol-activate:${nonce}:${timestamp}:${cleanUser.toLowerCase()}:${deviceId}`;
    const { signature, publicJwk } = await this._signWithDeviceKey(popMsg);

    const { status, data } = await requestJson(`${apiBase}/api/license/activate`, 'POST', {
      username: cleanUser,
      licenseKey: normalizedKey,
      deviceId,
      devicePublicKey: publicJwk,
      deviceName,
      platform: 'desktop',
      appVersion,
      nonce,
      timestamp,
      popSignature: signature
    });

    if (status < 200 || status >= 300 || !data?.valid || !data?.licenseToken) {
      throw new Error(data?.error || 'Aktivasi lisensi gagal.');
    }

    const verifiedPayload = await this._verifyServerSignature(
      data.signedData,
      data.serverSignature,
      deviceId,
      nonce
    );

    vault.session = {
      licenseToken: data.licenseToken,
      username: verifiedPayload.username || cleanUser,
      keyHint: verifiedPayload.keyHint || '',
      deviceId,
      deviceName,
      signedData: data.signedData,
      serverSignature: data.serverSignature,
      expiresAt: verifiedPayload.expiresAt || (Date.now() + 24 * 60 * 60 * 1000),
      licenseExpiresAt: verifiedPayload.licenseExpiresAt || null,
      verifiedAt: Date.now()
    };
    this._saveVault(vault, deviceId);
    this.licensed = true;
    this.lastStatusMessage = '';
    this._notifyRendererStatus({ justActivated: true });
    return this.getStatusSync();
  }

  async verifySession() {
    const { deviceId, appVersion } = await this.getDeviceIdentity();
    const vault = await this._loadOrCreateVault();
    const session = vault.session;

    if (!session || !session.licenseToken) {
      this.licensed = false;
      this.lastStatusMessage = 'Masukkan Username dan License Key untuk mengaktifkan KEIOL Desktop.';
      this._notifyRendererStatus();
      return this.getStatusSync();
    }

    try {
      await this._verifyServerSignature(session.signedData, session.serverSignature, deviceId);
    } catch (err) {
      vault.session = null;
      this._saveVault(vault, deviceId);
      this.licensed = false;
      this.lastStatusMessage = err.message || 'Sesi lisensi tidak valid.';
      this._notifyRendererStatus({ revoked: true });
      return this.getStatusSync();
    }

    const apiBase = licenseConfig.getLicenseApiBase();
    if (apiBase) {
      try {
        const nonce = crypto.randomBytes(16).toString('hex');
        const timestamp = Date.now();
        const popMsg = `keiol-verify:${nonce}:${timestamp}:${deviceId}:${session.licenseToken}`;
        const { signature } = await this._signWithDeviceKey(popMsg);

        const { status, data } = await requestJson(`${apiBase}/api/license/verify`, 'POST', {
          token: session.licenseToken,
          deviceId,
          nonce,
          timestamp,
          popSignature: signature,
          appVersion
        });

        if (status === 401 || status === 403) {
          vault.session = null;
          this._saveVault(vault, deviceId);
          this.licensed = false;
          this.lastStatusMessage = data?.error || 'Lisensi Anda telah dicabut oleh admin.';
          if (this.mainWindow && !this.mainWindow.isDestroyed()) {
            this.mainWindow.webContents.send('app:stop-playback');
          }
          this._notifyRendererStatus({ revoked: true, code: data?.code });
          return this.getStatusSync();
        }

        if (status >= 200 && status < 300 && data?.valid && data?.licenseToken) {
          const verifiedPayload = await this._verifyServerSignature(
            data.signedData,
            data.serverSignature,
            deviceId,
            nonce
          );
          vault.session = {
            ...session,
            licenseToken: data.licenseToken,
            username: verifiedPayload.username || session.username,
            keyHint: verifiedPayload.keyHint || session.keyHint,
            signedData: data.signedData,
            serverSignature: data.serverSignature,
            expiresAt: verifiedPayload.expiresAt || (Date.now() + 24 * 60 * 60 * 1000),
            licenseExpiresAt: verifiedPayload.licenseExpiresAt || null,
            verifiedAt: Date.now()
          };
          this._saveVault(vault, deviceId);
          this.licensed = true;
          this.lastStatusMessage = '';
          this._notifyRendererStatus();
          return this.getStatusSync();
        }
      } catch (_) {
        // Network unreachable: fall through to short offline grace check
      }
    }

    const now = Date.now();
    if (session.expiresAt > now && (now - session.verifiedAt) <= 7 * 24 * 60 * 60 * 1000) {
      this.licensed = true;
      this.lastStatusMessage = 'Mode offline sementara (terverifikasi sebelumnya).';
      this._notifyRendererStatus({ offlineGrace: true });
      return this.getStatusSync();
    }

    this.licensed = false;
    this.lastStatusMessage = 'Koneksi internet diperlukan untuk memverifikasi ulang lisensi KEIOL.';
    this._notifyRendererStatus();
    return this.getStatusSync();
  }

  async logout() {
    const { deviceId } = await this.getDeviceIdentity();
    const vault = await this._loadOrCreateVault();
    const session = vault.session;
    const apiBase = licenseConfig.getLicenseApiBase();

    if (session && apiBase) {
      try {
        const nonce = crypto.randomBytes(16).toString('hex');
        const timestamp = Date.now();
        const popMsg = `keiol-logout:${nonce}:${timestamp}:${deviceId}:${session.licenseToken}`;
        const { signature } = await this._signWithDeviceKey(popMsg);
        await requestJson(`${apiBase}/api/license/logout`, 'POST', {
          token: session.licenseToken,
          deviceId,
          nonce,
          timestamp,
          popSignature: signature
        });
      } catch (_) {}
    }

    vault.session = null;
    this._saveVault(vault, deviceId);
    this.licensed = false;
    this.lastStatusMessage = 'Anda telah keluar dari lisensi.';
    if (this.mainWindow && !this.mainWindow.isDestroyed()) {
      this.mainWindow.webContents.send('app:stop-playback');
    }
    this._notifyRendererStatus({ revoked: true, code: 'LOGOUT' });
    return this.getStatusSync();
  }

  async requestPrivateDownloadTicket(platform = 'desktop') {
    const apiBase = licenseConfig.getLicenseApiBase();
    if (!apiBase) throw new Error('Server Cloudflare belum dikonfigurasi.');
    const vault = await this._loadOrCreateVault();
    if (!vault.session || !vault.session.licenseToken) {
      throw new Error('Lisensi aktif diperlukan untuk mengunduh pembaruan privat.');
    }
    const { deviceId } = await this.getDeviceIdentity();
    const nonce = crypto.randomBytes(16).toString('hex');
    const timestamp = Date.now();
    const popMsg = `keiol-dl:${nonce}:${timestamp}:${deviceId}:${platform}:${vault.session.licenseToken}`;
    const { signature } = await this._signWithDeviceKey(popMsg);

    const { status, data } = await requestJson(`${apiBase}/api/update/download-ticket`, 'POST', {
      token: vault.session.licenseToken,
      deviceId,
      platform,
      nonce,
      timestamp,
      popSignature: signature
    });

    if (status < 200 || status >= 300 || !data?.downloadUrl) {
      throw new Error(data?.error || 'Gagal mendapatkan tiket unduhan privat.');
    }
    return data.downloadUrl;
  }
}

module.exports = new DesktopLicenseService();
