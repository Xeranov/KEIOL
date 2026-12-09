/**
 * Primary Film & Series Streaming Service (LK21 & Nontondrama)
 * Ported from PC v2.3.0 with native DoH TLS routing and Android WebView verification dialog.
 */

import httpClient from './httpClient';
import { keiolBridge } from './keiolBridge';
import { FilmSeriesCatalogItem, FilmSeriesDetail, ServerOption } from '../types';

const MOVIE_BASE_URL = 'https://tv13.lk21official.cc';
const SERIES_BASE_URL = 'https://tv1.nontondrama.vip';
const SEARCH_API_URL = 'https://gudangvape.com/search.php';
const THUMBNAIL_BASE = 'https://poster.assetsy.de/wp-content/uploads/';

export const LK21_GENRES = [
  { slug: 'action', name: 'Action' },
  { slug: 'adventure', name: 'Adventure' },
  { slug: 'animation', name: 'Animation' },
  { slug: 'biography', name: 'Biography' },
  { slug: 'comedy', name: 'Comedy' },
  { slug: 'crime', name: 'Crime' },
  { slug: 'documentary', name: 'Documentary' },
  { slug: 'drama', name: 'Drama' },
  { slug: 'family', name: 'Family' },
  { slug: 'fantasy', name: 'Fantasy' },
  { slug: 'history', name: 'History' },
  { slug: 'horror', name: 'Horror' },
  { slug: 'musical', name: 'Musical' },
  { slug: 'mystery', name: 'Mystery' },
  { slug: 'romance', name: 'Romance' },
  { slug: 'sci-fi', name: 'Sci-Fi' },
  { slug: 'sport', name: 'Sport' },
  { slug: 'thriller', name: 'Thriller' },
  { slug: 'war', name: 'War' },
  { slug: 'western', name: 'Western' },
];

export interface Lk21ResolvedStream {
  streamUrl: string;
  isIframe?: boolean;
  streamType: 'hls' | 'direct' | 'iframe';
  rawEmbedUrl?: string;
  referer?: string;
  origin?: string;
  cookies?: string;
  server: string;
  quality: string;
  isHls?: boolean;
  servers: ServerOption[];
  webUrl: string;
}

class Lk21Service {
  private movieBaseUrl = MOVIE_BASE_URL;
  private seriesBaseUrl = SERIES_BASE_URL;
  private searchApiUrl = SEARCH_API_URL;
  private thumbnailBase = THUMBNAIL_BASE;

  private cache = new Map<string, { value: any; expiresAt: number }>();
  private inFlightGets = new Map<string, Promise<string>>();

  private getCached<T>(key: string): T | null {
    const entry = this.cache.get(key);
    if (!entry) return null;
    if (Date.now() > entry.expiresAt) {
      this.cache.delete(key);
      return null;
    }
    return entry.value as T;
  }

  private setCached(key: string, value: any, ttlMs = 180000): void {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  public clearCache(): void {
    this.cache.clear();
  }

  private decodeHtml(str: string): string {
    if (!str) return '';
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&#x27;/gi, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&#(\d+);/g, (_m, n) => String.fromCharCode(parseInt(n, 10)))
      .trim();
  }

  private stripTags(str: string): string {
    return this.decodeHtml(String(str || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }

  public cleanSlug(input: string): string {
    if (!input) return '';
    return String(input)
      .trim()
      .replace(/^https?:\/\/[^/]+\//i, '')
      .replace(/^\/?(?:movies?|series|watch|nontondrama)\//i, '')
      .split(/[?#]/)[0]
      .replace(/^\/+|\/+$/g, '');
  }

  private async request(
    url: string,
    options: {
      method?: 'GET' | 'POST';
      body?: string;
      headers?: Record<string, string>;
      timeoutMs?: number;
    } = {},
  ): Promise<string> {
    const method = options.method || 'GET';
    const dedupKey = method === 'GET' ? `${url}|${options.headers?.Referer || ''}` : null;
    if (dedupKey && this.inFlightGets.has(dedupKey)) {
      return this.inFlightGets.get(dedupKey)!;
    }

    const work = (async () => {
      const headers: Record<string, string> = {
        Accept: 'text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8',
        ...(options.headers || {}),
      };

      const res = await httpClient.request<string>(url, {
        method,
        data: options.body,
        headers,
        timeout: options.timeoutMs || 20000,
        useCookies: false,
        responseType: 'text',
      });

      const body = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
      const hasRealLk21Content =
        body.includes('<article') ||
        body.includes('id="main-player"') ||
        body.includes('id="player-list"') ||
        body.includes('watch-history-data');
      const isCloudflareBlock =
        !hasRealLk21Content &&
        (/<title>\s*(?:Just a moment|Attention Required)[^<]*<\/title>/i.test(body) ||
          /id="challenge-form"|cf-browser-verification|cf_chl_opt/i.test(body) ||
          ((res.status === 403 || res.status === 503) &&
            /cf-challenge|challenge-platform|turnstile/i.test(body)));

      if (res.status >= 400 || isCloudflareBlock) {
        if (isCloudflareBlock) {
          const err: any = new Error('LK21_VERIFICATION_REQUIRED: Situs membutuhkan verifikasi browser.');
          err.code = 'LK21_VERIFICATION_REQUIRED';
          err.targetUrl = url;
          throw err;
        }
        throw new Error(`LK21 HTTP ${res.status}`);
      }
      return body;
    })();

    if (dedupKey) {
      this.inFlightGets.set(dedupKey, work);
      work
        .finally(() => {
          if (this.inFlightGets.get(dedupKey) === work) {
            this.inFlightGets.delete(dedupKey);
          }
        })
        .catch(() => {});
    }
    return work;
  }

  private parseArticles(html: string, defaultType: 'movie' | 'series' = 'movie'): FilmSeriesCatalogItem[] {
    if (!html) return [];
    const items: FilmSeriesCatalogItem[] = [];
    const seenSlugs = new Set<string>();
    const articleRegex = /<article\b[^>]*>([\s\S]*?)<\/article>/gi;
    let m: RegExpExecArray | null;

    while ((m = articleRegex.exec(html)) !== null) {
      const block = m[1];
      const hrefMatch = block.match(/<a[^>]+href="([^"]+)"[^>]*>/i);
      if (!hrefMatch) continue;
      const rawHref = this.decodeHtml(hrefMatch[1]);
      if (/\/(?:genre|country|year|director|artist|tag)\//i.test(rawHref)) continue;
      const slug = this.cleanSlug(rawHref);
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const titleMatch =
        block.match(/<h3[^>]*class="[^"]*poster-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i) ||
        block.match(/alt="([^"]+)"/i);
      const title = titleMatch
        ? this.stripTags(titleMatch[1]).replace(/\s*\(\d{4}\)\s*$/, '')
        : slug;

      const imgSrcMatch =
        block.match(/<img[^>]+data-src="([^"]+)"/i) ||
        block.match(/<img[^>]+src="([^"]+)"/i);
      let poster = imgSrcMatch ? this.decodeHtml(imgSrcMatch[1]) : '';
      if (poster.startsWith('//')) poster = `https:${poster}`;
      else if (poster && !poster.startsWith('http')) {
        poster = `${this.thumbnailBase}${poster.replace(/^\/+/, '')}`;
      }

      const ratingMatch =
        block.match(/<span[^>]*itemprop="ratingValue"[^>]*>([^<]+)<\/span>/i) ||
        block.match(/<span[^>]*class="[^"]*rating[^"]*"[^>]*>[\s\S]*?(\d+(?:\.\d+)?)/i);
      const voteAverage = ratingMatch ? parseFloat(ratingMatch[1]) : undefined;

      const yearMatch = block.match(/<span[^>]*class="[^"]*year[^"]*"[^>]*>(\d{4})<\/span>/i);
      const year = yearMatch ? yearMatch[1] : '';

      const episodeMatch = block.match(
        /<span[^>]*class="[^"]*episode[^"]*"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i,
      );
      const seasonBadgeMatch = block.match(
        /<span[^>]*class="[^"]*duration[^"]*"[^>]*>\s*S\.(\d+)\s*<\/span>/i,
      );
      const qualityMatch = block.match(/<span[^>]*class="[^"]*label[^"]*"[^>]*>([^<]+)<\/span>/i);
      const durationMatch = block.match(
        /<span[^>]*class="[^"]*duration[^"]*"[^>]*>(\d{1,2}:\d{2})<\/span>/i,
      );

      const isSeries = Boolean(
        episodeMatch ||
          seasonBadgeMatch ||
          defaultType === 'series' ||
          /Nonton series/i.test(block),
      );
      const genreAttr = block.match(/<meta[^>]+itemprop="genre"[^>]+content="([^"]+)"/i);
      const genreDiv = block.match(/<div[^>]*class="[^"]*genre[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const genreText = genreAttr
        ? this.decodeHtml(genreAttr[1])
        : genreDiv
          ? this.stripTags(genreDiv[1])
          : '';
      const genres = genreText
        ? genreText
            .split(',')
            .map((g) => g.trim())
            .filter(Boolean)
            .map((name) => ({ name, slug: name.toLowerCase().replace(/\s+/g, '-') }))
        : [];

      const quality = qualityMatch
        ? this.stripTags(qualityMatch[1])
        : isSeries
          ? `Eps ${episodeMatch?.[1] || ''}`.trim()
          : 'HD';

      items.push({
        id: slug,
        slug,
        title,
        poster,
        posterPath: poster,
        backdropPath: poster,
        voteAverage: Number.isFinite(voteAverage) ? voteAverage : undefined,
        quality: quality || 'HD',
        runtimeText: durationMatch ? durationMatch[1] : '',
        releaseDate: year ? `${year}-01-01` : '',
        firstAirDate: isSeries && year ? `${year}-01-01` : '',
        year,
        episodeCount: episodeMatch ? parseInt(episodeMatch[1], 10) : null,
        numberOfSeasons: seasonBadgeMatch ? parseInt(seasonBadgeMatch[1], 10) : isSeries ? 1 : undefined,
        genres,
        contentType: isSeries ? 'tv_series' : 'movie',
        type: isSeries ? 'series' : 'movie',
        isSeries,
        source: 'lk21',
      });
    }

    return items;
  }

  public async getHome(): Promise<{
    featured: FilmSeriesCatalogItem[];
    trending: FilmSeriesCatalogItem[];
    movies: FilmSeriesCatalogItem[];
    series: FilmSeriesCatalogItem[];
    koreaSeries: FilmSeriesCatalogItem[];
    actionMovies: FilmSeriesCatalogItem[];
  }> {
    const cacheKey = 'lk21_home';
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    const [movieHomeRes, seriesHomeRes] = await Promise.allSettled([
      this.request(`${this.movieBaseUrl}/`),
      this.request(`${this.seriesBaseUrl}/`),
    ]);

    const movieHtml = movieHomeRes.status === 'fulfilled' ? movieHomeRes.value : '';
    const seriesHtml = seriesHomeRes.status === 'fulfilled' ? seriesHomeRes.value : '';

    if (!movieHtml && !seriesHtml) {
      throw (movieHomeRes as any).reason || (seriesHomeRes as any).reason || new Error('Gagal memuat katalog LK21.');
    }

    const featuredBlock = movieHtml.match(/id="featured-slider"[^>]*>([\s\S]*?)<\/ul>/i);
    const featured = featuredBlock ? this.parseArticles(featuredBlock[1], 'movie') : [];

    const latestMoviesBlock = movieHtml.match(
      /data-type="latest-movies"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i,
    );
    let latestMovies = latestMoviesBlock ? this.parseArticles(latestMoviesBlock[1], 'movie') : [];
    if (latestMovies.length === 0 && movieHtml) {
      latestMovies = this.parseArticles(movieHtml, 'movie')
        .filter((i) => !i.isSeries)
        .slice(0, 24);
    }

    const latestSeriesBlock = seriesHtml.match(
      /data-type="latest-series"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i,
    );
    let latestSeries = latestSeriesBlock ? this.parseArticles(latestSeriesBlock[1], 'series') : [];
    if (latestSeries.length === 0 && seriesHtml) {
      latestSeries = this.parseArticles(seriesHtml, 'series').slice(0, 24);
    }

    const popularMoviesBlock = movieHtml.match(
      /aria-label="TOP BULAN INI"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i,
    );
    const popularMovies = popularMoviesBlock
      ? this.parseArticles(popularMoviesBlock[1], 'movie')
      : featured.slice(0, 15);

    const drakorBlock =
      seriesHtml.match(/data-type="latest-korea"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i) ||
      movieHtml.match(/data-type="latest-korea"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    const koreaSeries = drakorBlock ? this.parseArticles(drakorBlock[1], 'series') : [];

    const actionBlock = movieHtml.match(
      /data-type="latest-action"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i,
    );
    const actionMovies = actionBlock ? this.parseArticles(actionBlock[1], 'movie') : [];

    const result = {
      featured: featured.length > 0 ? featured : latestMovies.slice(0, 10),
      trending: popularMovies.length > 0 ? popularMovies : featured,
      movies: latestMovies,
      series: latestSeries,
      koreaSeries,
      actionMovies,
    };

    this.setCached(cacheKey, result, 180000);
    return result;
  }

  public async getMovies(params: { page?: number; genre?: string; sort?: string } = {}) {
    const p = Math.max(1, Number(params.page) || 1);
    const genre = params.genre || '';
    const sort = params.sort || 'latest';
    const cacheKey = `lk21_movies_${sort}_${genre}_${p}`;
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    let pathUrl = sort === 'populer' ? '/populer' : '/latest';
    if (genre) pathUrl = `/genre/${encodeURIComponent(genre)}`;
    if (p > 1) pathUrl += `/page/${p}`;

    const html = await this.request(`${this.movieBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'movie');
    const hasMore =
      data.length >= 12 &&
      (html.includes(`/page/${p + 1}`) || /class="[^"]*pagination[^"]*"/i.test(html));
    const result = { data, page: p, hasMore };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  public async getSeries(params: { page?: number; genre?: string; sort?: string } = {}) {
    const p = Math.max(1, Number(params.page) || 1);
    const genre = params.genre || '';
    const sort = params.sort || 'latest';
    const cacheKey = `lk21_series_${sort}_${genre}_${p}`;
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    let pathUrl = sort === 'populer' ? '/populer' : '/latest';
    if (genre) pathUrl = `/genre/${encodeURIComponent(genre)}`;
    if (p > 1) pathUrl += `/page/${p}`;

    const html = await this.request(`${this.seriesBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'series');
    const hasMore =
      data.length >= 12 &&
      (html.includes(`/page/${p + 1}`) || /class="[^"]*pagination[^"]*"/i.test(html));
    const result = { data, page: p, hasMore };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  public async getTrending(params: { page?: number } = {}) {
    const p = Math.max(1, Number(params.page) || 1);
    const cacheKey = `lk21_trending_${p}`;
    const cached = this.getCached<any>(cacheKey);
    if (cached) return cached;

    const pathUrl = p > 1 ? `/populer/page/${p}` : '/populer';
    const html = await this.request(`${this.movieBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'movie');
    const result = { data, page: p, hasMore: data.length >= 12 };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  public getFilterOptions() {
    return { genres: LK21_GENRES };
  }

  public async search(query: string): Promise<{ results: FilmSeriesCatalogItem[] }> {
    const q = (query || '').trim();
    if (!q) return { results: [] };

    const cacheKey = `lk21_search_${q.toLowerCase()}`;
    const cached = this.getCached<{ results: FilmSeriesCatalogItem[] }>(cacheKey);
    if (cached) return cached;

    const url = `${this.searchApiUrl}?s=${encodeURIComponent(q)}`;
    const raw = await this.request(url, {
      headers: {
        Referer: `${this.movieBaseUrl}/`,
        Origin: this.movieBaseUrl,
        Accept: 'application/json, text/plain, */*',
      },
    });

    let parsed: any = {};
    try {
      parsed = JSON.parse(raw);
    } catch (_) {
      throw new Error('Gagal memproses hasil pencarian LK21.');
    }

    const list = Array.isArray(parsed.results)
      ? parsed.results
      : Array.isArray(parsed.data)
        ? parsed.data
        : [];
    const results: FilmSeriesCatalogItem[] = list
      .filter(
        (item: any) =>
          item && item.slug && (item.type === 'movie' || item.type === 'series' || !item.type),
      )
      .map((item: any) => {
        const isSeries =
          item.type === 'series' || Number(item.season) > 0 || Number(item.episode) > 0;
        let poster = item.poster || '';
        if (poster && !poster.startsWith('http')) {
          poster = `${this.thumbnailBase}${poster.replace(/^\/+/, '')}`;
        }
        const rawTitle = this.decodeHtml(item.title || item.slug);
        const cleanTitle = rawTitle
          .replace(/\s*-\s*Series\s*$/i, '')
          .replace(/\s*\(\d{4}\)\s*$/, '')
          .trim();
        const year = item.year ? String(item.year) : '';
        return {
          id: item.slug,
          slug: item.slug,
          title: cleanTitle || rawTitle,
          poster,
          posterPath: poster,
          backdropPath: poster,
          voteAverage: item.rating ? parseFloat(item.rating) : undefined,
          quality: item.quality || (isSeries && item.episode ? `Eps ${item.episode}` : 'HD'),
          releaseDate: year ? `${year}-01-01` : '',
          firstAirDate: isSeries && year ? `${year}-01-01` : '',
          year,
          runtimeText: item.runtime || '',
          episodeCount: item.episode ? parseInt(item.episode, 10) : null,
          numberOfSeasons: isSeries ? Math.max(1, parseInt(item.season, 10) || 1) : undefined,
          contentType: isSeries ? 'tv_series' : 'movie',
          type: isSeries ? 'series' : 'movie',
          isSeries,
          source: 'lk21',
        };
      });

    const out = { results };
    this.setCached(cacheKey, out, 180000);
    return out;
  }

  private async fetchPageWithRouting(slug: string, contentType = 'movie') {
    const clean = this.cleanSlug(slug);
    const preferSeries =
      contentType === 'tv_series' || contentType === 'series' || contentType === 'episode';
    const primaryBase = preferSeries ? this.seriesBaseUrl : this.movieBaseUrl;
    const secondaryBase = preferSeries ? this.movieBaseUrl : this.seriesBaseUrl;

    let html = await this.request(`${primaryBase}/${clean}`);
    let usedBase = primaryBase;

    if (
      /Mengalihkan ke nontondrama|\/nontondrama\?page=/i.test(html) &&
      !html.includes('season-data') &&
      !html.includes('id="main-player"')
    ) {
      html = await this.request(`${this.seriesBaseUrl}/${clean}`);
      usedBase = this.seriesBaseUrl;
    } else if (
      !html.includes('season-data') &&
      !html.includes('id="main-player"') &&
      !html.includes('class="movie-info"')
    ) {
      try {
        const altHtml = await this.request(`${secondaryBase}/${clean}`);
        if (
          altHtml.includes('season-data') ||
          altHtml.includes('id="main-player"') ||
          altHtml.includes('class="movie-info"')
        ) {
          html = altHtml;
          usedBase = secondaryBase;
        }
      } catch (_) {}
    }

    return { html, baseUrl: usedBase, slug: clean };
  }

  private parseServersFromHtml(html: string): ServerOption[] {
    const servers: ServerOption[] = [];
    const seen = new Set<string>();
    const linkRegex = /<a[^>]+data-url="([^"]+)"[^>]*data-server="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m: RegExpExecArray | null;

    while ((m = linkRegex.exec(html)) !== null) {
      const url = this.decodeHtml(m[1]);
      const name = this.stripTags(m[2]).toLowerCase();
      const label = this.stripTags(m[3]) || name.toUpperCase();
      if (url && name && !seen.has(`${name}|${url}`)) {
        seen.add(`${name}|${url}`);
        servers.push({ name, label, url, source: 'lk21' });
      }
    }

    if (servers.length === 0) {
      const optRegex = /<option[^>]+value="([^"]+)"[^>]*data-server="([^"]+)"[^>]*>([\s\S]*?)<\/option>/gi;
      while ((m = optRegex.exec(html)) !== null) {
        const url = this.decodeHtml(m[1]);
        const name = this.stripTags(m[2]).toLowerCase();
        const label = this.stripTags(m[3]) || name.toUpperCase();
        if (url && name && !seen.has(`${name}|${url}`)) {
          seen.add(`${name}|${url}`);
          servers.push({ name, label, url, source: 'lk21' });
        }
      }
    }

    const iframeMatch = html.match(/<iframe[^>]+id="main-player"[^>]+src="([^"]+)"/i);
    if (servers.length === 0 && iframeMatch) {
      const url = this.decodeHtml(iframeMatch[1]);
      const hostMatch = url.match(/\/iframe\d*\/([^/]+)\//i);
      const name = hostMatch ? hostMatch[1].toLowerCase() : 'p2p';
      servers.push({ name, label: name.toUpperCase(), url, source: 'lk21' });
    }

    return servers;
  }

  public async getDetail(slug: string, contentType = 'movie'): Promise<FilmSeriesDetail> {
    const clean = this.cleanSlug(slug);
    const cacheKey = `lk21_detail_${contentType}_${clean}`;
    const cached = this.getCached<FilmSeriesDetail>(cacheKey);
    if (cached) return cached;

    const { html, baseUrl } = await this.fetchPageWithRouting(clean, contentType);

    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const rawH1 = h1Match ? this.stripTags(h1Match[1]) : clean;
    const yearInTitle = rawH1.match(/\((\d{4})\)\s*$/);
    const title = rawH1.replace(/\s*\(\d{4}\)\s*$/, '').trim() || clean;

    let watchHistoryMeta: any = null;
    const whMatch = html.match(/<script[^>]*id="watch-history-data"[^>]*>([\s\S]*?)<\/script>/i);
    if (whMatch) {
      try {
        watchHistoryMeta = JSON.parse(whMatch[1].trim());
      } catch (_) {}
    }

    let seasonData: Record<string, any[]> | null = null;
    const seasonMatch = html.match(/<script[^>]*id="season-data"[^>]*>([\s\S]*?)<\/script>/i);
    if (seasonMatch) {
      try {
        seasonData = JSON.parse(seasonMatch[1].trim());
      } catch (_) {}
    }

    const isSeries =
      Boolean(seasonData && Object.keys(seasonData).length > 0) || baseUrl === this.seriesBaseUrl;

    const ratingMatch = html.match(/class="rating-number"[^>]*>([^<]+)</i);
    const voteAverage = ratingMatch
      ? parseFloat(ratingMatch[1])
      : watchHistoryMeta?.rating
        ? parseFloat(watchHistoryMeta.rating)
        : undefined;

    const infoTagMatch = html.match(
      /<div[^>]*class="info-tag"[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*class="tag-list"/i,
    );
    const infoTags = infoTagMatch
      ? [...infoTagMatch[1].matchAll(/<span>([\s\S]*?)<\/span>/gi)]
          .map((x) => this.stripTags(x[1]))
          .filter(Boolean)
      : [];

    const genres: Array<{ name: string; slug: string }> = [];
    const countries: string[] = [];
    const tagListMatch = html.match(/<div[^>]*class="tag-list"[^>]*>([\s\S]*?)<\/div>/i);
    if (tagListMatch) {
      for (const aMatch of tagListMatch[1].matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const href = aMatch[1];
        const name = this.stripTags(aMatch[2]);
        if (href.includes('/genre/')) {
          genres.push({
            name,
            slug: href.split('/genre/')[1]?.replace(/\/+$/, '') || name.toLowerCase(),
          });
        } else if (href.includes('/country/')) {
          countries.push(name);
        }
      }
    }

    const synMatch = html.match(/<div[^>]*class="synopsis[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    let overview = synMatch ? this.stripTags(synMatch[1]) : '';
    overview = overview.replace(/\s*Awards:.*$/i, '').trim();

    const posterMatch =
      html.match(/property="og:image"[^>]+content="([^"]+)"/i) ||
      html.match(/<div[^>]*class="[^"]*detail[^"]*"[\s\S]*?<img[^>]+src="([^"]+)"/i);
    const poster = watchHistoryMeta?.poster || (posterMatch ? this.decodeHtml(posterMatch[1]) : '');

    const cast: any[] = [];
    const directors: string[] = [];
    const ldMatches = [
      ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi),
    ];
    for (const ld of ldMatches) {
      try {
        const obj = JSON.parse(ld[1]);
        if (Array.isArray(obj.actor)) {
          obj.actor.forEach((a: any) => {
            if (a?.name) cast.push({ name: a.name, character: 'Pemeran' });
          });
        }
        if (Array.isArray(obj.director)) {
          obj.director.forEach((d: any) => {
            if (d?.name) directors.push(d.name);
          });
        }
      } catch (_) {}
    }

    const year = watchHistoryMeta?.year
      ? String(watchHistoryMeta.year)
      : yearInTitle
        ? yearInTitle[1]
        : '';
    const qualityTag =
      infoTags.find((t) => /WEBDL|BLURAY|HD|CAM|TS|1080p|720p|Complete|Ongoing/i.test(t)) || 'HD';
    const runtimeTag =
      infoTags.find((t) => /\d+h\s*\d+m|\d+\s*min/i.test(t)) || watchHistoryMeta?.runtime || '';

    const servers = this.parseServersFromHtml(html);

    let seasons: Array<{ seasonNumber: number; name: string; episodeCount: number }> = [];
    const episodesBySeason: Record<number, any[]> = {};
    if (seasonData) {
      const seasonKeys = Object.keys(seasonData).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      seasons = seasonKeys.map((sk) => {
        const sNum = parseInt(sk, 10) || 1;
        const eps = Array.isArray(seasonData![sk]) ? seasonData![sk] : [];
        episodesBySeason[sNum] = eps.map((ep: any) => ({
          id: ep.slug,
          slug: ep.slug,
          url: `${this.seriesBaseUrl}/${ep.slug}`,
          seasonNumber: ep.s || sNum,
          episodeNumber: ep.episode_no,
          title: ep.title || `Episode ${ep.episode_no}`,
          name: ep.title || `Episode ${ep.episode_no}`,
          source: 'lk21',
        }));
        return {
          seasonNumber: sNum,
          name: `Season ${sNum}`,
          episodeCount: eps.length,
        };
      });
    }

    const trailerMatch =
      html.match(/href="(https?:\/\/(?:www\.)?youtube\.com\/watch\?v=[^"]+)"/i) ||
      html.match(/src="(https?:\/\/(?:www\.)?youtube\.com\/embed\/[^"]+)"/i);

    const detail: FilmSeriesDetail = {
      id: clean,
      slug: clean,
      title,
      overview: overview || 'Sinopsis tidak tersedia.',
      synopsis: overview || 'Sinopsis tidak tersedia.',
      poster,
      posterPath: poster,
      backdropPath: poster,
      voteAverage: Number.isFinite(voteAverage) ? voteAverage : undefined,
      quality: qualityTag,
      runtimeText: runtimeTag,
      releaseDate: year ? `${year}-01-01` : '',
      firstAirDate: isSeries && year ? `${year}-01-01` : '',
      year,
      genres,
      countries,
      directors,
      cast: cast.slice(0, 10),
      contentType: isSeries ? 'tv_series' : 'movie',
      type: isSeries ? 'series' : 'movie',
      isSeries,
      numberOfSeasons: seasons.length || undefined,
      seasons,
      episodesBySeason,
      servers,
      trailerUrl: trailerMatch ? this.decodeHtml(trailerMatch[1]) : '',
      webUrl: `${baseUrl}/${clean}`,
      source: 'lk21',
    };

    this.setCached(cacheKey, detail, 300000);
    return detail;
  }

  public async resolveVideonodeEmbed(iframeUrl: string) {
    const parsed = new URL(iframeUrl);
    const parts = parsed.pathname.split('/').filter(Boolean);
    const id = parts[parts.length - 1];
    const host = parts.length >= 2 ? parts[parts.length - 2] : 'p2p';
    if (!id) throw new Error('ID player tidak ditemukan.');

    const apiRaw = await this.request('https://videonode.de/api.php', {
      method: 'POST',
      body: `host=${encodeURIComponent(host)}&id=${encodeURIComponent(id)}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Referer: iframeUrl,
        Origin: 'https://videonode.de',
        Accept: 'application/json, text/plain, */*',
      },
    });

    let apiJson: any;
    try {
      apiJson = JSON.parse(apiRaw);
    } catch (_) {
      throw new Error('Respons videonode.de tidak valid.');
    }

    if (!apiJson?.embedUrl) {
      throw new Error(`Tautan embed ${host.toUpperCase()} tidak ditemukan.`);
    }

    return {
      host: host.toLowerCase(),
      id,
      embedUrl: apiJson.embedUrl as string,
      iframeUrl,
    };
  }

  public async resolvePlaycdnStream(embedUrl: string) {
    const embedParsed = new URL(embedUrl);
    const playSlug = embedParsed.pathname.split('/').filter(Boolean).pop();
    if (!playSlug) throw new Error('Slug playcdn.de tidak valid.');

    const verifyUrl = `${embedParsed.origin}/verify/${encodeURIComponent(playSlug)}`;
    const verifyRaw = await this.request(verifyUrl, {
      headers: {
        Referer: embedUrl,
        Origin: embedParsed.origin,
        Accept: 'application/json, text/plain, */*',
      },
    });

    let verifyJson: any;
    try {
      verifyJson = JSON.parse(verifyRaw);
    } catch (_) {
      throw new Error('Respons verifikasi playcdn.de tidak valid.');
    }

    if (verifyJson?.status !== 'success' || !verifyJson?.fileUrl) {
      throw new Error(verifyJson?.message || 'Gagal memverifikasi stream playcdn.de.');
    }

    const fileUrl = String(verifyJson.fileUrl);
    return {
      streamUrl: fileUrl,
      title: verifyJson.title || '',
      poster: verifyJson.poster || '',
      referer: `${embedParsed.origin}/`,
      origin: embedParsed.origin,
      server: 'p2p',
      quality: '480p - 1080p',
      isHls: fileUrl.includes('.m3u8'),
    };
  }

  public async resolveStream(
    slug: string,
    { contentType = 'movie', preferredServer = 'cast', allowVerificationDialog = true } = {},
  ): Promise<Lk21ResolvedStream> {
    const clean = this.cleanSlug(slug);
    const { html, baseUrl } = await this.fetchPageWithRouting(clean, contentType);
    const servers = this.parseServersFromHtml(html);
    const pageUrl = `${baseUrl}/${clean}`;

    if (servers.length === 0) {
      const err: any = new Error('Server pemutar video tidak ditemukan pada halaman ini.');
      err.code = 'LK21_NO_SERVER';
      err.webUrl = pageUrl;
      throw err;
    }

    const normalizedPreferred = (preferredServer || 'cast').toLowerCase();
    const targetServer =
      servers.find((s) => s.name === normalizedPreferred) ||
      servers.find((s) => s.name === 'cast') ||
      servers.find((s) => s.name === 'p2p') ||
      servers[0];

    const rawServerUrl = targetServer.url || '';
    let downstreamEmbedUrl = rawServerUrl;
    let downstreamHost = targetServer.name;
    try {
      const isVideonode = /(?:^|\.)videonode\.de$/i.test(new URL(rawServerUrl).hostname);
      if (isVideonode) {
        const vn = await this.resolveVideonodeEmbed(rawServerUrl);
        downstreamEmbedUrl = vn.embedUrl;
        downstreamHost = vn.host || targetServer.name;
      }
    } catch (_) {}

    if (targetServer.name === 'p2p' || downstreamEmbedUrl.includes('playcdn.de')) {
      try {
        const resolved = await this.resolvePlaycdnStream(downstreamEmbedUrl);
        return {
          ...resolved,
          streamType: resolved.isHls ? 'hls' : 'direct',
          servers,
          webUrl: pageUrl,
        };
      } catch (err: any) {
        if (allowVerificationDialog && keiolBridge.isNative()) {
          const dlg = await keiolBridge.openVerificationDialog({
            url: downstreamEmbedUrl,
            title: 'Verifikasi Server - Klik Play & Selesaikan CAPTCHA',
            mode: 'lk21',
            embedOrigin: 'https://videonode.de',
            embedParent: rawServerUrl,
            pageReferer: 'https://videonode.de/',
          });
          if (dlg.verified && dlg.streamUrl) {
            const isHls = dlg.streamUrl.includes('.m3u8') || !/\.(mp4|webm|mkv)(\?|$)/i.test(dlg.streamUrl);
            return {
              streamUrl: dlg.streamUrl,
              streamType: isHls ? 'hls' : 'direct',
              referer: dlg.referer || 'https://playcdn.de/',
              origin: dlg.origin || 'https://playcdn.de',
              cookies: dlg.cookies || '',
              server: targetServer.name,
              quality: 'HD',
              isHls,
              servers,
              webUrl: pageUrl,
            };
          }
        }
        const wrapped: any = new Error(err.message || 'Gagal memuat stream P2P LK21.');
        wrapped.code = 'LK21_VERIFICATION_REQUIRED';
        wrapped.targetUrl = downstreamEmbedUrl;
        wrapped.webUrl = pageUrl;
        wrapped.servers = servers;
        throw wrapped;
      }
    }

    if (
      targetServer.name === 'hydrax' ||
      /abyssplayer\.com|abyss\.to|hydrax/i.test(downstreamEmbedUrl)
    ) {
      return {
        isIframe: true,
        streamType: 'iframe',
        rawEmbedUrl: downstreamEmbedUrl,
        streamUrl: downstreamEmbedUrl,
        referer: 'https://videonode.de/',
        origin: 'https://videonode.de',
        server: targetServer.name,
        quality: '480p - 1080p',
        servers,
        webUrl: pageUrl,
      };
    }

    // Other servers (e.g. cast / mfw09.org): interactive WebView verification dialog on Android
    if (allowVerificationDialog && keiolBridge.isNative()) {
      const dlg = await keiolBridge.openVerificationDialog({
        url: downstreamEmbedUrl,
        title: `Verifikasi Server ${targetServer.label || targetServer.name}`,
        mode: 'lk21',
        embedOrigin: 'https://videonode.de',
        embedParent: rawServerUrl,
        pageReferer: 'https://videonode.de/',
      });
      if (dlg.verified && dlg.streamUrl) {
        const isHls = dlg.streamUrl.includes('.m3u8') || !/\.(mp4|webm|mkv)(\?|$)/i.test(dlg.streamUrl);
        return {
          streamUrl: dlg.streamUrl,
          streamType: isHls ? 'hls' : 'direct',
          referer: dlg.referer || `${new URL(downstreamEmbedUrl).origin}/`,
          origin: dlg.origin || new URL(downstreamEmbedUrl).origin,
          cookies: dlg.cookies || '',
          server: downstreamHost || targetServer.name,
          quality: '1080p',
          isHls,
          servers,
          webUrl: pageUrl,
        };
      }
    }

    // Fallback to isolated iframe embed if verification dialog wasn't captured
    return {
      isIframe: true,
      streamType: 'iframe',
      rawEmbedUrl: downstreamEmbedUrl,
      streamUrl: downstreamEmbedUrl,
      referer: 'https://videonode.de/',
      origin: 'https://videonode.de',
      server: downstreamHost || targetServer.name,
      quality: 'Auto',
      servers,
      webUrl: pageUrl,
    };
  }
}

export const lk21Service = new Lk21Service();
export default lk21Service;
