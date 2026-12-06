/**
 * Idlix Movie & TV Series Streaming Service
 * Connects to Idlix REST API (https://z3.idlixku.com/api)
 * Provides movie/series catalogs, search, detail view, season episodes,
 * per-user session authentication, and HLS stream claim & redeem workflow.
 */

const { execFile } = require('child_process');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { debugLog } = require('./debugLogger');

let electronApp = null;
try {
  electronApp = require('electron').app;
} catch (e) {}

const IDLIX_API_BASE = 'https://z3.idlixku.com/api';
const IDLIX_REFERER = 'https://z3.idlixku.com/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const AUTH_COOKIE_NAMES = new Set([
  'access_token',
  'has_access',
  'refresh_token',
  'has_session',
  'refresh_recovery'
]);

class IdlixService {
  constructor() {
    this.apiBase = IDLIX_API_BASE;
    this.referer = IDLIX_REFERER;
    this.cookiePath = this.getCookiePath();
    this.ensureSessionCookie();
    this.cache = new Map();
    this.activeUnlocks = new Map();
    this.inFlightInitiations = new Map();
    this.inFlightClaims = new Map();
    this.inFlightGets = new Map();
    this.refreshPromise = null;
    this.rateLimitedUntil = 0;
    this._activeRequests = 0;
    this._reqQueue = [];
    this._maxConcurrency = 2;
    this._minSpacingMs = 220;
    this._lastReqAt = 0;
  }

  _enqueueRequest(taskFn) {
    return new Promise((resolve, reject) => {
      this._reqQueue.push({ taskFn, resolve, reject });
      this._drainRequestQueue();
    });
  }

  _drainRequestQueue() {
    while (this._activeRequests < this._maxConcurrency && this._reqQueue.length > 0) {
      const { taskFn, resolve, reject } = this._reqQueue.shift();
      this._activeRequests++;
      Promise.resolve()
        .then(async () => {
          const now = Date.now();
          const waitUntil = Math.max(this.rateLimitedUntil || 0, this._lastReqAt + this._minSpacingMs);
          if (waitUntil > now && (waitUntil - now) < 3000) {
            await new Promise(r => setTimeout(r, waitUntil - now));
          }
          this._lastReqAt = Date.now();
          return await taskFn();
        })
        .then(resolve, reject)
        .finally(() => {
          this._activeRequests = Math.max(0, this._activeRequests - 1);
          this._drainRequestQueue();
        });
    }
  }

  getCookiePath() {
    let dir = os.tmpdir();
    if (electronApp && typeof electronApp.getPath === 'function') {
      try {
        dir = electronApp.getPath('userData');
      } catch {}
    }
    return path.join(dir, 'vidplayer_idlix_cookies.txt');
  }

  ensureSessionCookie() {
    try {
      if (!fs.existsSync(this.cookiePath)) {
        fs.writeFileSync(this.cookiePath, '', 'utf8');
      }
    } catch (e) {
      console.warn('[Idlix] Could not initialize session cookie:', e.message);
    }
  }

  hasStoredAuthSession() {
    try {
      if (!fs.existsSync(this.cookiePath)) return false;
      const raw = fs.readFileSync(this.cookiePath, 'utf8');
      const nowSec = Math.floor(Date.now() / 1000);
      for (const line of raw.split(/\r?\n/)) {
        if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) continue;
        const cols = line.split('\t');
        if (cols.length >= 7 && AUTH_COOKIE_NAMES.has(cols[5]) && cols[6]) {
          const exp = parseInt(cols[4], 10);
          if (!exp || exp > nowSec) {
            return true;
          }
        }
      }
    } catch {}
    return false;
  }

  clearAuthCookies() {
    try {
      if (!fs.existsSync(this.cookiePath)) return;
      const raw = fs.readFileSync(this.cookiePath, 'utf8');
      const filteredLines = raw.split(/\r?\n/).filter(line => {
        if (!line || (line.startsWith('#') && !line.startsWith('#HttpOnly_'))) return true;
        const cols = line.split('\t');
        return cols.length < 6 || !AUTH_COOKIE_NAMES.has(cols[5]);
      });
      const cleaned = filteredLines.join('\n');
      if (cleaned !== raw) {
        fs.writeFileSync(this.cookiePath, cleaned, 'utf8');
      }
    } catch (e) {
      console.warn('[Idlix] Could not clear auth cookies:', e.message);
    }
  }

  /**
   * Execute request via curl.exe to preserve TLS fingerprint and handle session cookies.
   */
  request(endpoint, { method = 'GET', body = null, useCookies = true, timeoutMs = 20000, headers = {}, _isRetry = false } = {}) {
    if (this.rateLimitedUntil > Date.now() && !endpoint.includes('/auth/')) {
      const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntil - Date.now()) / 1000));
      return Promise.reject(new Error(`Idlix sedang membatasi permintaan (429 Too Many Requests). Coba lagi dalam ${waitSec} detik.`));
    }

    const isDedupableGet = method === 'GET' && !_isRetry && !endpoint.includes('/auth/');
    const dedupKey = isDedupableGet ? `${endpoint}|${useCookies ? 'c' : 'n'}` : null;
    if (dedupKey && this.inFlightGets.has(dedupKey)) {
      return this.inFlightGets.get(dedupKey);
    }

    const runPromise = this._enqueueRequest(() => new Promise((resolve, reject) => {
      if (this.rateLimitedUntil > Date.now() && !endpoint.includes('/auth/')) {
        const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntil - Date.now()) / 1000));
        return reject(new Error(`Idlix sedang membatasi permintaan (429 Too Many Requests). Coba lagi dalam ${waitSec} detik.`));
      }

      const url = endpoint.startsWith('http') ? endpoint : `${this.apiBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
      const args = [
        '-sS',
        '-L',
        '--post301',
        '--post302',
        '--post303',
        '-m', String(Math.ceil(timeoutMs / 1000)),
        '-A', USER_AGENT,
        '-H', `Referer: ${this.referer}`,
        '-H', `Origin: ${this.referer.replace(/\/+$/, '')}`,
        '-H', 'Accept: application/json, text/plain, */*',
        '-H', 'Accept-Language: id,en-US;q=0.9,en;q=0.8'
      ];

      for (const [key, val] of Object.entries(headers || {})) {
        if (val !== undefined && val !== null) {
          args.push('-H', `${key}: ${val}`);
        }
      }

      if (endpoint.startsWith('/auth/') || endpoint.includes('/api/auth/')) {
        args.push('-H', 'X-Client-Version: 1.9.1');
      }

      if (useCookies) {
        args.push('-c', this.cookiePath);
        args.push('-b', this.cookiePath);
      }

      const payloadStr = (method === 'POST' && body)
        ? (typeof body === 'string' ? body : JSON.stringify(body))
        : null;

      if (method === 'POST') {
        args.push('-X', 'POST');
        args.push('-H', 'Content-Type: application/json');
        if (payloadStr !== null) {
          args.push('--data-binary', '@-');
        }
      }

      args.push('-w', '\n__HTTP_STATUS__:%{http_code}');
      args.push(url);

      const startedAt = Date.now();
      debugLog('Idlix', `-> ${method} ${url} (cookies=${useCookies})`);

      const child = execFile('curl.exe', args, { maxBuffer: 10 * 1024 * 1024 }, async (err, stdout, stderr) => {
        const elapsedMs = Date.now() - startedAt;
        if (err) {
          const detail = (stderr && stderr.trim()) ? stderr.trim() : err.message;
          debugLog('Idlix', `<- ERR ${method} ${url} (${elapsedMs}ms): ${detail}`);
          return reject(new Error(`Idlix request failed (${url}): ${detail}`));
        }

        let rawBody = stdout || '';
        let statusCode = 0;
        const markerIdx = rawBody.lastIndexOf('\n__HTTP_STATUS__:');
        if (markerIdx !== -1) {
          statusCode = parseInt(rawBody.slice(markerIdx + '\n__HTTP_STATUS__:'.length).trim(), 10) || 0;
          rawBody = rawBody.slice(0, markerIdx);
        }

        if (statusCode === 429) {
          this.rateLimitedUntil = Date.now() + 30000;
          debugLog('Idlix', `<- HTTP 429 ${url} (${elapsedMs}ms) - cooldown 30s`);
          return reject(new Error('Idlix sedang membatasi permintaan (429 Too Many Requests). Harap tunggu sebentar.'));
        }

        try {
          const json = JSON.parse(rawBody);
          debugLog('Idlix', `<- HTTP ${statusCode || 200} ${url} (${elapsedMs}ms)`, json);
          if (
            json &&
            json.error === 'Access token required' &&
            !_isRetry &&
            useCookies &&
            !endpoint.includes('/auth/') &&
            this.hasStoredAuthSession()
          ) {
            try {
              debugLog('Idlix', `Access token expired on ${endpoint}, attempting /auth/refresh`);
              const refreshed = await this.refreshSession();
              if (refreshed) {
                const retried = await this.request(endpoint, {
                  method,
                  body,
                  useCookies,
                  timeoutMs,
                  headers,
                  _isRetry: true
                });
                return resolve(retried);
              }
            } catch {}
          }
          resolve(json);
        } catch (parseErr) {
          debugLog('Idlix', `<- HTTP ${statusCode || 'unknown'} non-JSON ${url} (${elapsedMs}ms): ${rawBody.slice(0, 120)}`);
          if (rawBody.includes('429 Too Many Requests') || rawBody.includes('Too Many Requests')) {
            this.rateLimitedUntil = Date.now() + 30000;
            return reject(new Error('Idlix sedang membatasi permintaan (429 Too Many Requests). Harap tunggu sebentar.'));
          }
          if (statusCode === 403 || rawBody.includes('403 Forbidden')) {
            return reject(new Error('Akses ke Idlix ditolak (403 Forbidden).'));
          }
          reject(new Error(`Failed to parse Idlix response: ${rawBody.slice(0, 150)}`));
        }
      });

      if (child.stdin) {
        if (payloadStr !== null) {
          child.stdin.write(payloadStr, 'utf8');
        }
        child.stdin.end();
      }
    }));

    if (dedupKey) {
      this.inFlightGets.set(dedupKey, runPromise);
      runPromise.finally(() => {
        if (this.inFlightGets.get(dedupKey) === runPromise) {
          this.inFlightGets.delete(dedupKey);
        }
      }).catch(() => {});
    }
    return runPromise;
  }

  /**
   * Fetch movies catalog with optional pagination and filters.
   */
  async getMovies({ page = 1, limit = 24, genre = '', country = '', year = '', quality = '', sort = '' } = {}) {
    const params = new URLSearchParams();
    if (page) params.set('page', String(page));
    if (limit) params.set('limit', String(limit));
    if (genre) params.set('genre', genre);
    if (country) params.set('country', country);
    if (year) params.set('year', String(year));
    if (quality) params.set('quality', quality);
    if (sort) params.set('sort', sort);

    const query = params.toString();
    const endpoint = `/movies${query ? '?' + query : ''}`;
    const cacheKey = `movies_${endpoint}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.timestamp && (Date.now() - cached.timestamp < 5 * 60 * 1000)) {
      return cached.data;
    }
    const data = await this.request(endpoint);
    if (data && Array.isArray(data.data)) {
      this.cache.set(cacheKey, { timestamp: Date.now(), data });
    }
    return data;
  }

  /**
   * Fetch TV series catalog with optional pagination and filters.
   */
  async getSeries({ page = 1, limit = 24, genre = '', country = '', year = '', sort = '' } = {}) {
    const params = new URLSearchParams();
    if (page) params.set('page', String(page));
    if (limit) params.set('limit', String(limit));
    if (genre) params.set('genre', genre);
    if (country) params.set('country', country);
    if (year) params.set('year', String(year));
    if (sort) params.set('sort', sort);

    const query = params.toString();
    const endpoint = `/series${query ? '?' + query : ''}`;
    const cacheKey = `series_${endpoint}`;
    const cached = this.cache.get(cacheKey);
    if (cached && cached.timestamp && (Date.now() - cached.timestamp < 5 * 60 * 1000)) {
      return cached.data;
    }
    const data = await this.request(endpoint);
    if (data && Array.isArray(data.data)) {
      this.cache.set(cacheKey, { timestamp: Date.now(), data });
    }
    return data;
  }

  /**
   * Fetch movie detail by slug.
   */
  async getMovieDetail(slug) {
    if (!slug) throw new Error('Movie slug is required');
    return await this.request(`/movies/${encodeURIComponent(slug)}`);
  }

  /**
   * Fetch series detail by slug (including seasons overview).
   */
  async getSeriesDetail(slug) {
    if (!slug) throw new Error('Series slug is required');
    return await this.request(`/series/${encodeURIComponent(slug)}`);
  }

  /**
   * Fetch episodes for a specific season of a TV series.
   */
  async getSeasonEpisodes(slug, seasonNumber = 1) {
    if (!slug) throw new Error('Series slug is required');
    return await this.request(`/series/${encodeURIComponent(slug)}/season/${seasonNumber}`);
  }

  /**
   * Search movies and series.
   */
  async search(query, type = '') {
    if (!query || !query.trim()) return { results: [], total: 0 };
    const params = new URLSearchParams({ q: query.trim() });
    if (type) params.set('type', type);
    return await this.request(`/search?${params.toString()}`);
  }

  /**
   * Get filter options (genres, countries, years, qualities).
   */
  async getFilterOptions(type = 'movies') {
    const target = type === 'series' ? 'series' : 'movies';
    const cacheKey = `filters_${target}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }
    const data = await this.request(`/${target}/filter-options`);
    this.cache.set(cacheKey, data);
    return data;
  }

  /**
   * Get trending & popular items from Idlix browse catalog.
   */
  async getTrending({ page = 1, limit = 30 } = {}) {
    const cacheKey = `trending_content_${page}_${limit}`;
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      if (Date.now() - cached.timestamp < 10 * 60 * 1000) {
        return cached.data;
      }
    }
    try {
      const data = await this.request(`/browse?sort=popular&page=${page}&limit=${limit}`);
      if (data && Array.isArray(data.data) && data.data.length > 0) {
        this.cache.set(cacheKey, { timestamp: Date.now(), data });
        return data;
      }
      throw new Error('No browse popular data');
    } catch (browseErr) {
      if (this.rateLimitedUntil > Date.now() || (browseErr?.message && browseErr.message.includes('429'))) {
        throw browseErr;
      }
      try {
        const [popMovies, popSeries] = await Promise.all([
          this.getMovies({ page: 1, limit: Math.ceil(limit / 2), sort: 'views' }),
          this.getSeries({ page: 1, limit: Math.floor(limit / 2), sort: 'views' })
        ]);
        const combined = [
          ...(popMovies.data || []).map(m => ({ ...m, contentType: 'movie' })),
          ...(popSeries.data || []).map(s => ({ ...s, contentType: 'tv_series' }))
        ];
        const result = { data: combined, pagination: { page, limit, total: combined.length } };
        this.cache.set(cacheKey, { timestamp: Date.now(), data: result });
        return result;
      } catch (fallbackErr) {
        if (this.rateLimitedUntil > Date.now() || (fallbackErr?.message && fallbackErr.message.includes('429'))) {
          throw fallbackErr;
        }
        return await this.getMovies({ page: 1, limit, sort: 'views' });
      }
    }
  }

  /**
   * Step 1: Initiate streaming session and receive gateToken with unlockAt timestamp.
   */
  async initiateStreamSession(contentType, contentId) {
    if (!contentType || !contentId) {
      throw new Error('contentType and contentId are required');
    }
    const cacheKey = `${contentType}:${contentId}`;
    const existing = this.activeUnlocks.get(cacheKey);
    if (existing && Date.now() < existing.expireTime) {
      return existing.data;
    }

    if (this.inFlightInitiations.has(cacheKey)) {
      return await this.inFlightInitiations.get(cacheKey);
    }

    const initPromise = (async () => {
      try {
        if (contentType === 'movie') {
          try {
            this.request('/views/track', {
              method: 'POST',
              body: { contentType, contentId }
            }).catch(() => {});
          } catch {}
        }

        const isAuth = this.hasStoredAuthSession();
        const guestHeaders = { 'x-web-delivery-viewer': 'guest' };
        let playInfo = await this.request(`/watch/play-info/${contentType}/${contentId}`, {
          timeoutMs: 20000,
          headers: isAuth ? {} : guestHeaders
        });

        if (playInfo && playInfo.error === 'Access token required' && !playInfo.gateToken) {
          this.clearAuthCookies();
          playInfo = await this.request(`/watch/play-info/${contentType}/${contentId}`, {
            useCookies: false,
            timeoutMs: 20000,
            headers: guestHeaders
          });
        }
        if (!playInfo || (!playInfo.gateToken && playInfo.error)) {
          throw new Error((playInfo && playInfo.error) || 'Gagal memulai sesi streaming');
        }

        const unlockAt = playInfo.unlockAt || (Date.now() + 15000);
        const serverNow = playInfo.serverNow || Date.now();
        const waitMs = Math.max(0, unlockAt - serverNow);

        const sessionData = {
          contentType,
          contentId,
          gateToken: playInfo.gateToken,
          unlockAt,
          serverNow,
          waitMs,
          maxHeight: playInfo.maxHeight || 720,
          countdownSec: playInfo.countdownSec || 7,
          viewerTier: playInfo.viewerTier || (isAuth ? 'free' : 'guest'),
          verification: playInfo.verification || null,
          startedAt: Date.now()
        };

        this.activeUnlocks.set(cacheKey, {
          data: sessionData,
          expireTime: Date.now() + 5 * 60 * 1000
        });

        return sessionData;
      } finally {
        this.inFlightInitiations.delete(cacheKey);
      }
    })();

    this.inFlightInitiations.set(cacheKey, initPromise);
    return await initPromise;
  }

  /**
   * Step 2: Claim unlocked session and redeem full HLS streaming playlist and subtitles.
   */
  async claimAndRedeemStream(gateToken, unlockAt = null, verificationToken = null) {
    if (!gateToken) throw new Error('gateToken is required');

    if (this.inFlightClaims.has(gateToken)) {
      return await this.inFlightClaims.get(gateToken);
    }

    const claimPromise = (async () => {
      try {
        if (unlockAt && Date.now() < unlockAt) {
          const remainingMs = Math.max(0, unlockAt - Date.now()) + 350;
          await new Promise(resolve => setTimeout(resolve, remainingMs));
        }

        const claimBody = { gateToken };
        if (verificationToken) {
          claimBody.verificationToken = verificationToken;
        }

        let claimData = await this.request('/watch/session/claim', {
          method: 'POST',
          body: claimBody,
          timeoutMs: 20000
        });

        let pendingAttempts = 0;
        while (claimData && claimData.kind === 'pending' && pendingAttempts < 5) {
          pendingAttempts++;
          const extraWait = Math.max(300, (claimData.remainingMs || 1000) + 350);
          await new Promise(resolve => setTimeout(resolve, extraWait));
          claimData = await this.request('/watch/session/claim', {
            method: 'POST',
            body: claimBody,
            timeoutMs: 20000
          });
        }

        if (!claimData || claimData.kind !== 'pentos' || !claimData.claim || !claimData.redeemUrl) {
          const errMsg = claimData?.error || 'Gagal klaim sesi streaming dari penyedia.';
          if (errMsg.includes('Playback verification required') || errMsg.includes('verification')) {
            throw new Error('Playback verification required: Server streaming mewajibkan verifikasi Cloudflare Turnstile pada sesi pemutaran guest.');
          }
          throw new Error(errMsg);
        }

        const isInternalRedeem = !claimData.redeemUrl.startsWith('http') || claimData.redeemUrl.includes('idlixku.com');
        const redeemData = await this.request(claimData.redeemUrl, {
          method: 'POST',
          body: {
            claim: claimData.claim,
            mode: 'browser'
          },
          useCookies: isInternalRedeem,
          timeoutMs: 20000
        });

        if (!redeemData || redeemData.code !== 'ok' || !redeemData.url) {
          const errMsg = redeemData?.error || redeemData?.message || 'Gagal redeem master playlist streaming dari CDN.';
          throw new Error(errMsg);
        }

        return {
          code: 'ok',
          streamUrl: redeemData.url,
          subtitles: Array.isArray(redeemData.subtitles) ? redeemData.subtitles.map(s => ({
            label: s.label || s.lang || 'Subtitle',
            srclang: s.lang || s.srclang || 'id',
            src: s.path || s.src || '',
            path: s.path || s.src || '',
            lang: s.lang || s.srclang || 'id'
          })) : [],
          durationSec: claimData.durationSec || 0,
          title: claimData.title || '',
          maxHeight: claimData.maxHeight || 720,
          qualityLadder: claimData.qualityLadder || [720],
          videoId: claimData.videoId || ''
        };
      } finally {
        this.inFlightClaims.delete(gateToken);
      }
    })();

    this.inFlightClaims.set(gateToken, claimPromise);
    return await claimPromise;
  }

  /**
   * Combined convenience helper: Initiates, waits if necessary, claims, and redeems.
   */
  async getStreamDirect(contentType, contentId, onCountdown = null) {
    const session = await this.initiateStreamSession(contentType, contentId);
    const targetUnlock = session.unlockAt;

    if (Date.now() < targetUnlock) {
      let remaining = Math.ceil((targetUnlock - Date.now()) / 1000);
      if (typeof onCountdown === 'function') onCountdown(remaining);

      while (Date.now() < targetUnlock) {
        await new Promise(r => setTimeout(r, 500));
        remaining = Math.max(0, Math.ceil((targetUnlock - Date.now()) / 1000));
        if (typeof onCountdown === 'function') onCountdown(remaining);
      }
    }

    return await this.claimAndRedeemStream(session.gateToken, targetUnlock);
  }

  /**
   * Renew streaming session and acquire a fresh HLS stream token.
   */
  async renewStreamSession(contentType, contentId) {
    if (!contentType || !contentId) {
      throw new Error('contentType and contentId are required for token renewal');
    }
    const cacheKey = `${contentType}:${contentId}`;
    this.activeUnlocks.delete(cacheKey);
    return await this.getStreamDirect(contentType, contentId);
  }

  /**
   * Refresh existing user session using stored refresh_token before requiring a new login.
   */
  async refreshSession() {
    if (!this.hasStoredAuthSession()) {
      return null;
    }
    if (this.refreshPromise) {
      return await this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        this.ensureSessionCookie();
        const res = await this.request('/auth/refresh?bootstrap=0', { method: 'POST' });
        const user = res?.user || res;
        if (user && !user.error && (user.id || user.username || user.email)) {
          return res;
        }
        this.clearAuthCookies();
        return null;
      } catch (err) {
        console.warn('[Idlix] Session refresh notice:', err.message);
        if (err.message.includes('401') || err.message.includes('403') || err.message.includes('Forbidden')) {
          this.clearAuthCookies();
        }
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return await this.refreshPromise;
  }

  /**
   * Sign into a personal user account stored locally in userData cookies.
   */
  async login(identifier, password, replaceExistingSessions = false) {
    if (!identifier || !password) {
      throw new Error('Username/email dan password harus diisi');
    }
    const normalizedIdentifier = String(identifier).trim().replace(/^@+/, '');
    const loginBody = {
      identifier: normalizedIdentifier,
      password: String(password),
      ...(replaceExistingSessions ? { replaceExistingSessions: true } : {})
    };
    const res = await this.request('/auth/login', {
      method: 'POST',
      body: loginBody
    });
    if (res && res.error) {
      if (res.code === 'AUTH_DEVICE_LIMIT_REACHED') {
        throw new Error(`Batas perangkat aktif tercapai (${res.currentCount || ''}/${res.limit || ''}). Keluar dari sesi perangkat lain atau reset sesi di web.`);
      }
      throw new Error(res.error);
    }
    this.cache.clear();
    this.activeUnlocks.clear();
    const user = await this.getCurrentUser();
    if (!user) {
      throw new Error('Login tidak menghasilkan sesi akun yang valid.');
    }
    return { success: true, user };
  }

  /**
   * Sign out from personal account and clear local auth session cookies.
   */
  async logout() {
    try {
      if (this.hasStoredAuthSession()) {
        await this.request('/auth/logout', { method: 'POST' }).catch(() => {});
      }
    } catch {}
    this.clearAuthCookies();
    this.cache.clear();
    this.activeUnlocks.clear();
    return { success: true };
  }

  /**
   * Return currently signed-in user profile, or null when in guest mode.
   */
  async getCurrentUser() {
    if (!this.hasStoredAuthSession()) {
      return null;
    }
    try {
      const res = await this.request('/auth/me');
      if (res && res.error === 'Access token required') {
        const refreshed = await this.refreshSession();
        if (!refreshed) return null;
        const retryRes = await this.request('/auth/me');
        const retryUser = retryRes?.user || retryRes;
        if (retryUser && !retryUser.error && (retryUser.id || retryUser.username || retryUser.email)) {
          return retryUser;
        }
        return null;
      }
      const user = res?.user || res;
      if (user && !user.error && (user.id || user.username || user.email)) {
        return user;
      }
    } catch {}
    return null;
  }
}

module.exports = new IdlixService();
