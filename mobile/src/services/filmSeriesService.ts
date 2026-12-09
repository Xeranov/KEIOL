/**
 * Film & Series Streaming Service (Backup Source: Idlix)
 * Provides catalog browsing, trending items, search, season & episode listings,
 * per-user session authentication (with guest fallback), rate-limit safety,
 * and multi-step HLS stream claim and token auto-renewal workflow.
 */

import httpClient from './httpClient';
import {
  FilmSeriesCatalogItem,
  FilmSeriesDetail,
  StreamSessionData,
  RedeemStreamResult,
  SubtitleTrack,
  FilterOptions,
} from '../types';

const API_BASE = 'https://z3.idlixku.com/api';
const REFERER = 'https://z3.idlixku.com/';

const AUTH_COOKIE_NAMES = [
  'access_token',
  'has_access',
  'refresh_token',
  'has_session',
  'refresh_recovery',
];

export interface CatalogFilterParams {
  page?: number;
  limit?: number;
  genre?: string;
  country?: string;
  year?: string | number;
  quality?: string;
  sort?: string;
}

class FilmSeriesService {
  private apiBase = API_BASE;
  private referer = REFERER;
  private cache = new Map<string, any>();
  private activeUnlocks = new Map<
    string,
    { data: StreamSessionData; expireTime: number }
  >();
  private inFlightInitiations = new Map<string, Promise<StreamSessionData>>();
  private inFlightClaims = new Map<string, Promise<RedeemStreamResult>>();
  private inFlightGets = new Map<string, Promise<any>>();
  private refreshPromise: Promise<any> | null = null;
  private rateLimitedUntil = 0;

  private activeRequests = 0;
  private reqQueue: Array<{
    taskFn: () => Promise<any>;
    resolve: (v: any) => void;
    reject: (e: any) => void;
  }> = [];
  private readonly maxConcurrency = 2;
  private readonly minSpacingMs = 220;
  private lastReqAt = 0;

  private enqueueRequest<T>(taskFn: () => Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
      this.reqQueue.push({ taskFn, resolve, reject });
      this.drainRequestQueue();
    });
  }

  private drainRequestQueue(): void {
    while (this.activeRequests < this.maxConcurrency && this.reqQueue.length > 0) {
      const item = this.reqQueue.shift()!;
      this.activeRequests++;
      Promise.resolve()
        .then(async () => {
          const now = Date.now();
          const waitUntil = Math.max(
            this.rateLimitedUntil || 0,
            this.lastReqAt + this.minSpacingMs,
          );
          if (waitUntil > now && waitUntil - now < 3000) {
            await new Promise((r) => setTimeout(r, waitUntil - now));
          }
          this.lastReqAt = Date.now();
          return await item.taskFn();
        })
        .then(item.resolve, item.reject)
        .finally(() => {
          this.activeRequests = Math.max(0, this.activeRequests - 1);
          this.drainRequestQueue();
        });
    }
  }

  public hasStoredAuthSession(): boolean {
    return AUTH_COOKIE_NAMES.some((name) => {
      const val = httpClient.getCookie(name);
      return Boolean(val && val.trim().length > 0);
    });
  }

  public clearAuthCookies(): void {
    AUTH_COOKIE_NAMES.forEach((name) => httpClient.deleteCookie(name));
  }

  private async request<T = any>(
    endpoint: string,
    options: {
      method?: 'GET' | 'POST';
      body?: any;
      timeoutMs?: number;
      useCookies?: boolean;
      headers?: Record<string, string>;
      _isRetry?: boolean;
    } = {},
  ): Promise<T> {
    if (this.rateLimitedUntil > Date.now() && !endpoint.includes('/auth/')) {
      const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntil - Date.now()) / 1000));
      throw new Error(
        `Server sedang membatasi permintaan (429 Too Many Requests). Coba lagi dalam ${waitSec} detik.`,
      );
    }

    const method = options.method || 'GET';
    const isAuthEndpoint = endpoint.startsWith('/auth/') || endpoint.includes('/api/auth/');
    const isWatchOrAuth = endpoint.includes('/watch/') || isAuthEndpoint;
    const useCookies =
      options.useCookies !== undefined
        ? options.useCookies
        : isWatchOrAuth && (isAuthEndpoint || this.hasStoredAuthSession());

    const isDedupableGet = method === 'GET' && !options._isRetry && !endpoint.includes('/auth/');
    const dedupKey = isDedupableGet ? `${endpoint}|${useCookies ? 'c' : 'n'}` : null;
    if (dedupKey && this.inFlightGets.has(dedupKey)) {
      return this.inFlightGets.get(dedupKey)!;
    }

    const url = endpoint.startsWith('http')
      ? endpoint
      : `${this.apiBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    const timeout = options.timeoutMs || 18000;

    const runPromise = this.enqueueRequest(async () => {
      if (this.rateLimitedUntil > Date.now() && !endpoint.includes('/auth/')) {
        const waitSec = Math.max(1, Math.ceil((this.rateLimitedUntil - Date.now()) / 1000));
        throw new Error(
          `Server sedang membatasi permintaan (429 Too Many Requests). Coba lagi dalam ${waitSec} detik.`,
        );
      }

      const headers: Record<string, string> = {
        Referer: this.referer,
        Origin: this.referer.replace(/\/+$/, ''),
        Accept: 'application/json, text/plain, */*',
        ...(options.headers || {}),
      };
      if (isAuthEndpoint) {
        headers['X-Client-Version'] = '1.9.1';
      }

      const rawResp = await httpClient.request<T>(url, {
        method,
        data: options.body,
        headers,
        timeout,
        useCookies,
        responseType: 'json',
      });

      if (rawResp.status === 429) {
        this.rateLimitedUntil = Date.now() + 30000;
        throw new Error(
          'Server sedang membatasi permintaan (429 Too Many Requests). Harap tunggu sebentar.',
        );
      }

      const res = rawResp.data as any;
      const errLower = (res?.error || '').toLowerCase();
      const isTokenError =
        res?.error === 'Access token required' ||
        errLower.includes('access token required');

      if (
        isTokenError &&
        !options._isRetry &&
        useCookies &&
        !endpoint.includes('/auth/') &&
        this.hasStoredAuthSession()
      ) {
        try {
          const refreshed = await this.refreshSession();
          if (refreshed) {
            return await this.request<T>(endpoint, {
              ...options,
              _isRetry: true,
            });
          }
        } catch (_) {}
      }

      return res as T;
    });

    if (dedupKey) {
      this.inFlightGets.set(dedupKey, runPromise);
      runPromise
        .finally(() => {
          if (this.inFlightGets.get(dedupKey) === runPromise) {
            this.inFlightGets.delete(dedupKey);
          }
        })
        .catch(() => {});
    }

    return runPromise;
  }

  // -------------------------------------------------------------
  // 1. Per-User Session & Authentication
  // -------------------------------------------------------------

  public async getCurrentUser(): Promise<any> {
    if (!this.hasStoredAuthSession()) {
      return null;
    }
    try {
      const res = await this.request('/auth/me');
      if (res && res.error === 'Access token required') {
        const refreshed = await this.refreshSession();
        if (!refreshed) return null;
        const retryRes = await this.request('/auth/me', { _isRetry: true });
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
    } catch (_) {}
    return null;
  }

  public async refreshSession(): Promise<any> {
    if (!this.hasStoredAuthSession()) {
      return null;
    }
    if (this.refreshPromise) {
      return await this.refreshPromise;
    }

    this.refreshPromise = (async () => {
      try {
        const res = await this.request('/auth/refresh?bootstrap=0', {
          method: 'POST',
          useCookies: true,
        });
        const user = res?.user || res;
        if (user && !user.error && (user.id || user.username || user.email)) {
          return res;
        }
        this.clearAuthCookies();
        return null;
      } catch (err: any) {
        const msg = String(err?.message || '');
        if (msg.includes('401') || msg.includes('403') || msg.includes('Forbidden')) {
          this.clearAuthCookies();
        }
        return null;
      } finally {
        this.refreshPromise = null;
      }
    })();

    return await this.refreshPromise;
  }

  public async login(
    identifier: string,
    password: string,
    replaceExistingSessions = false,
  ): Promise<{ success: boolean; user?: any; error?: string }> {
    if (!identifier || !password) {
      throw new Error('Username/email dan password harus diisi');
    }
    const normalizedIdentifier = String(identifier).trim().replace(/^@+/, '');
    const loginBody: Record<string, any> = {
      identifier: normalizedIdentifier,
      password: String(password),
    };
    if (replaceExistingSessions) {
      loginBody.replaceExistingSessions = true;
    }

    const res = await this.request('/auth/login', {
      method: 'POST',
      body: loginBody,
      useCookies: true,
    });
    if (res && res.error) {
      if (res.code === 'AUTH_DEVICE_LIMIT_REACHED') {
        throw new Error(
          `Batas perangkat aktif tercapai (${res.currentCount || ''}/${res.limit || ''}). Keluar dari sesi perangkat lain atau reset sesi di web.`,
        );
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

  public async logout(): Promise<{ success: boolean }> {
    try {
      if (this.hasStoredAuthSession()) {
        await this.request('/auth/logout', { method: 'POST', useCookies: true }).catch(() => {});
      }
    } catch (_) {}
    this.clearAuthCookies();
    this.cache.clear();
    this.activeUnlocks.clear();
    return { success: true };
  }

  public closeActiveSessions(): void {
    this.activeUnlocks.clear();
  }

  // -------------------------------------------------------------
  // 2. Catalogs & Listings
  // -------------------------------------------------------------

  public async getMovies(
    params: CatalogFilterParams = {},
  ): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.genre) query.set('genre', params.genre);
    if (params.country) query.set('country', params.country);
    if (params.year) query.set('year', String(params.year));
    if (params.quality) query.set('quality', params.quality);
    if (params.sort) query.set('sort', params.sort);

    const qs = query.toString();
    const endpoint = `/movies${qs ? '?' + qs : ''}`;
    const cacheKey = `movies_${endpoint}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) {
      return cached.data;
    }
    const data = await this.request(endpoint);
    if (data && Array.isArray(data.data)) {
      this.cache.set(cacheKey, { timestamp: Date.now(), data });
    }
    return data;
  }

  public async getSeries(
    params: CatalogFilterParams = {},
  ): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.genre) query.set('genre', params.genre);
    if (params.country) query.set('country', params.country);
    if (params.year) query.set('year', String(params.year));
    if (params.sort) query.set('sort', params.sort);

    const qs = query.toString();
    const endpoint = `/series${qs ? '?' + qs : ''}`;
    const cacheKey = `series_${endpoint}`;
    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 5 * 60 * 1000) {
      return cached.data;
    }
    const data = await this.request(endpoint);
    if (data && Array.isArray(data.data)) {
      this.cache.set(cacheKey, { timestamp: Date.now(), data });
    }
    return data;
  }

  public async getTrending(
    params: { page?: number; limit?: number } = {},
  ): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const page = params.page || 1;
    const limit = params.limit || 24;
    const cacheKey = `trending_${page}_${limit}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 10 * 60 * 1000) {
      return cached.data;
    }

    try {
      const res = await this.request<any>(
        `/browse?sort=popular&page=${page}&limit=${limit}`,
      );
      if (res && Array.isArray(res.data) && res.data.length > 0) {
        this.cache.set(cacheKey, { timestamp: Date.now(), data: res });
        return res;
      }
      throw new Error('No browse popular data');
    } catch (err: any) {
      if (this.rateLimitedUntil > Date.now() || String(err?.message || '').includes('429')) {
        throw err;
      }
      const [moviesRes, seriesRes] = await Promise.allSettled([
        this.getMovies({ page: 1, limit: Math.ceil(limit / 2), sort: 'views' }),
        this.getSeries({
          page: 1,
          limit: Math.floor(limit / 2),
          sort: 'views',
        }),
      ]);

      const mData =
        moviesRes.status === 'fulfilled' ? moviesRes.value.data || [] : [];
      const sData =
        seriesRes.status === 'fulfilled' ? seriesRes.value.data || [] : [];

      const combined: FilmSeriesCatalogItem[] = [
        ...mData.map((m) => ({ ...m, contentType: 'movie' as const })),
        ...sData.map((s) => ({ ...s, contentType: 'tv_series' as const })),
      ];

      const result = {
        data: combined,
        pagination: { page, limit, total: combined.length },
      };
      this.cache.set(cacheKey, { timestamp: Date.now(), data: result });
      return result;
    }
  }

  public async search(
    query: string,
    type: string = '',
  ): Promise<{ results: FilmSeriesCatalogItem[]; total: number }> {
    if (!query || !query.trim()) return { results: [], total: 0 };
    const params = new URLSearchParams({ q: query.trim() });
    if (type) params.set('type', type);
    return await this.request(`/search?${params.toString()}`);
  }

  // -------------------------------------------------------------
  // 3. Details & Season Episodes
  // -------------------------------------------------------------

  public async getMovieDetail(slug: string): Promise<FilmSeriesDetail> {
    if (!slug) throw new Error('Movie slug harus diisi');
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, '')
        .replace(/\/+$/, ''),
    );
    const det = await this.request<FilmSeriesDetail>(`/movies/${clean}`);
    return {
      ...det,
      webUrl: `${this.referer}movies/${clean}`,
      source: 'idlix',
    };
  }

  public async getSeriesDetail(slug: string): Promise<FilmSeriesDetail> {
    if (!slug) throw new Error('Series slug harus diisi');
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, '')
        .replace(/\/+$/, ''),
    );
    const det = await this.request<FilmSeriesDetail>(`/series/${clean}`);
    return {
      ...det,
      webUrl: `${this.referer}series/${clean}`,
      source: 'idlix',
    };
  }

  public async getSeasonEpisodes(
    slug: string,
    seasonNumber = 1,
  ): Promise<{ episodes: any[]; season?: any }> {
    if (!slug) throw new Error('Series slug harus diisi');
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, '')
        .replace(/\/+$/, ''),
    );
    return await this.request(`/series/${clean}/season/${seasonNumber}`);
  }

  public async getFilterOptions(
    type: 'movies' | 'series' = 'movies',
  ): Promise<FilterOptions> {
    const target = type === 'series' ? 'series' : 'movies';
    const cacheKey = `filters_${target}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey);
    }
    const data = await this.request<any>(`/${target}/filter-options`);
    this.cache.set(cacheKey, data);
    return data;
  }

  // -------------------------------------------------------------
  // 4. Stream Unlock, Claim & Redeem Workflow
  // -------------------------------------------------------------

  public async initiateStreamSession(
    contentType: 'movie' | 'tv_series' | 'episode' | string,
    contentId: string,
  ): Promise<StreamSessionData> {
    if (!contentType || !contentId) {
      throw new Error('contentType dan contentId harus diisi');
    }

    const cacheKey = `${contentType}:${contentId}`;
    const existing = this.activeUnlocks.get(cacheKey);
    if (existing && Date.now() < existing.expireTime) {
      return existing.data;
    }

    if (this.inFlightInitiations.has(cacheKey)) {
      return await this.inFlightInitiations.get(cacheKey)!;
    }

    const initPromise = (async () => {
      try {
        if (contentType === 'movie') {
          this.request('/views/track', {
            method: 'POST',
            body: { contentType, contentId },
          }).catch(() => {});
        }

        const isAuth = this.hasStoredAuthSession();
        const guestHeaders = { 'x-web-delivery-viewer': 'guest' };
        let playInfo: any = await this.request(
          `/watch/play-info/${contentType}/${contentId}`,
          {
            timeoutMs: 20000,
            useCookies: isAuth,
            headers: isAuth ? {} : guestHeaders,
          },
        );

        if (playInfo && playInfo.error === 'Access token required' && !playInfo.gateToken) {
          this.clearAuthCookies();
          playInfo = await this.request(
            `/watch/play-info/${contentType}/${contentId}`,
            {
              useCookies: false,
              timeoutMs: 20000,
              headers: guestHeaders,
            },
          );
        }

        if (!playInfo || (!playInfo.gateToken && playInfo.error)) {
          throw new Error(
            (playInfo && playInfo.error) || 'Gagal memulai sesi streaming',
          );
        }

        const unlockAt = playInfo.unlockAt || Date.now() + 15000;
        const serverNow = playInfo.serverNow || Date.now();
        const waitMs = Math.max(0, unlockAt - serverNow);

        const sessionData: StreamSessionData = {
          contentType,
          contentId,
          gateToken: playInfo.gateToken,
          unlockAt,
          serverNow,
          waitMs,
          maxHeight: playInfo.maxHeight || (isAuth ? 1080 : 720),
          countdownSec: playInfo.countdownSec || 7,
          startedAt: Date.now(),
        };

        this.activeUnlocks.set(cacheKey, {
          data: sessionData,
          expireTime: Date.now() + 5 * 60 * 1000,
        });

        return sessionData;
      } finally {
        this.inFlightInitiations.delete(cacheKey);
      }
    })();

    this.inFlightInitiations.set(cacheKey, initPromise);
    return await initPromise;
  }

  public async claimAndRedeemStream(
    gateToken: string,
    unlockAt?: number | null,
    serverNow?: number | null,
    startedAt?: number | null,
  ): Promise<RedeemStreamResult> {
    if (!gateToken) throw new Error('gateToken tidak boleh kosong');

    if (this.inFlightClaims.has(gateToken)) {
      return await this.inFlightClaims.get(gateToken)!;
    }

    const claimPromise = (async () => {
      try {
        if (unlockAt && serverNow && startedAt) {
          const waitTargetMs = Math.max(0, unlockAt - serverNow) + 1000;
          const elapsed = Date.now() - startedAt;
          if (elapsed < waitTargetMs) {
            await new Promise((resolve) =>
              setTimeout(resolve, waitTargetMs - elapsed),
            );
          }
        } else if (unlockAt && Date.now() < unlockAt) {
          const remainingMs = Math.max(0, unlockAt - Date.now()) + 1000;
          await new Promise((resolve) => setTimeout(resolve, remainingMs));
        }

        let claimData: any = await this.request('/watch/session/claim', {
          method: 'POST',
          body: { gateToken },
          timeoutMs: 20000,
        });

        let pendingAttempts = 0;
        while (
          claimData &&
          (claimData.kind === 'pending' || claimData.status === 'pending') &&
          pendingAttempts < 5
        ) {
          pendingAttempts++;
          const extraWait = Math.max(500, (claimData.remainingMs || 1000) + 500);
          await new Promise((resolve) => setTimeout(resolve, extraWait));
          claimData = await this.request('/watch/session/claim', {
            method: 'POST',
            body: { gateToken },
            timeoutMs: 20000,
          });
        }

        if (claimData && claimData.error && !this.hasStoredAuthSession()) {
          claimData = await this.request('/watch/session/claim', {
            method: 'POST',
            body: { gateToken },
            useCookies: false,
            timeoutMs: 20000,
          });
        }

        if (
          !claimData ||
          claimData.kind !== 'pentos' ||
          !claimData.claim ||
          !claimData.redeemUrl
        ) {
          const errMsg =
            claimData?.error || 'Gagal klaim sesi streaming dari penyedia.';
          if (
            errMsg.includes('Playback verification required') ||
            errMsg.includes('verification')
          ) {
            throw new Error(
              'Playback verification required: Server streaming mewajibkan verifikasi atau silakan login akun pribadi / gunakan Sumber Utama.',
            );
          }
          throw new Error(errMsg);
        }

        let redeemTargetUrl = claimData.redeemUrl;
        if (!redeemTargetUrl.startsWith('http')) {
          redeemTargetUrl = `${this.apiBase}${redeemTargetUrl.startsWith('/') ? '' : '/'}${redeemTargetUrl}`;
        }
        const isInternalRedeem = redeemTargetUrl.includes('idlixku.com');
        const redeemData: any = await this.request(redeemTargetUrl, {
          method: 'POST',
          body: {
            claim: claimData.claim,
            mode: 'browser',
          },
          useCookies: isInternalRedeem && this.hasStoredAuthSession(),
          timeoutMs: 20000,
        });

        if (!redeemData || redeemData.code !== 'ok' || !redeemData.url) {
          const errMsg =
            redeemData?.error ||
            redeemData?.message ||
            'Gagal redeem master playlist streaming.';
          throw new Error(errMsg);
        }

        const subtitles: SubtitleTrack[] = Array.isArray(redeemData.subtitles)
          ? redeemData.subtitles.map((s: any) => ({
              label: s.label || s.lang || 'Subtitle',
              srclang: s.lang || s.srclang || 'id',
              src: s.path || s.src || '',
              path: s.path || s.src || '',
              lang: s.lang || s.srclang || 'id',
            }))
          : [];

        return {
          code: 'ok',
          streamUrl: redeemData.url,
          subtitles,
          durationSec: claimData.durationSec || 0,
          title: claimData.title || '',
          maxHeight: claimData.maxHeight || 720,
          qualityLadder: claimData.qualityLadder || [720],
          videoId: claimData.videoId || '',
        };
      } finally {
        this.inFlightClaims.delete(gateToken);
      }
    })();

    this.inFlightClaims.set(gateToken, claimPromise);
    return await claimPromise;
  }

  public async getStreamDirect(
    contentType: 'movie' | 'tv_series' | 'episode' | string,
    contentId: string,
    onCountdown?: (secondsRemaining: number) => void,
  ): Promise<RedeemStreamResult> {
    const session = await this.initiateStreamSession(contentType, contentId);
    const requiredWaitMs = Math.max(0, session.waitMs) + 1000;
    const startTime = session.startedAt || Date.now();

    while (Date.now() - startTime < requiredWaitMs) {
      const remainingMs = requiredWaitMs - (Date.now() - startTime);
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      if (typeof onCountdown === 'function') {
        onCountdown(remainingSec);
      }
      await new Promise((r) => setTimeout(r, Math.min(500, remainingMs)));
    }
    if (typeof onCountdown === 'function') {
      onCountdown(0);
    }

    return await this.claimAndRedeemStream(
      session.gateToken,
      session.unlockAt,
      session.serverNow,
      session.startedAt,
    );
  }

  public async renewStreamSession(
    contentType: 'movie' | 'tv_series' | 'episode' | string,
    contentId: string,
  ): Promise<RedeemStreamResult> {
    const cacheKey = `${contentType}:${contentId}`;
    this.activeUnlocks.delete(cacheKey);
    return await this.getStreamDirect(contentType, contentId);
  }

  public clearCache(): void {
    this.cache.clear();
  }
}

export const filmSeriesService = new FilmSeriesService();
export default filmSeriesService;
