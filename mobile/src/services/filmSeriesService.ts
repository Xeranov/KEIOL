/**
 * Film & Series Streaming Service
 * Connects to the Online Film & TV Series Streaming API.
 * Provides catalog browsing, trending items, search, season & episode listings,
 * and handles the secure multi-step HLS stream claim and token auto-renewal workflow.
 */

import httpClient from './httpClient';
import {
  FilmSeriesCatalogItem,
  FilmSeriesDetail,
  StreamSessionData,
  RedeemStreamResult,
  SubtitleTrack,
  FilterOptions
} from '../types';

const API_BASE = 'https://z2.idlixku.com/api';
const REFERER = 'https://z2.idlixku.com/';

// Default anonymous account credentials for 1080p stream unlock (Desktop parity)
const ANON_CREDENTIALS = {
  identifier: 'keioluser74880',
  password: 'KeiolPass2026!'
};

const DEFAULT_ANON_COOKIE_HEADER = 'has_session=1; has_access=1; did=4449a8022e6f44629f720188b567757b; refresh_recovery=FUc7WbghiYaNg0WJtD9lyhBU4lDqvpc9HXn_t5xwfMU; refresh_token=iLY6NpcG9KNgjW-QJLnIF3k0zKCcKKTlo6rLiJgVkaU; access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5ZGIxZGVlZC1kNWViLTRhYTgtYmMwNC01NjZhMzliYmI4MjIiLCJlbWFpbCI6ImtlaW9sdXNlcjc0ODgwQGdtYWlsLmNvbSIsInVzZXJuYW1lIjoia2Vpb2x1c2VyNzQ4ODAiLCJyb2xlIjoidXNlciIsInR2IjowLCJpc3MiOiJub2JyYW5kLWFwaSIsImF1ZCI6Im5vYnJhbmQtd2ViIiwiZXhwIjoxNzkyNjgyMjkzLCJpYXQiOjE3OTI2ODEzOTN9.IMQhS9UG1VgqSdzDBkNkOTAiGYYvQuUXdm5ncuvwn0A';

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
  private activeUnlocks = new Map<string, { data: StreamSessionData; expireTime: number }>();

  constructor() {
    this.ensureSessionCookie();
  }

  private ensureSessionCookie(): void {
    const existing = httpClient.getCookieString();
    if (!existing || !existing.includes('did=') || !existing.includes('refresh_token=') || !existing.includes('access_token=')) {
      httpClient.setCookieString(DEFAULT_ANON_COOKIE_HEADER);
    }
  }

  private async request<T = any>(
    endpoint: string,
    options: { method?: 'GET' | 'POST'; body?: any; timeoutMs?: number; useCookies?: boolean; _isRetry?: boolean } = {}
  ): Promise<T> {
    const url = endpoint.startsWith('http') ? endpoint : `${this.apiBase}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    const method = options.method || 'GET';
    const timeout = options.timeoutMs || 15000;

    const headers: Record<string, string> = {
      'Referer': this.referer,
      'Accept': 'application/json, text/plain, */*'
    };

    try {
      let res: T;
      if (method === 'POST') {
        res = await httpClient.post<T>(url, options.body, { headers, timeout, useCookies: options.useCookies });
      } else {
        res = await httpClient.get<T>(url, { headers, timeout, useCookies: options.useCookies });
      }

      // If token error (Invalid token, Access token required, Token expired), clear stale token and attempt recovery
      const errLower = ((res as any)?.error || '').toLowerCase();
      const isTokenError = errLower.includes('token') || errLower.includes('unauthorized') || (res as any)?.error === 'Access token required';

      if (isTokenError && !options._isRetry && !endpoint.includes('/auth/')) {
        httpClient.deleteCookie('access_token');
        const ok = await this.ensureAuthenticatedSession();
        if (ok) {
          return await this.request<T>(endpoint, { ...options, _isRetry: true });
        }
        // Clean fallback without expired token so playback continues as guest
        return await this.request<T>(endpoint, { ...options, _isRetry: true, useCookies: false });
      }

      return res;
    } catch (err: any) {
      if (!options._isRetry && !endpoint.includes('/auth/')) {
        httpClient.deleteCookie('access_token');
        const ok = await this.ensureAuthenticatedSession();
        if (ok) {
          return await this.request<T>(endpoint, { ...options, _isRetry: true });
        }
      }
      throw err;
    }
  }

  // -------------------------------------------------------------
  // 1. Session & Authentication
  // -------------------------------------------------------------

  public async refreshSession(): Promise<any> {
    try {
      this.ensureSessionCookie();
      const res = await this.request('/auth/refresh?bootstrap=0', { method: 'POST' });
      if (res && res.user) {
        if (res.access_token || res.token) {
          httpClient.setCookie('access_token', res.access_token || res.token);
        }
        return res;
      }
    } catch (_) {}
    return null;
  }

  public async ensureAuthenticatedSession(): Promise<boolean> {
    try {
      this.ensureSessionCookie();
      const me = await this.getCurrentUser();
      if (me && (me.id || me.username) && me.role !== 'guest') {
        return true;
      }
      const refreshed = await this.refreshSession();
      if (refreshed && refreshed.user && refreshed.user.role !== 'guest') {
        return true;
      }
      const loginRes = await this.login(ANON_CREDENTIALS.identifier, ANON_CREDENTIALS.password);
      if (loginRes && loginRes.success) {
        return true;
      }
    } catch (_) {}
    return false;
  }

  public async login(identifier: string, password: string): Promise<{ success: boolean; user?: any }> {
    if (!identifier || !password) throw new Error('Identitas dan password harus diisi');
    const res = await this.request<any>('/auth/login', {
      method: 'POST',
      body: { identifier, password }
    });
    if (res && res.error) {
      throw new Error(res.error);
    }
    // Extract access_token & refresh_token if returned in response body
    if (res?.access_token || res?.token || res?.accessToken) {
      httpClient.setCookie('access_token', res.access_token || res.token || res.accessToken);
    }
    if (res?.refresh_token || res?.refreshToken) {
      httpClient.setCookie('refresh_token', res.refresh_token || res.refreshToken);
    }
    httpClient.setCookie('has_session', '1');
    httpClient.setCookie('has_access', '1');
    this.cache.clear();
    const user = await this.getCurrentUser();
    return { success: true, user: user || res };
  }

  public async logout(): Promise<{ success: boolean }> {
    httpClient.clearCookies();
    this.cache.clear();
    return { success: true };
  }

  public async getCurrentUser(): Promise<any> {
    try {
      const user = await this.request<any>('/auth/me');
      if (user && !user.error && (user.id || user.username || user.email)) {
        return user;
      }
    } catch (_) {}
    return null;
  }

  // -------------------------------------------------------------
  // 2. Catalogs & Listings
  // -------------------------------------------------------------

  public async getMovies(params: CatalogFilterParams = {}): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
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
    return await this.request(endpoint);
  }

  public async getSeries(params: CatalogFilterParams = {}): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const query = new URLSearchParams();
    if (params.page) query.set('page', String(params.page));
    if (params.limit) query.set('limit', String(params.limit));
    if (params.genre) query.set('genre', params.genre);
    if (params.country) query.set('country', params.country);
    if (params.year) query.set('year', String(params.year));
    if (params.sort) query.set('sort', params.sort);

    const qs = query.toString();
    const endpoint = `/series${qs ? '?' + qs : ''}`;
    return await this.request(endpoint);
  }

  public async getTrending(params: { page?: number; limit?: number } = {}): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const page = params.page || 1;
    const limit = params.limit || 24;
    const cacheKey = `trending_${page}_${limit}`;

    const cached = this.cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < 10 * 60 * 1000) {
      return cached.data;
    }

    try {
      const res = await this.request<any>(`/browse?sort=popular&page=${page}&limit=${limit}`);
      if (res && Array.isArray(res.data) && res.data.length > 0) {
        this.cache.set(cacheKey, { timestamp: Date.now(), data: res });
        return res;
      }
      throw new Error('No browse popular data');
    } catch (_) {
      // Fallback: merge top movies and series
      const [moviesRes, seriesRes] = await Promise.allSettled([
        this.getMovies({ page: 1, limit: Math.ceil(limit / 2), sort: 'views' }),
        this.getSeries({ page: 1, limit: Math.floor(limit / 2), sort: 'views' })
      ]);

      const mData = moviesRes.status === 'fulfilled' ? (moviesRes.value.data || []) : [];
      const sData = seriesRes.status === 'fulfilled' ? (seriesRes.value.data || []) : [];

      const combined: FilmSeriesCatalogItem[] = [
        ...mData.map(m => ({ ...m, contentType: 'movie' as const })),
        ...sData.map(s => ({ ...s, contentType: 'tv_series' as const }))
      ];

      const result = { data: combined, pagination: { page, limit, total: combined.length } };
      this.cache.set(cacheKey, { timestamp: Date.now(), data: result });
      return result;
    }
  }

  public async search(query: string, type: string = ''): Promise<{ results: FilmSeriesCatalogItem[]; total: number }> {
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
    return await this.request(`/movies/${encodeURIComponent(slug)}`);
  }

  public async getSeriesDetail(slug: string): Promise<FilmSeriesDetail> {
    if (!slug) throw new Error('Series slug harus diisi');
    return await this.request(`/series/${encodeURIComponent(slug)}`);
  }

  public async getSeasonEpisodes(slug: string, seasonNumber = 1): Promise<{ episodes: any[]; season?: any }> {
    if (!slug) throw new Error('Series slug harus diisi');
    return await this.request(`/series/${encodeURIComponent(slug)}/season/${seasonNumber}`);
  }

  public async getFilterOptions(type: 'movies' | 'series' = 'movies'): Promise<FilterOptions> {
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

  /**
   * Step 1: Inisiasi sesi pemutaran dan terima gateToken serta unlockAt timestamp
   */
  public async initiateStreamSession(contentType: 'movie' | 'tv_series' | string, contentId: string): Promise<StreamSessionData> {
    if (!contentType || !contentId) {
      throw new Error('contentType dan contentId harus diisi');
    }

    const cacheKey = `${contentType}:${contentId}`;
    const existing = this.activeUnlocks.get(cacheKey);
    if (existing && Date.now() < existing.expireTime) {
      return existing.data;
    }

    // Pastikan sesi akun anonim terautentikasi agar mendapatkan otorisasi stream 1080p
    await this.ensureAuthenticatedSession();

    let playInfo: any = await this.request(`/watch/play-info/${contentType}/${contentId}`);
    const playErr = ((playInfo?.error || '') as string).toLowerCase();
    if (playInfo && (playErr.includes('token') || playInfo.viewerTier === 'guest' || playInfo.error === 'Access token required')) {
      const ok = await this.ensureAuthenticatedSession();
      if (ok) {
        playInfo = await this.request(`/watch/play-info/${contentType}/${contentId}`);
      }
    }

    // Safe fallback matching desktop idlixService: try without cookies as clean guest so playback never breaks
    if (playInfo && playInfo.error) {
      playInfo = await this.request(`/watch/play-info/${contentType}/${contentId}`, { useCookies: false });
    }

    if (playInfo && playInfo.error) {
      throw new Error(playInfo.error);
    }

    const unlockAt = playInfo.unlockAt || (Date.now() + 15000);
    const serverNow = playInfo.serverNow || Date.now();
    const waitMs = Math.max(0, unlockAt - serverNow);

    const sessionData: StreamSessionData = {
      contentType,
      contentId,
      gateToken: playInfo.gateToken,
      unlockAt,
      serverNow,
      waitMs,
      maxHeight: playInfo.maxHeight || 1080,
      countdownSec: playInfo.countdownSec || 7,
      startedAt: Date.now()
    };

    this.activeUnlocks.set(cacheKey, {
      data: sessionData,
      expireTime: Date.now() + 5 * 60 * 1000
    });

    return sessionData;
  }

  /**
   * Step 2: Klaim sesi yang telah di-unlock dan redeem HLS master playlist CDN
   */
  public async claimAndRedeemStream(gateToken: string, unlockAt?: number | null): Promise<RedeemStreamResult> {
    if (!gateToken) throw new Error('gateToken tidak boleh kosong');

    if (unlockAt && Date.now() < unlockAt) {
      const remainingMs = Math.max(0, unlockAt - Date.now()) + 350;
      await new Promise(resolve => setTimeout(resolve, remainingMs));
    }

    let claimData: any = await this.request('/watch/session/claim', {
      method: 'POST',
      body: { gateToken }
    });

    if (claimData && ((claimData.error || '') as string).toLowerCase().includes('token')) {
      httpClient.deleteCookie('access_token');
      claimData = await this.request('/watch/session/claim', {
        method: 'POST',
        body: { gateToken }
      });
    }

    let pendingAttempts = 0;
    while (claimData && claimData.kind === 'pending' && pendingAttempts < 5) {
      pendingAttempts++;
      const extraWait = Math.max(300, (claimData.remainingMs || 1000) + 350);
      await new Promise(resolve => setTimeout(resolve, extraWait));
      claimData = await this.request('/watch/session/claim', {
        method: 'POST',
        body: { gateToken }
      });
    }

    if (!claimData || claimData.kind !== 'pentos' || !claimData.claim || !claimData.redeemUrl) {
      const errMsg = claimData?.error || 'Gagal klaim sesi streaming dari server.';
      throw new Error(errMsg);
    }

    // Step 3: Redeem claim dari CDN streaming
    const isInternalRedeem = !claimData.redeemUrl.startsWith('http') || claimData.redeemUrl.includes('idlixku.com');
    const redeemData: any = await this.request(claimData.redeemUrl, {
      method: 'POST',
      body: {
        claim: claimData.claim,
        mode: 'browser'
      },
      useCookies: isInternalRedeem
    });

    if (!redeemData || redeemData.code !== 'ok' || !redeemData.url) {
      const errMsg = redeemData?.error || redeemData?.message || 'Gagal redeem master playlist streaming.';
      throw new Error(errMsg);
    }

    const subtitles: SubtitleTrack[] = Array.isArray(redeemData.subtitles)
      ? redeemData.subtitles.map((s: any) => ({
          label: s.label || s.lang || 'Subtitle',
          srclang: s.lang || s.srclang || 'id',
          src: s.path || s.src || '',
          path: s.path || s.src || '',
          lang: s.lang || s.srclang || 'id'
        }))
      : [];

    return {
      code: 'ok',
      streamUrl: redeemData.url,
      subtitles,
      durationSec: claimData.durationSec || 0,
      title: claimData.title || '',
      maxHeight: claimData.maxHeight || 1080,
      qualityLadder: claimData.qualityLadder || [1080, 720],
      videoId: claimData.videoId || ''
    };
  }

  /**
   * Helper ringkas: Inisiasi, tunggu countdown jika diperlukan, klaim, dan redeem
   */
  public async getStreamDirect(
    contentType: 'movie' | 'tv_series' | string,
    contentId: string,
    onCountdown?: (secondsRemaining: number) => void
  ): Promise<RedeemStreamResult> {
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
   * Auto-renew streaming token
   */
  public async renewStreamSession(contentType: 'movie' | 'tv_series' | string, contentId: string): Promise<RedeemStreamResult> {
    const cacheKey = `${contentType}:${contentId}`;
    this.activeUnlocks.delete(cacheKey);
    return await this.getStreamDirect(contentType, contentId);
  }
}

export const filmSeriesService = new FilmSeriesService();
export default filmSeriesService;
