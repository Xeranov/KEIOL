const { app, shell, ipcMain } = require('electron');
const https = require('https');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { spawn } = require('child_process');
const licenseConfig = require('./licenseConfig');
const licenseService = require('./licenseService');

// Try importing electron-updater if available
let autoUpdater = null;
try {
  const updaterModule = require('electron-updater');
  autoUpdater = updaterModule.autoUpdater;
} catch (e) {
  // Will run in standalone/manifest mode
}

class UpdateService {
  constructor() {
    this.mainWindow = null;
    this.repoOwner = 'Xeranov';
    this.repoName = 'KEIOL';
    this.manifestUrl = licenseConfig.getUpdateManifestUrl('desktop');
    this.currentVersion = this.getCurrentVersion();
    this.targetVersion = null;
    this.downloadedVersion = null;
    this.isDownloading = false;
    this.downloadComplete = false;
    this.installerLaunched = false;
    this.cachedManifest = null;
    this.downloadedInstallerPath = null;
    this.currentDownloadReq = null;
    this.startupTimer = null;
    this.periodicCheckTimer = null;
  }

  getCurrentVersion() {
    if (app && app.getVersion) {
      const v = app.getVersion();
      if (v && v !== '0.0.0') return v;
    }
    try {
      const pkgPath = path.join(__dirname, '../../package.json');
      if (fs.existsSync(pkgPath)) {
        const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
        return pkg.version || '1.0.0';
      }
    } catch (e) {}
    return '1.0.0';
  }

  /**
   * Compare two semver strings: v1 vs v2
   * Returns: 1 if v1 > v2, -1 if v1 < v2, 0 if v1 === v2
   */
  compareSemver(v1, v2) {
    if (!v1 || !v2) return 0;
    const clean1 = v1.replace(/^v/, '').trim();
    const clean2 = v2.replace(/^v/, '').trim();
    const p1 = clean1.split('.').map(n => parseInt(n, 10) || 0);
    const p2 = clean2.split('.').map(n => parseInt(n, 10) || 0);

    for (let i = 0; i < Math.max(p1.length, p2.length, 3); i++) {
      const num1 = p1[i] || 0;
      const num2 = p2[i] || 0;
      if (num1 > num2) return 1;
      if (num1 < num2) return -1;
    }
    return 0;
  }

  /**
   * Fetch remote JSON helper
   */
  fetchJson(url, maxRedirects = 5) {
    return new Promise((resolve) => {
      if (maxRedirects <= 0) return resolve(null);
      const client = url.startsWith('http:') ? http : https;
      const options = {
        headers: {
          'User-Agent': 'KEIOL-Update-Checker',
          'Accept': 'application/vnd.github.v3+json, application/json'
        },
        timeout: 8000
      };

      const req = client.get(url, options, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          res.resume();
          let redirectUrl = res.headers.location;
          if (!redirectUrl.startsWith('http')) {
            try {
              redirectUrl = new URL(redirectUrl, new URL(url).origin).href;
            } catch (_) {
              return resolve(null);
            }
          }
          return resolve(this.fetchJson(redirectUrl, maxRedirects - 1));
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          res.resume();
          return resolve(null);
        }
        let data = '';
        res.on('data', (chunk) => { data += chunk; });
        res.on('end', () => {
          try {
            resolve(JSON.parse(data));
          } catch (e) {
            resolve(null);
          }
        });
      });

      req.on('error', () => resolve(null));
      req.on('timeout', () => {
        req.destroy();
        resolve(null);
      });
    });
  }

  fetchRemoteManifest() {
    const dynamicUrl = licenseConfig.getUpdateManifestUrl('desktop') || this.manifestUrl;
    if (!dynamicUrl) return Promise.resolve(null);
    return this.fetchJson(dynamicUrl);
  }

  /**
   * Dynamically resolve direct Windows installer (.exe) download URL
   * Uses authenticated private Cloudflare Worker ticket when configured.
   */
  async resolveInstallerUrl(version) {
    // 1. Direct explicit URL from manifest (or test fixture)
    if (this.cachedManifest && this.cachedManifest.installerUrl) {
      return this.cachedManifest.installerUrl;
    }

    // 2. Private authenticated download ticket via Cloudflare Worker
    if (licenseConfig.getLicenseApiBase() && licenseService.isLicensed()) {
      try {
        return await licenseService.requestPrivateDownloadTicket('desktop');
      } catch (e) {
        console.warn('[UpdateService] Private download ticket failed:', e.message);
        throw e;
      }
    }

    // 3. Fallback when private Cloudflare URL is not configured (local dev/tests)
    return `https://github.com/${this.repoOwner}/${this.repoName}/releases/download/v${version}/KEIOL-Setup-${version}.exe`;
  }

  /**
   * Direct streaming file downloader supporting HTTP 301/302/307 redirects and progress callbacks
   */
  downloadFile(url, targetPath, onProgress, maxRedirects = 6) {
    return new Promise((resolve, reject) => {
      if (maxRedirects <= 0) {
        return reject(new Error('Terlalu banyak pengalihan (too many redirects)'));
      }

      const client = url.startsWith('http:') ? http : https;
      const options = {
        headers: {
          'User-Agent': 'KEIOL-InApp-Updater',
          'Accept': '*/*'
        },
        timeout: 25000
      };

      const req = client.get(url, options, (res) => {
        // Handle Redirects (GitHub releases redirect to AWS S3 objects)
        if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
          res.resume();
          let redirectUrl = res.headers.location;
          if (!redirectUrl.startsWith('http')) {
            const parsed = new URL(url);
            redirectUrl = new URL(redirectUrl, parsed.origin).href;
          }
          return resolve(this.downloadFile(redirectUrl, targetPath, onProgress, maxRedirects - 1));
        }

        if (res.statusCode !== 200 && res.statusCode !== 206) {
          res.resume();
          return reject(new Error(`Server unduhan merespon status ${res.statusCode} (${res.statusMessage || 'Not Found'})`));
        }

        const totalBytes = parseInt(res.headers['content-length'] || '0', 10);
        let downloadedBytes = 0;
        let lastReportedTime = Date.now();
        let lastReportedBytes = 0;

        const fileStream = fs.createWriteStream(targetPath);

        res.on('data', (chunk) => {
          downloadedBytes += chunk.length;
          fileStream.write(chunk);

          const now = Date.now();
          if (now - lastReportedTime >= 150) {
            const timeDeltaSec = (now - lastReportedTime) / 1000;
            const bytesDelta = downloadedBytes - lastReportedBytes;
            const speed = timeDeltaSec > 0 ? Math.round(bytesDelta / timeDeltaSec) : 0;
            lastReportedTime = now;
            lastReportedBytes = downloadedBytes;

            const percent = totalBytes > 0
              ? Math.min(Math.round((downloadedBytes / totalBytes) * 100), 99)
              : 0;

            if (typeof onProgress === 'function') {
              onProgress({
                percent,
                transferred: downloadedBytes,
                total: totalBytes,
                bytesPerSecond: speed
              });
            }
          }
        });

        res.on('end', () => {
          fileStream.end(() => {
            if (typeof onProgress === 'function') {
              onProgress({
                percent: 100,
                transferred: downloadedBytes,
                total: totalBytes || downloadedBytes,
                bytesPerSecond: 0
              });
            }
            resolve({ downloadedBytes, totalBytes });
          });
        });

        res.on('error', (err) => {
          fileStream.destroy();
          try { fs.unlinkSync(targetPath); } catch (e) {}
          reject(err);
        });

        fileStream.on('error', (err) => {
          res.destroy();
          try { fs.unlinkSync(targetPath); } catch (e) {}
          reject(err);
        });
      });

      req.on('error', (err) => {
        try { fs.unlinkSync(targetPath); } catch (e) {}
        reject(err);
      });

      req.on('timeout', () => {
        req.destroy();
        try { fs.unlinkSync(targetPath); } catch (e) {}
        reject(new Error('Koneksi unduhan pembaruan timeout'));
      });

      this.currentDownloadReq = req;
    });
  }

  init(mainWindow) {
    this.mainWindow = mainWindow;

    if (this.startupTimer) {
      clearTimeout(this.startupTimer);
      this.startupTimer = null;
    }
    if (this.periodicCheckTimer) {
      clearInterval(this.periodicCheckTimer);
      this.periodicCheckTimer = null;
    }

    // Check updates on startup with a brief delay so UI has mounted
    this.startupTimer = setTimeout(() => {
      this.checkForUpdates(false);
    }, 2500);
    if (this.startupTimer.unref) this.startupTimer.unref();

    // Periodically check for updates in long-running sessions (every 30 minutes)
    this.periodicCheckTimer = setInterval(() => {
      this.checkForUpdates(false);
    }, 30 * 60 * 1000);
    if (this.periodicCheckTimer.unref) this.periodicCheckTimer.unref();
  }

  async checkForUpdates(manual = false) {
    try {
      const manifest = await this.fetchRemoteManifest();
      if (!manifest) {
        if (manual && this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:check-result', {
            status: 'error',
            message: 'Tidak dapat menghubungi server pembaruan KEIOL Cloudflare. Periksa konfigurasi atau koneksi internet Anda.'
          });
        }
        return;
      }

      this.cachedManifest = manifest;
      const remoteVer = manifest.version || '1.0.0';
      const minSupportedVer = manifest.minSupportedVersion || '1.0.0';

      const hasNewerVersion = this.compareSemver(remoteVer, this.currentVersion) > 0;
      const isBelowMinVersion = this.compareSemver(this.currentVersion, minSupportedVer) < 0;

      // Jika versi saat ini sudah sama atau lebih baru dari rilis remote, jangan tampilkan popup update
      if (!hasNewerVersion) {
        if (manual && this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:check-result', {
            status: 'up-to-date',
            currentVersion: this.currentVersion,
            message: `KEIOL sudah menggunakan versi terbaru (v${this.currentVersion}).`
          });
        }
        return;
      }

      this.targetVersion = remoteVer;

      // Ada versi baru (remoteVer > currentVersion).
      // Wajib jika manifest meminta forceUpdate: true ATAU versi saat ini di bawah minSupportedVersion.
      const isForceUpdate = Boolean(manifest.forceUpdate) || isBelowMinVersion;

      if (isForceUpdate) {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:force-required', {
            currentVersion: this.currentVersion,
            newVersion: remoteVer,
            minSupportedVersion: minSupportedVer,
            forceMessage: manifest.forceUpdateMessage || 'Pembaruan wajib diperlukan untuk memperbaiki masalah kritis pada versi sebelumnya.',
            changelog: manifest.changelog || 'Pembaruan keamanan & stabilitas.',
            downloadUrl: manifest.downloadUrl || `https://github.com/${this.repoOwner}/${this.repoName}/releases/latest`
          });
        }
        // Juga mulai unduh otomatis untuk force update
        this.startDownload().catch(e => console.warn('[UpdateService] Force download error:', e.message));
        return;
      }

      // 1. Jika installer sudah selesai diunduh sebelumnya untuk versi target ini
      if (this.isUpdateReady(remoteVer)) {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:download-complete', {
            version: remoteVer,
            installerPath: this.downloadedInstallerPath,
            external: false
          });
          if (manual) {
            this.mainWindow.webContents.send('update:check-result', {
              status: 'ready-to-install',
              currentVersion: this.currentVersion,
              newVersion: remoteVer,
              message: `Pembaruan v${remoteVer} sudah selesai diunduh dan siap dipasang!`
            });
          }
        }
        return;
      }

      // 2. Jika unduhan sedang berlangsung di latar belakang
      if (this.isDownloading) {
        if (manual && this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:check-result', {
            status: 'downloading',
            currentVersion: this.currentVersion,
            newVersion: remoteVer,
            message: `Pembaruan v${remoteVer} sedang diunduh di latar belakang secara hening...`
          });
        }
        return;
      }

      // 3. Discord-Style Silent Update: Mulai unduh di latar belakang tanpa popup mengganggu
      console.log(`[UpdateService] Pembaruan v${remoteVer} tersedia. Memulai silent download di latar belakang...`);
      this.startDownload().catch(err => {
        console.warn('[UpdateService] Silent background download gagal:', err.message);
      });

      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:available', {
          currentVersion: this.currentVersion,
          newVersion: remoteVer,
          changelog: manifest.changelog || 'Pembaruan versi terbaru KEIOL tersedia.',
          downloadUrl: manifest.downloadUrl || `https://github.com/${this.repoOwner}/${this.repoName}/releases/latest`,
          releaseDate: manifest.releaseDate || '',
          manual: manual,
          silent: !manual // Jika otomatis, mode silent aktif (tanpa modal popup)
        });
      }

      if (manual && this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:check-result', {
          status: 'download-started',
          currentVersion: this.currentVersion,
          newVersion: remoteVer,
          message: `Tersedia pembaruan baru v${remoteVer}! Sedang mengunduh di latar belakang secara hening...`
        });
      }
    } catch (e) {
      if (manual && this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:check-result', {
          status: 'error',
          message: 'Terjadi kesalahan saat memeriksa update: ' + e.message
        });
      }
    }
  }

  /**
   * Start in-app automatic download of the Windows installer
   */
  async startDownload() {
    if (this.isDownloading) {
      return { success: false, message: 'Unduhan pembaruan sedang berlangsung' };
    }
    this.isDownloading = true;
    this.downloadComplete = false;

    const targetVer = this.targetVersion || (this.cachedManifest ? this.cachedManifest.version : 'latest');
    const tempDir = app ? app.getPath('temp') : os.tmpdir();
    const finalInstallerPath = path.join(tempDir, `KEIOL-Setup-${targetVer}.exe`);
    const partInstallerPath = path.join(tempDir, `KEIOL-Setup-${targetVer}.exe.part`);

    try {
      // Notify starting progress
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:download-progress', {
          percent: 0,
          transferred: 0,
          total: 0,
          bytesPerSecond: 0,
          statusText: 'Menghubungkan ke GitHub & mencari paket instalasi...'
        });
      }

      const installerUrl = await this.resolveInstallerUrl(targetVer);
      console.log(`[UpdateService] Mengunduh installer dari: ${installerUrl}`);

      // Perform streaming download with real progress reporting
      await this.downloadFile(installerUrl, partInstallerPath, (progress) => {
        if (this.mainWindow && !this.mainWindow.isDestroyed()) {
          this.mainWindow.webContents.send('update:download-progress', progress);
        }
      });

      // Rename .part to .exe
      if (fs.existsSync(partInstallerPath)) {
        if (fs.existsSync(finalInstallerPath)) {
          try { fs.unlinkSync(finalInstallerPath); } catch (e) {}
        }
        fs.renameSync(partInstallerPath, finalInstallerPath);
      }

      // Verify downloaded installer integrity (must be at least 1MB)
      if (!fs.existsSync(finalInstallerPath) || fs.statSync(finalInstallerPath).size < 1000000) {
        throw new Error('File installer yang diunduh tidak lengkap atau tidak valid.');
      }

      this.downloadedInstallerPath = finalInstallerPath;
      this.downloadedVersion = targetVer;
      this.downloadComplete = true;
      this.isDownloading = false;
      this.installerLaunched = false;

      console.log(`[UpdateService] Installer siap di: ${finalInstallerPath}`);
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:download-complete', {
          version: targetVer,
          installerPath: finalInstallerPath,
          external: false
        });
      }

      return { success: true, installerPath: finalInstallerPath };

    } catch (err) {
      this.isDownloading = false;
      this.downloadComplete = false;
      try { if (fs.existsSync(partInstallerPath)) fs.unlinkSync(partInstallerPath); } catch (e) {}

      console.error('[UpdateService] Gagal mengunduh pembaruan:', err);
      if (this.mainWindow && !this.mainWindow.isDestroyed()) {
        this.mainWindow.webContents.send('update:check-result', {
          status: 'error',
          message: 'Gagal mengunduh pembaruan otomatis: ' + err.message
        });
      }
      throw err;
    }
  }

  isUpdateReady(expectedVersion = null) {
    const versionMatches = !expectedVersion || !this.downloadedVersion || this.downloadedVersion === expectedVersion;
    return Boolean(
      this.downloadComplete &&
      versionMatches &&
      this.downloadedInstallerPath &&
      fs.existsSync(this.downloadedInstallerPath)
    );
  }

  getUpdateInfo() {
    return {
      ready: this.isUpdateReady(),
      isDownloading: this.isDownloading,
      currentVersion: this.currentVersion,
      targetVersion: this.targetVersion || (this.cachedManifest ? this.cachedManifest.version : null),
      installerPath: this.downloadedInstallerPath,
      changelog: this.cachedManifest ? this.cachedManifest.changelog : ''
    };
  }

  installOnQuit() {
    if (this.installerLaunched) return;
    if (this.isUpdateReady()) {
      this.installerLaunched = true;
      console.log('[UpdateService] Menjalankan silent update pada saat aplikasi ditutup:', this.downloadedInstallerPath);
      try {
        const child = spawn(this.downloadedInstallerPath, ['/S', '--updated'], {
          detached: true,
          stdio: 'ignore'
        });
        child.on('error', (err) => {
          console.warn('[UpdateService] Gagal menjalankan installer pada exit:', err.message);
        });
        child.unref();
      } catch (e) {
        console.warn('[UpdateService] Gagal menjalankan installer pada exit:', e);
      }
    }
  }

  /**
   * Execute downloaded installer and restart KEIOL automatically
   */
  installAndRestart() {
    const installerPath = this.downloadedInstallerPath;

    if (installerPath && fs.existsSync(installerPath)) {
      console.log('[UpdateService] Menjalankan installer otomatis:', installerPath);
      this.installerLaunched = true;

      // Launch installer detached
      // /S: silent installation (NSIS) ke folder yang sudah terpasang
      // --updated: flag penanda auto-update
      // --force-run: jalankan kembali KEIOL setelah instalasi selesai
      try {
        const child = spawn(installerPath, ['/S', '--updated', '--force-run'], {
          detached: true,
          stdio: 'ignore'
        });
        child.unref();

        child.on('error', (spawnErr) => {
          console.warn('[UpdateService] Gagal mode silent, mencoba installer interaktif:', spawnErr);
          try {
            const fallbackChild = spawn(installerPath, ['--updated'], {
              detached: true,
              stdio: 'ignore'
            });
            fallbackChild.on('error', () => {
              shell.openPath(installerPath);
            });
            fallbackChild.unref();
          } catch (e) {
            shell.openPath(installerPath);
          }
        });
      } catch (err) {
        console.warn('[UpdateService] Spawn installer gagal, membuka via shell.openPath:', err);
        shell.openPath(installerPath);
      }

      // Tutup instans aplikasi saat ini agar file executable tidak terkunci
      app.isQuitting = true;
      setTimeout(() => {
        app.quit();
      }, 300);
      return { success: true };
    }

    // Fallback jika installer belum tersimpan
    console.warn('[UpdateService] Installer lokal tidak ditemukan, membuka tautan GitHub...');
    if (this.cachedManifest && this.cachedManifest.downloadUrl) {
      shell.openExternal(this.cachedManifest.downloadUrl);
    } else {
      shell.openExternal(`https://github.com/${this.repoOwner}/${this.repoName}/releases/latest`);
    }
    app.isQuitting = true;
    app.quit();
    return { success: false, fallback: 'browser' };
  }
}

module.exports = new UpdateService();
