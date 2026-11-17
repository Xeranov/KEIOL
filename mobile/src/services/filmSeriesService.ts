/**
 * Film & Series Streaming Service
 * Connects to the Online Film & TV Series Streaming API.
 * Provides catalog browsing, trending items, search, season & episode listings,
 * and handles the secure multi-step HLS stream claim and token auto-renewal workflow.
 */

import httpClient from "./httpClient";
import {
  FilmSeriesCatalogItem,
  FilmSeriesDetail,
  StreamSessionData,
  RedeemStreamResult,
  SubtitleTrack,
  FilterOptions,
} from "../types";

const API_BASE = "https://z3.idlixku.com/api";
const REFERER = "https://z3.idlixku.com/";

// Anonymous active device session header
const DEFAULT_ANON_COOKIE_HEADER = [
  "did=85c7c1f727c7404a893f9f7fa88bd815",
  "access_token=eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiI5ZGIxZGVlZC1kNWViLTRhYTgtYmMwNC01NjZhMzliYmI4MjIiLCJlbWFpbCI6ImtlaW9sdXNlcjc0ODgwQGdtYWlsLmNvbSIsInVzZXJuYW1lIjoia2Vpb2x1c2VyNzQ4ODAiLCJyb2xlIjoidXNlciIsInR2IjoxLCJpc3MiOiJub2JyYW5kLWFwaSIsImF1ZCI6Im5vYnJhbmQtd2ViIiwiZXhwIjoxNzk0ODk0NzQyLCJpYXQiOjE3OTQ4OTM4NDJ9.ke_S8MEFhzVBMuIcdIvB3D6JN7P13VnrnVG3uAwbk24",
  "has_access=1",
  "refresh_token=t8n2cQeZdp4YxwaxmPGucQo68PuLVTIsJ5o358DqpRQ",
  "has_session=1",
  "refresh_recovery=zMg-Bebap7QB1ik0itaZbkpM86HIShzndvU-Dz63Dfw",
].join("; ");

const ANON_CREDENTIALS = {
  identifier: "keioluser74880",
  password: "KeiolPass2026!",
};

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

  constructor() {
    this.ensureSessionCookie();
  }

  private ensureSessionCookie(force = false): void {
    const existing = httpClient.getCookieString();
    if (
      force ||
      !existing ||
      !existing.includes("did=") ||
      existing.includes("4449a8022e6f44629f720188b567757b")
    ) {
      httpClient.setCookieString(DEFAULT_ANON_COOKIE_HEADER);
    }
  }

  private async request<T = any>(
    endpoint: string,
    options: {
      method?: "GET" | "POST";
      body?: any;
      timeoutMs?: number;
      useCookies?: boolean;
      _isRetry?: boolean;
    } = {},
  ): Promise<T> {
    const url = endpoint.startsWith("http")
      ? endpoint
      : `${this.apiBase}${endpoint.startsWith("/") ? "" : "/"}${endpoint}`;
    const method = options.method || "GET";
    const timeout = options.timeoutMs || 15000;

    const isWatchOrAuth =
      endpoint.includes("/watch/") || endpoint.includes("/auth/");
    const useCookies =
      options.useCookies !== undefined ? options.useCookies : isWatchOrAuth;

    if (useCookies) {
      this.ensureSessionCookie();
    }

    const headers: Record<string, string> = {
      Referer: this.referer,
      Accept: "application/json, text/plain, */*",
    };

    try {
      let res: T;
      if (method === "POST") {
        res = await httpClient.post<T>(url, options.body, {
          headers,
          timeout,
          useCookies,
        });
      } else {
        res = await httpClient.get<T>(url, { headers, timeout, useCookies });
      }

      // Jika server mengindikasikan token kedaluwarsa atau membutuhkan autentikasi
      const errLower = ((res as any)?.error || "").toLowerCase();
      const isTokenError =
        errLower.includes("token") ||
        errLower.includes("unauthorized") ||
        (res as any)?.error === "Access token required";

      if (isTokenError && !options._isRetry && !endpoint.includes("/auth/")) {
        try {
          const ok = await this.ensureAuthenticatedSession();
          if (ok) {
            const retried = await this.request<T>(endpoint, {
              ...options,
              _isRetry: true,
            });
            if (retried && !(retried as any)?.error) {
              return retried;
            }
          }
        } catch (_) {}

        // Fallback untuk katalog non-watch (movies/series/browse): muat tanpa cookies agar data katalog tidak kosong
        if (!endpoint.includes("/watch/")) {
          try {
            return method === "POST"
              ? await httpClient.post<T>(url, options.body, {
                  headers: { Referer: this.referer },
                  timeout,
                  useCookies: false,
                })
              : await httpClient.get<T>(url, {
                  headers: { Referer: this.referer },
                  timeout,
                  useCookies: false,
                });
          } catch (_) {}
        }
      }

      return res;
    } catch (err: any) {
      // Fallback katalog tanpa cookies jika terjadi network/handshake failure dengan auth header
      if (!options._isRetry && !endpoint.includes("/watch/")) {
        try {
          return method === "POST"
            ? await httpClient.post<T>(url, options.body, {
                headers: { Referer: this.referer },
                timeout,
                useCookies: false,
              })
            : await httpClient.get<T>(url, {
                headers: { Referer: this.referer },
                timeout,
                useCookies: false,
              });
        } catch (_) {}
      }
      throw err;
    }
  }

  // -------------------------------------------------------------
  // 1. Session & Authentication
  // -------------------------------------------------------------

  public async getCurrentUser(): Promise<any> {
    try {
      const res = await this.request("/auth/me");
      const user = res?.user || res;
      if (user && !user.error && (user.id || user.username || user.email)) {
        return user;
      }
    } catch (_) {}
    return null;
  }

  public async refreshSession(): Promise<any> {
    try {
      this.ensureSessionCookie();
      const res = await this.request("/auth/refresh?bootstrap=0", {
        method: "POST",
      });
      const user = res?.user || res;
      if (user && (user.id || user.username)) {
        return res;
      }
    } catch (err) {
      console.warn("Session refresh notice:", err);
    }
    return null;
  }

  public async login(
    identifier: string = ANON_CREDENTIALS.identifier,
    password: string = ANON_CREDENTIALS.password,
    replaceExistingSessions = true,
  ): Promise<{ success: boolean; user?: any; error?: string }> {
    if (!identifier || !password)
      throw new Error("Username/email dan password harus diisi");
    const res = await this.request("/auth/login", {
      method: "POST",
      body: {
        identifier,
        password,
        replaceExistingSessions: !!replaceExistingSessions,
      },
    });
    if (res && res.error) {
      throw new Error(res.error);
    }
    if (res && (res.user || res.sessionExpiresAt)) {
      return { success: true, user: res.user };
    }
    return { success: false, error: "Login gagal" };
  }

  public async ensureAuthenticatedSession(): Promise<boolean> {
    try {
      const me = await this.getCurrentUser();
      if (me && (me.id || me.username)) {
        return true;
      }
      const refreshed = await this.refreshSession();
      if (refreshed && (refreshed.user || refreshed.id)) {
        return true;
      }
      if (ANON_CREDENTIALS.identifier && ANON_CREDENTIALS.password) {
        const loginRes = await this.login(
          ANON_CREDENTIALS.identifier,
          ANON_CREDENTIALS.password,
          true,
        );
        if (loginRes && loginRes.success) {
          return true;
        }
      }
    } catch (err) {
      console.warn("Session ensure error:", err);
    }
    return false;
  }

  public async logout(): Promise<{ success: boolean }> {
    this.ensureSessionCookie(true);
    this.cache.clear();
    return { success: true };
  }

  // -------------------------------------------------------------
  // 2. Catalogs & Listings
  // -------------------------------------------------------------

  public async getMovies(
    params: CatalogFilterParams = {},
  ): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.genre) query.set("genre", params.genre);
    if (params.country) query.set("country", params.country);
    if (params.year) query.set("year", String(params.year));
    if (params.quality) query.set("quality", params.quality);
    if (params.sort) query.set("sort", params.sort);

    const qs = query.toString();
    const endpoint = `/movies${qs ? "?" + qs : ""}`;
    return await this.request(endpoint);
  }

  public async getSeries(
    params: CatalogFilterParams = {},
  ): Promise<{ data: FilmSeriesCatalogItem[]; pagination?: any }> {
    const query = new URLSearchParams();
    if (params.page) query.set("page", String(params.page));
    if (params.limit) query.set("limit", String(params.limit));
    if (params.genre) query.set("genre", params.genre);
    if (params.country) query.set("country", params.country);
    if (params.year) query.set("year", String(params.year));
    if (params.sort) query.set("sort", params.sort);

    const qs = query.toString();
    const endpoint = `/series${qs ? "?" + qs : ""}`;
    return await this.request(endpoint);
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
      throw new Error("No browse popular data");
    } catch (_) {
      // Fallback: merge top movies and series
      const [moviesRes, seriesRes] = await Promise.allSettled([
        this.getMovies({ page: 1, limit: Math.ceil(limit / 2), sort: "views" }),
        this.getSeries({
          page: 1,
          limit: Math.floor(limit / 2),
          sort: "views",
        }),
      ]);

      const mData =
        moviesRes.status === "fulfilled" ? moviesRes.value.data || [] : [];
      const sData =
        seriesRes.status === "fulfilled" ? seriesRes.value.data || [] : [];

      const combined: FilmSeriesCatalogItem[] = [
        ...mData.map((m) => ({ ...m, contentType: "movie" as const })),
        ...sData.map((s) => ({ ...s, contentType: "tv_series" as const })),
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
    type: string = "",
  ): Promise<{ results: FilmSeriesCatalogItem[]; total: number }> {
    if (!query || !query.trim()) return { results: [], total: 0 };
    const params = new URLSearchParams({ q: query.trim() });
    if (type) params.set("type", type);
    return await this.request(`/search?${params.toString()}`);
  }

  // -------------------------------------------------------------
  // 3. Details & Season Episodes
  // -------------------------------------------------------------

  public async getMovieDetail(slug: string): Promise<FilmSeriesDetail> {
    if (!slug) throw new Error("Movie slug harus diisi");
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, "")
        .replace(/\/+$/, ""),
    );
    return await this.request(`/movies/${clean}`);
  }

  public async getSeriesDetail(slug: string): Promise<FilmSeriesDetail> {
    if (!slug) throw new Error("Series slug harus diisi");
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, "")
        .replace(/\/+$/, ""),
    );
    return await this.request(`/series/${clean}`);
  }

  public async getSeasonEpisodes(
    slug: string,
    seasonNumber = 1,
  ): Promise<{ episodes: any[]; season?: any }> {
    if (!slug) throw new Error("Series slug harus diisi");
    const clean = encodeURIComponent(
      String(slug)
        .replace(/^\/(?:movies?|series|watch)\//, "")
        .replace(/\/+$/, ""),
    );
    return await this.request(`/series/${clean}/season/${seasonNumber}`);
  }

  public async getFilterOptions(
    type: "movies" | "series" = "movies",
  ): Promise<FilterOptions> {
    const target = type === "series" ? "series" : "movies";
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
  public async initiateStreamSession(
    contentType: "movie" | "tv_series" | string,
    contentId: string,
  ): Promise<StreamSessionData> {
    if (!contentType || !contentId) {
      throw new Error("contentType dan contentId harus diisi");
    }

    const cacheKey = `${contentType}:${contentId}`;
    const existing = this.activeUnlocks.get(cacheKey);
    if (existing && Date.now() < existing.expireTime) {
      return existing.data;
    }

    // Pastikan sesi akun terautentikasi agar mendapatkan otorisasi stream 1080p
    const me = await this.getCurrentUser();
    if (!me) {
      await this.ensureAuthenticatedSession();
    }

    let playInfo: any = await this.request(
      `/watch/play-info/${contentType}/${contentId}`,
      { timeoutMs: 20000 },
    );
    if (
      playInfo &&
      (playInfo.error === "Access token required" ||
        playInfo.viewerTier === "guest")
    ) {
      await this.ensureAuthenticatedSession();
      playInfo = await this.request(
        `/watch/play-info/${contentType}/${contentId}`,
        { timeoutMs: 20000 },
      );
    }

    // Safe fallback matching desktop: try without cookies as clean guest so playback never breaks
    if (playInfo && playInfo.error && !playInfo.gateToken) {
      playInfo = await this.request(
        `/watch/play-info/${contentType}/${contentId}`,
        { useCookies: false, timeoutMs: 20000 },
      );
    }

    if (!playInfo || (!playInfo.gateToken && playInfo.error)) {
      throw new Error(
        (playInfo && playInfo.error) || "Gagal memulai sesi streaming",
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
      maxHeight: playInfo.maxHeight || 1080,
      countdownSec: playInfo.countdownSec || 7,
      startedAt: Date.now(),
    };

    this.activeUnlocks.set(cacheKey, {
      data: sessionData,
      expireTime: Date.now() + 5 * 60 * 1000,
    });

    return sessionData;
  }

  /**
   * Step 2: Klaim sesi yang telah di-unlock dan redeem HLS master playlist CDN
   */
  public async claimAndRedeemStream(
    gateToken: string,
    unlockAt?: number | null,
    serverNow?: number | null,
    startedAt?: number | null,
  ): Promise<RedeemStreamResult> {
    if (!gateToken) throw new Error("gateToken tidak boleh kosong");

    // Pastikan jeda unlock countdown telah selesai di sisi server dengan safety buffer 1500ms
    if (unlockAt && serverNow && startedAt) {
      const waitTargetMs = Math.max(0, unlockAt - serverNow) + 1500;
      const elapsed = Date.now() - startedAt;
      if (elapsed < waitTargetMs) {
        await new Promise((resolve) =>
          setTimeout(resolve, waitTargetMs - elapsed),
        );
      }
    } else if (unlockAt && Date.now() < unlockAt) {
      const remainingMs = Math.max(0, unlockAt - Date.now()) + 1500;
      await new Promise((resolve) => setTimeout(resolve, remainingMs));
    }

    let claimData: any = await this.request("/watch/session/claim", {
      method: "POST",
      body: { gateToken },
      timeoutMs: 20000,
    });

    let pendingAttempts = 0;
    while (
      claimData &&
      (claimData.kind === "pending" || claimData.status === "pending") &&
      pendingAttempts < 5
    ) {
      pendingAttempts++;
      const extraWait = Math.max(500, (claimData.remainingMs || 1000) + 1000);
      await new Promise((resolve) => setTimeout(resolve, extraWait));
      claimData = await this.request("/watch/session/claim", {
        method: "POST",
        body: { gateToken },
        timeoutMs: 20000,
      });
    }

    // Jika claim mengembalikan error (misal token khusus guest), coba fallback request tanpa cookie tanpa menghapus sesi
    if (claimData && claimData.error) {
      claimData = await this.request("/watch/session/claim", {
        method: "POST",
        body: { gateToken },
        useCookies: false,
        timeoutMs: 20000,
      });
    }

    if (
      !claimData ||
      claimData.kind !== "pentos" ||
      !claimData.claim ||
      !claimData.redeemUrl
    ) {
      const errMsg =
        claimData?.error || "Gagal klaim sesi streaming dari server.";
      throw new Error(errMsg);
    }

    // Step 3: Redeem claim dari CDN streaming
    let redeemTargetUrl = claimData.redeemUrl;
    if (!redeemTargetUrl.startsWith("http")) {
      redeemTargetUrl = `${this.apiBase}${redeemTargetUrl.startsWith("/") ? "" : "/"}${redeemTargetUrl}`;
    }
    const isInternalRedeem = redeemTargetUrl.includes("idlixku.com");
    const redeemData: any = await this.request(redeemTargetUrl, {
      method: "POST",
      body: {
        claim: claimData.claim,
        mode: "browser",
      },
      useCookies: isInternalRedeem,
      timeoutMs: 20000,
    });

    if (!redeemData || redeemData.code !== "ok" || !redeemData.url) {
      const errMsg =
        redeemData?.error ||
        redeemData?.message ||
        "Gagal redeem master playlist streaming.";
      throw new Error(errMsg);
    }

    const subtitles: SubtitleTrack[] = Array.isArray(redeemData.subtitles)
      ? redeemData.subtitles.map((s: any) => ({
          label: s.label || s.lang || "Subtitle",
          srclang: s.lang || s.srclang || "id",
          src: s.path || s.src || "",
          path: s.path || s.src || "",
          lang: s.lang || s.srclang || "id",
        }))
      : [];

    return {
      code: "ok",
      streamUrl: redeemData.url,
      subtitles,
      durationSec: claimData.durationSec || 0,
      title: claimData.title || "",
      maxHeight: claimData.maxHeight || 1080,
      qualityLadder: claimData.qualityLadder || [1080, 720],
      videoId: claimData.videoId || "",
    };
  }

  /**
   * Helper ringkas: Inisiasi, tunggu countdown jika diperlukan, klaim, dan redeem
   */
  public async getStreamDirect(
    contentType: "movie" | "tv_series" | string,
    contentId: string,
    onCountdown?: (secondsRemaining: number) => void,
  ): Promise<RedeemStreamResult> {
    const session = await this.initiateStreamSession(contentType, contentId);
    const requiredWaitMs = Math.max(0, session.waitMs) + 1500;
    const startTime = session.startedAt || Date.now();

    while (Date.now() - startTime < requiredWaitMs) {
      const remainingMs = requiredWaitMs - (Date.now() - startTime);
      const remainingSec = Math.max(0, Math.ceil(remainingMs / 1000));
      if (typeof onCountdown === "function") {
        onCountdown(remainingSec);
      }
      await new Promise((r) => setTimeout(r, Math.min(500, remainingMs)));
    }
    if (typeof onCountdown === "function") {
      onCountdown(0);
    }

    return await this.claimAndRedeemStream(
      session.gateToken,
      session.unlockAt,
      session.serverNow,
      session.startedAt,
    );
  }

  /**
   * Auto-renew streaming token
   */
  public async renewStreamSession(
    contentType: "movie" | "tv_series" | string,
    contentId: string,
  ): Promise<RedeemStreamResult> {
    const cacheKey = `${contentType}:${contentId}`;
    this.activeUnlocks.delete(cacheKey);
    return await this.getStreamDirect(contentType, contentId);
  }
}

export const filmSeriesService = new FilmSeriesService();
export default filmSeriesService;
