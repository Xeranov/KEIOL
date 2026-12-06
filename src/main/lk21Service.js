/**
 * LK21 & Nontondrama Movie/Series Service
 * Connects to tv13.lk21official.cc (Movies), tv1.nontondrama.vip (Series),
 * gudangvape.com (JSON Search), and resolves video streams via videonode.de -> playcdn.de.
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

const MOVIE_BASE_URL = 'https://tv13.lk21official.cc';
const SERIES_BASE_URL = 'https://tv1.nontondrama.vip';
const SEARCH_API_URL = 'https://gudangvape.com/search.php';
const THUMBNAIL_BASE = 'https://poster.assetsy.de/wp-content/uploads/';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const LK21_GENRES = [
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
  { slug: 'western', name: 'Western' }
];

class Lk21Service {
  constructor() {
    this.movieBaseUrl = MOVIE_BASE_URL;
    this.seriesBaseUrl = SERIES_BASE_URL;
    this.searchApiUrl = SEARCH_API_URL;
    this.thumbnailBase = THUMBNAIL_BASE;
    this.cookiePath = this.getCookiePath();
    this.ensureCookieFile();
    this.cache = new Map();
    this.inFlightGets = new Map();
    this._activeRequests = 0;
    this._reqQueue = [];
    this._maxConcurrency = 3;
    this._minSpacingMs = 120;
    this._lastReqAt = 0;
    this.verificationWindow = null;
  }

  getCookiePath() {
    let dir = os.tmpdir();
    if (electronApp && typeof electronApp.getPath === 'function') {
      try {
        dir = electronApp.getPath('userData');
      } catch (e) {}
    }
    return path.join(dir, 'vidplayer_lk21_cookies.txt');
  }

  ensureCookieFile() {
    try {
      if (!fs.existsSync(this.cookiePath)) {
        fs.writeFileSync(this.cookiePath, '', 'utf8');
      }
    } catch (e) {
      console.warn('[LK21] Could not initialize cookie jar:', e.message);
    }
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
          const waitUntil = this._lastReqAt + this._minSpacingMs;
          if (waitUntil > now) {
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

  request(url, { method = 'GET', body = null, headers = {}, timeoutMs = 20000, useCookies = true } = {}) {
    const isDedupableGet = method === 'GET' && !body;
    const dedupKey = isDedupableGet ? `${url}|${headers.Referer || ''}` : null;
    if (dedupKey && this.inFlightGets.has(dedupKey)) {
      return this.inFlightGets.get(dedupKey);
    }

    const promise = this._enqueueRequest(() => new Promise((resolve, reject) => {
      const args = [
        '-sS',
        '-L',
        '--compressed',
        '-X', method,
        '-m', String(Math.ceil(timeoutMs / 1000)),
        '-w', '\n__HTTP_CODE__:%{http_code}',
        '-H', `User-Agent: ${USER_AGENT}`,
        '-H', 'Accept-Language: id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
      ];

      if (useCookies && this.cookiePath) {
        args.push('-b', this.cookiePath, '-c', this.cookiePath);
      }

      if (headers.Accept) {
        args.push('-H', `Accept: ${headers.Accept}`);
      } else {
        args.push('-H', 'Accept: text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8');
      }

      for (const [k, v] of Object.entries(headers)) {
        if (k.toLowerCase() === 'accept') continue;
        args.push('-H', `${k}: ${v}`);
      }

      if (body !== null && body !== undefined) {
        args.push('--data-raw', typeof body === 'string' ? body : JSON.stringify(body));
      }

      args.push(url);

      execFile('curl.exe', args, { maxBuffer: 15 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) {
          return reject(new Error(`Gagal terhubung ke server LK21: ${stderr || err.message}`));
        }

        const marker = '\n__HTTP_CODE__:';
        const markerIdx = stdout.lastIndexOf(marker);
        let statusCode = 200;
        let responseText = stdout;
        if (markerIdx !== -1) {
          statusCode = parseInt(stdout.slice(markerIdx + marker.length).trim(), 10) || 200;
          responseText = stdout.slice(0, markerIdx);
        }

        if (statusCode === 403 || statusCode === 503) {
          if (/cf-challenge|challenge-platform|just a moment|attention required|turnstile/i.test(responseText)) {
            const challengeErr = new Error('LK21_VERIFICATION_REQUIRED: Situs membutuhkan verifikasi browser.');
            challengeErr.code = 'LK21_VERIFICATION_REQUIRED';
            challengeErr.targetUrl = url;
            return reject(challengeErr);
          }
        }

        if (statusCode < 200 || statusCode >= 400) {
          return reject(new Error(`Server LK21 mengembalikan status HTTP ${statusCode}`));
        }

        resolve(responseText);
      });
    }));

    if (dedupKey) {
      this.inFlightGets.set(dedupKey, promise);
      promise.finally(() => {
        if (this.inFlightGets.get(dedupKey) === promise) {
          this.inFlightGets.delete(dedupKey);
        }
      });
    }

    return promise;
  }

  getCached(key) {
    const item = this.cache.get(key);
    if (item && item.expiresAt > Date.now()) {
      return item.value;
    }
    if (item) this.cache.delete(key);
    return null;
  }

  setCached(key, value, ttlMs = 300000) {
    this.cache.set(key, { value, expiresAt: Date.now() + ttlMs });
  }

  decodeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#039;|&#39;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&#(\d+);/g, (_m, d) => String.fromCharCode(parseInt(d, 10)));
  }

  stripTags(str) {
    if (!str) return '';
    return this.decodeHtml(String(str).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  }

  cleanSlug(href) {
    if (!href) return '';
    return String(href)
      .replace(/^https?:\/\/[^/]+/i, '')
      .replace(/^\/+|\/+$/g, '')
      .split('?')[0];
  }

  parseArticles(html, defaultType = 'movie') {
    if (!html) return [];
    const items = [];
    const seenSlugs = new Set();
    const articleRegex = /<article[\s\S]*?<\/article>/gi;
    let match;

    while ((match = articleRegex.exec(html)) !== null) {
      const block = match[0];
      const hrefMatch = block.match(/<a[^>]+href="([^"]+)"/i);
      if (!hrefMatch) continue;

      const rawHref = hrefMatch[1];
      if (!rawHref || rawHref === '#' || rawHref.includes('/genre/') || rawHref.includes('/country/') || rawHref.includes('/year/')) {
        continue;
      }

      const slug = this.cleanSlug(rawHref);
      if (!slug || seenSlugs.has(slug)) continue;
      seenSlugs.add(slug);

      const titleMatch = block.match(/<h3[^>]*class="[^"]*poster-title[^"]*"[^>]*>([\s\S]*?)<\/h3>/i) ||
                         block.match(/alt="([^"]+)"/i);
      const title = titleMatch ? this.stripTags(titleMatch[1]).replace(/\s*\(\d{4}\)\s*$/, '') : slug;

      const imgSrcMatch = block.match(/<img[^>]+data-src="([^"]+)"/i) ||
                          block.match(/<img[^>]+src="([^"]+)"/i);
      let poster = imgSrcMatch ? this.decodeHtml(imgSrcMatch[1]) : '';
      if (poster.startsWith('//')) poster = `https:${poster}`;
      else if (poster && !poster.startsWith('http')) {
        poster = `${this.thumbnailBase}${poster.replace(/^\/+/, '')}`;
      }

      const ratingMatch = block.match(/<span[^>]*itemprop="ratingValue"[^>]*>([^<]+)<\/span>/i) ||
                          block.match(/<span[^>]*class="[^"]*rating[^"]*"[^>]*>[\s\S]*?(\d+(?:\.\d+)?)/i);
      const voteAverage = ratingMatch ? parseFloat(ratingMatch[1]) : null;

      const yearMatch = block.match(/<span[^>]*class="[^"]*year[^"]*"[^>]*>(\d{4})<\/span>/i);
      const year = yearMatch ? yearMatch[1] : '';

      const episodeMatch = block.match(/<span[^>]*class="[^"]*episode[^"]*"[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>/i);
      const seasonBadgeMatch = block.match(/<span[^>]*class="[^"]*duration[^"]*"[^>]*>\s*S\.(\d+)\s*<\/span>/i);
      const qualityMatch = block.match(/<span[^>]*class="[^"]*label[^"]*"[^>]*>([^<]+)<\/span>/i);
      const durationMatch = block.match(/<span[^>]*class="[^"]*duration[^"]*"[^>]*>(\d{1,2}:\d{2})<\/span>/i);

      const isSeries = Boolean(episodeMatch || seasonBadgeMatch || defaultType === 'series' || /Nonton series/i.test(block));
      const genreAttr = block.match(/<meta[^>]+itemprop="genre"[^>]+content="([^"]+)"/i);
      const genreDiv = block.match(/<div[^>]*class="[^"]*genre[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      const genreText = genreAttr ? this.decodeHtml(genreAttr[1]) : (genreDiv ? this.stripTags(genreDiv[1]) : '');
      const genres = genreText
        ? genreText.split(',').map(g => g.trim()).filter(Boolean).map(name => ({ name, slug: name.toLowerCase().replace(/\s+/g, '-') }))
        : [];

      const quality = qualityMatch ? this.stripTags(qualityMatch[1]) : (isSeries ? `Eps ${episodeMatch?.[1] || ''}`.trim() : 'HD');

      items.push({
        id: slug,
        slug,
        title,
        poster,
        posterPath: poster,
        backdropPath: poster,
        voteAverage: Number.isFinite(voteAverage) ? voteAverage : null,
        quality: quality || 'HD',
        releaseDate: year ? `${year}-01-01` : '',
        firstAirDate: isSeries && year ? `${year}-01-01` : '',
        year,
        runtimeText: durationMatch ? durationMatch[1] : '',
        episodeCount: episodeMatch ? parseInt(episodeMatch[1], 10) : null,
        numberOfSeasons: seasonBadgeMatch ? parseInt(seasonBadgeMatch[1], 10) : (isSeries ? 1 : undefined),
        genres,
        contentType: isSeries ? 'tv_series' : 'movie',
        isSeries,
        source: 'lk21'
      });
    }

    return items;
  }

  extractSectionArticles(html, sectionMarkerRegex, defaultType = 'movie') {
    const m = html.match(sectionMarkerRegex);
    if (!m) return [];
    return this.parseArticles(m[1], defaultType);
  }

  async getHome() {
    const cacheKey = 'lk21_home';
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const [movieHomeRes, seriesHomeRes] = await Promise.allSettled([
      this.request(`${this.movieBaseUrl}/`),
      this.request(`${this.seriesBaseUrl}/`)
    ]);

    const movieHtml = movieHomeRes.status === 'fulfilled' ? movieHomeRes.value : '';
    const seriesHtml = seriesHomeRes.status === 'fulfilled' ? seriesHomeRes.value : '';

    if (!movieHtml && !seriesHtml) {
      const firstErr = movieHomeRes.reason || seriesHomeRes.reason;
      throw firstErr || new Error('Gagal memuat katalog LK21.');
    }

    const featuredBlock = movieHtml.match(/id="featured-slider"[^>]*>([\s\S]*?)<\/ul>/i);
    const featured = featuredBlock ? this.parseArticles(featuredBlock[1], 'movie') : [];

    const latestMoviesBlock = movieHtml.match(/data-type="latest-movies"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    let latestMovies = latestMoviesBlock ? this.parseArticles(latestMoviesBlock[1], 'movie') : [];
    if (latestMovies.length === 0 && movieHtml) {
      latestMovies = this.parseArticles(movieHtml, 'movie').filter(i => !i.isSeries).slice(0, 24);
    }

    const latestSeriesBlock = seriesHtml.match(/data-type="latest-series"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    let latestSeries = latestSeriesBlock ? this.parseArticles(latestSeriesBlock[1], 'series') : [];
    if (latestSeries.length === 0 && seriesHtml) {
      latestSeries = this.parseArticles(seriesHtml, 'series').slice(0, 24);
    }

    const popularMoviesBlock = movieHtml.match(/aria-label="TOP BULAN INI"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    const popularMovies = popularMoviesBlock ? this.parseArticles(popularMoviesBlock[1], 'movie') : featured.slice(0, 15);

    const drakorBlock = seriesHtml.match(/data-type="latest-korea"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i) ||
                        movieHtml.match(/data-type="latest-korea"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    const koreaSeries = drakorBlock ? this.parseArticles(drakorBlock[1], 'series') : [];

    const actionBlock = movieHtml.match(/data-type="latest-action"[\s\S]*?<ul[^>]*class="sliders"[^>]*>([\s\S]*?)<\/ul>/i);
    const actionMovies = actionBlock ? this.parseArticles(actionBlock[1], 'movie') : [];

    const result = {
      featured: featured.length > 0 ? featured : latestMovies.slice(0, 10),
      trending: popularMovies.length > 0 ? popularMovies : featured,
      movies: latestMovies,
      series: latestSeries,
      koreaSeries,
      actionMovies
    };

    this.setCached(cacheKey, result, 180000);
    return result;
  }

  async getMovies({ page = 1, genre = '', sort = 'latest' } = {}) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const cacheKey = `lk21_movies_${sort}_${genre}_${p}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    let pathUrl = sort === 'populer' ? '/populer' : '/latest';
    if (genre) {
      pathUrl = `/genre/${encodeURIComponent(genre)}`;
    }
    if (p > 1) {
      pathUrl += `/page/${p}`;
    }

    const html = await this.request(`${this.movieBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'movie');
    const hasMore = data.length >= 12 && (html.includes(`/page/${p + 1}`) || /class="[^"]*pagination[^"]*"/i.test(html));
    const result = { data, page: p, hasMore };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  async getSeries({ page = 1, genre = '', sort = 'latest' } = {}) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const cacheKey = `lk21_series_${sort}_${genre}_${p}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    let pathUrl = sort === 'populer' ? '/populer' : '/latest';
    if (genre) {
      pathUrl = `/genre/${encodeURIComponent(genre)}`;
    }
    if (p > 1) {
      pathUrl += `/page/${p}`;
    }

    const html = await this.request(`${this.seriesBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'series');
    const hasMore = data.length >= 12 && (html.includes(`/page/${p + 1}`) || /class="[^"]*pagination[^"]*"/i.test(html));
    const result = { data, page: p, hasMore };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  async getTrending({ page = 1 } = {}) {
    const p = Math.max(1, parseInt(page, 10) || 1);
    const cacheKey = `lk21_trending_${p}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const pathUrl = p > 1 ? `/populer/page/${p}` : '/populer';
    const html = await this.request(`${this.movieBaseUrl}${pathUrl}`);
    const data = this.parseArticles(html, 'movie');
    const result = { data, page: p, hasMore: data.length >= 12 };
    this.setCached(cacheKey, result, 180000);
    return result;
  }

  getFilterOptions() {
    return {
      genres: LK21_GENRES
    };
  }

  async search(query) {
    const q = (query || '').trim();
    if (!q) return { results: [] };

    const cacheKey = `lk21_search_${q.toLowerCase()}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const url = `${this.searchApiUrl}?s=${encodeURIComponent(q)}`;
    const raw = await this.request(url, {
      headers: {
        'Referer': `${this.movieBaseUrl}/`,
        'Origin': this.movieBaseUrl,
        'Accept': 'application/json, text/plain, */*'
      },
      useCookies: false
    });

    let parsed = {};
    try {
      parsed = JSON.parse(raw);
    } catch (e) {
      throw new Error('Gagal memproses hasil pencarian LK21.');
    }

    const list = Array.isArray(parsed.results)
      ? parsed.results
      : (Array.isArray(parsed.data) ? parsed.data : []);
    const results = list
      .filter(item => item && item.slug && (item.type === 'movie' || item.type === 'series' || !item.type))
      .map(item => {
        const isSeries = item.type === 'series' || Number(item.season) > 0 || Number(item.episode) > 0;
        let poster = item.poster || '';
        if (poster && !poster.startsWith('http')) {
          poster = `${this.thumbnailBase}${poster.replace(/^\/+/, '')}`;
        }
        const rawTitle = this.decodeHtml(item.title || item.slug);
        const cleanTitle = rawTitle.replace(/\s*-\s*Series\s*$/i, '').replace(/\s*\(\d{4}\)\s*$/, '').trim();
        const year = item.year ? String(item.year) : '';
        return {
          id: item.slug,
          slug: item.slug,
          title: cleanTitle || rawTitle,
          poster,
          posterPath: poster,
          backdropPath: poster,
          voteAverage: item.rating ? parseFloat(item.rating) : null,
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
          source: 'lk21'
        };
      });

    const out = { results };
    this.setCached(cacheKey, out, 180000);
    return out;
  }

  async fetchPageWithRouting(slug, contentType = 'movie') {
    const clean = this.cleanSlug(slug);
    const preferSeries = contentType === 'tv_series' || contentType === 'series' || contentType === 'episode';
    const primaryBase = preferSeries ? this.seriesBaseUrl : this.movieBaseUrl;
    const secondaryBase = preferSeries ? this.movieBaseUrl : this.seriesBaseUrl;

    let html = await this.request(`${primaryBase}/${clean}`);
    let usedBase = primaryBase;

    if (/Mengalihkan ke nontondrama|\/nontondrama\?page=/i.test(html) && !html.includes('season-data') && !html.includes('id="main-player"')) {
      html = await this.request(`${this.seriesBaseUrl}/${clean}`);
      usedBase = this.seriesBaseUrl;
    } else if (!html.includes('season-data') && !html.includes('id="main-player"') && !html.includes('class="movie-info"')) {
      try {
        const altHtml = await this.request(`${secondaryBase}/${clean}`);
        if (altHtml.includes('season-data') || altHtml.includes('id="main-player"') || altHtml.includes('class="movie-info"')) {
          html = altHtml;
          usedBase = secondaryBase;
        }
      } catch (e) {}
    }

    return { html, baseUrl: usedBase, slug: clean };
  }

  parseServersFromHtml(html) {
    const servers = [];
    const seen = new Set();
    const linkRegex = /<a[^>]+data-url="([^"]+)"[^>]*data-server="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
    let m;
    while ((m = linkRegex.exec(html)) !== null) {
      const url = this.decodeHtml(m[1]);
      const name = this.stripTags(m[2]).toLowerCase();
      const label = this.stripTags(m[3]) || name.toUpperCase();
      if (url && name && !seen.has(`${name}|${url}`)) {
        seen.add(`${name}|${url}`);
        servers.push({ name, label, url });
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
          servers.push({ name, label, url });
        }
      }
    }

    const iframeMatch = html.match(/<iframe[^>]+id="main-player"[^>]+src="([^"]+)"/i);
    if (servers.length === 0 && iframeMatch) {
      const url = this.decodeHtml(iframeMatch[1]);
      const hostMatch = url.match(/\/iframe\d*\/([^/]+)\//i);
      const name = hostMatch ? hostMatch[1].toLowerCase() : 'p2p';
      servers.push({ name, label: name.toUpperCase(), url });
    }

    return servers;
  }

  async getDetail(slug, contentType = 'movie') {
    const clean = this.cleanSlug(slug);
    const cacheKey = `lk21_detail_${contentType}_${clean}`;
    const cached = this.getCached(cacheKey);
    if (cached) return cached;

    const { html, baseUrl } = await this.fetchPageWithRouting(clean, contentType);

    const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const rawH1 = h1Match ? this.stripTags(h1Match[1]) : clean;
    const yearInTitle = rawH1.match(/\((\d{4})\)\s*$/);
    const title = rawH1.replace(/\s*\(\d{4}\)\s*$/, '').trim() || clean;

    let watchHistoryMeta = null;
    const whMatch = html.match(/<script[^>]*id="watch-history-data"[^>]*>([\s\S]*?)<\/script>/i);
    if (whMatch) {
      try {
        watchHistoryMeta = JSON.parse(whMatch[1].trim());
      } catch (e) {}
    }

    let seasonData = null;
    const seasonMatch = html.match(/<script[^>]*id="season-data"[^>]*>([\s\S]*?)<\/script>/i);
    if (seasonMatch) {
      try {
        seasonData = JSON.parse(seasonMatch[1].trim());
      } catch (e) {}
    }

    const isSeries = Boolean(seasonData && Object.keys(seasonData).length > 0) || baseUrl === this.seriesBaseUrl;

    const ratingMatch = html.match(/class="rating-number"[^>]*>([^<]+)</i);
    const voteAverage = ratingMatch ? parseFloat(ratingMatch[1]) : (watchHistoryMeta?.rating ? parseFloat(watchHistoryMeta.rating) : null);

    const infoTagMatch = html.match(/<div[^>]*class="info-tag"[^>]*>([\s\S]*?)<\/div>\s*<div[^>]*class="tag-list"/i);
    const infoTags = infoTagMatch
      ? [...infoTagMatch[1].matchAll(/<span>([\s\S]*?)<\/span>/gi)].map(x => this.stripTags(x[1])).filter(Boolean)
      : [];

    const genres = [];
    const countries = [];
    const tagListMatch = html.match(/<div[^>]*class="tag-list"[^>]*>([\s\S]*?)<\/div>/i);
    if (tagListMatch) {
      for (const aMatch of tagListMatch[1].matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)) {
        const href = aMatch[1];
        const name = this.stripTags(aMatch[2]);
        if (href.includes('/genre/')) {
          genres.push({ name, slug: href.split('/genre/')[1]?.replace(/\/+$/, '') || name.toLowerCase() });
        } else if (href.includes('/country/')) {
          countries.push(name);
        }
      }
    }

    const synMatch = html.match(/<div[^>]*class="synopsis[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
    let overview = synMatch ? this.stripTags(synMatch[1]) : '';
    overview = overview.replace(/\s*Awards:.*$/i, '').trim();

    const posterMatch = html.match(/property="og:image"[^>]+content="([^"]+)"/i) ||
                        html.match(/<div[^>]*class="[^"]*detail[^"]*"[\s\S]*?<img[^>]+src="([^"]+)"/i);
    const poster = watchHistoryMeta?.poster || (posterMatch ? this.decodeHtml(posterMatch[1]) : '');

    const cast = [];
    const directors = [];
    const ldMatches = [...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)];
    for (const ld of ldMatches) {
      try {
        const obj = JSON.parse(ld[1]);
        if (Array.isArray(obj.actor)) {
          obj.actor.forEach(a => {
            if (a?.name) cast.push({ name: a.name, character: 'Pemeran' });
          });
        }
        if (Array.isArray(obj.director)) {
          obj.director.forEach(d => {
            if (d?.name) directors.push(d.name);
          });
        }
      } catch (e) {}
    }

    const year = watchHistoryMeta?.year ? String(watchHistoryMeta.year) : (yearInTitle ? yearInTitle[1] : '');
    const qualityTag = infoTags.find(t => /WEBDL|BLURAY|HD|CAM|TS|1080p|720p|Complete|Ongoing/i.test(t)) || 'HD';
    const runtimeTag = infoTags.find(t => /\d+h\s*\d+m|\d+\s*min/i.test(t)) || watchHistoryMeta?.runtime || '';

    const servers = this.parseServersFromHtml(html);

    let seasons = [];
    const episodesBySeason = {};
    if (seasonData) {
      const seasonKeys = Object.keys(seasonData).sort((a, b) => parseInt(a, 10) - parseInt(b, 10));
      seasons = seasonKeys.map(sk => {
        const sNum = parseInt(sk, 10) || 1;
        const eps = Array.isArray(seasonData[sk]) ? seasonData[sk] : [];
        episodesBySeason[sNum] = eps.map(ep => ({
          id: ep.slug,
          slug: ep.slug,
          seasonNumber: ep.s || sNum,
          episodeNumber: ep.episode_no,
          name: ep.title || `Episode ${ep.episode_no}`,
          source: 'lk21'
        }));
        return {
          seasonNumber: sNum,
          name: `Season ${sNum}`,
          episodeCount: eps.length
        };
      });
    }

    const trailerMatch = html.match(/href="(https?:\/\/(?:www\.)?youtube\.com\/watch\?v=[^"]+)"/i) ||
                         html.match(/src="(https?:\/\/(?:www\.)?youtube\.com\/embed\/[^"]+)"/i);

    const detail = {
      id: clean,
      slug: clean,
      title,
      overview: overview || 'Sinopsis tidak tersedia.',
      poster,
      posterPath: poster,
      backdropPath: poster,
      voteAverage: Number.isFinite(voteAverage) ? voteAverage : null,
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
      isSeries,
      numberOfSeasons: seasons.length || undefined,
      seasons,
      episodesBySeason,
      servers,
      trailerUrl: trailerMatch ? this.decodeHtml(trailerMatch[1]) : '',
      webUrl: `${baseUrl}/${clean}`,
      source: 'lk21'
    };

    this.setCached(cacheKey, detail, 300000);
    return detail;
  }

  async resolveVideonodeEmbed(iframeUrl) {
    const parsed = new URL(iframeUrl);
    const parts = parsed.pathname.split('/').filter(Boolean);
    // Expected path: /iframe3/<host>/<id>
    const id = parts[parts.length - 1];
    const host = parts.length >= 2 ? parts[parts.length - 2] : 'p2p';
    if (!id) {
      throw new Error('ID player tidak ditemukan.');
    }

    const apiRaw = await this.request('https://videonode.de/api.php', {
      method: 'POST',
      body: `host=${encodeURIComponent(host)}&id=${encodeURIComponent(id)}`,
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Referer': iframeUrl,
        'Origin': 'https://videonode.de',
        'Accept': 'application/json, text/plain, */*'
      }
    });

    let apiJson;
    try {
      apiJson = JSON.parse(apiRaw);
    } catch (e) {
      throw new Error('Respons videonode.de tidak valid.');
    }

    if (!apiJson?.embedUrl) {
      throw new Error(`Tautan embed ${host.toUpperCase()} tidak ditemukan.`);
    }

    return {
      host: host.toLowerCase(),
      id,
      embedUrl: apiJson.embedUrl,
      iframeUrl
    };
  }

  async resolvePlaycdnStream(embedUrl) {
    const embedParsed = new URL(embedUrl);
    const playSlug = embedParsed.pathname.split('/').filter(Boolean).pop();
    if (!playSlug) {
      throw new Error('Slug playcdn.de tidak valid.');
    }

    const verifyUrl = `${embedParsed.origin}/verify/${encodeURIComponent(playSlug)}`;
    const verifyRaw = await this.request(verifyUrl, {
      headers: {
        'Referer': embedUrl,
        'Origin': embedParsed.origin,
        'Accept': 'application/json, text/plain, */*'
      }
    });

    let verifyJson;
    try {
      verifyJson = JSON.parse(verifyRaw);
    } catch (e) {
      throw new Error('Respons verifikasi playcdn.de tidak valid.');
    }

    if (verifyJson?.status !== 'success' || !verifyJson?.fileUrl) {
      throw new Error(verifyJson?.message || 'Gagal memverifikasi stream playcdn.de.');
    }

    return {
      streamUrl: verifyJson.fileUrl,
      title: verifyJson.title || '',
      poster: verifyJson.poster || '',
      referer: `${embedParsed.origin}/`,
      origin: embedParsed.origin,
      server: 'p2p',
      quality: '480p',
      isHls: verifyJson.fileUrl.includes('.m3u8')
    };
  }

  async resolveP2pStream(iframeUrl) {
    const { embedUrl } = await this.resolveVideonodeEmbed(iframeUrl);
    return await this.resolvePlaycdnStream(embedUrl);
  }

  async resolveStream(slug, { contentType = 'movie', preferredServer = 'p2p' } = {}) {
    const clean = this.cleanSlug(slug);
    const { html, baseUrl } = await this.fetchPageWithRouting(clean, contentType);
    const servers = this.parseServersFromHtml(html);
    const pageUrl = `${baseUrl}/${clean}`;

    if (servers.length === 0) {
      const err = new Error('Server pemutar video tidak ditemukan pada halaman ini.');
      err.code = 'LK21_NO_SERVER';
      err.webUrl = pageUrl;
      throw err;
    }

    const targetServer =
      servers.find(s => s.name === preferredServer) ||
      servers.find(s => s.name === 'p2p') ||
      servers[0];

    let downstreamEmbedUrl = targetServer.url;
    let downstreamHost = targetServer.name;
    const isVideonode = /(?:^|\.)videonode\.de$/i.test(new URL(targetServer.url).hostname);

    if (isVideonode) {
      const vn = await this.resolveVideonodeEmbed(targetServer.url);
      downstreamEmbedUrl = vn.embedUrl;
      downstreamHost = vn.host || targetServer.name;
    }

    if (targetServer.name === 'p2p' || downstreamEmbedUrl.includes('playcdn.de')) {
      try {
        const resolved = await this.resolvePlaycdnStream(downstreamEmbedUrl);
        debugLog('LK21', `Resolved P2P stream for ${clean}`, { streamUrl: resolved.streamUrl });
        return {
          ...resolved,
          servers,
          webUrl: pageUrl
        };
      } catch (err) {
        if (err.code === 'LK21_VERIFICATION_REQUIRED') {
          err.webUrl = pageUrl;
          err.targetUrl = downstreamEmbedUrl;
          err.embedParent = targetServer.url;
          err.embedOrigin = 'https://videonode.de';
          err.serverName = targetServer.name;
          err.servers = servers;
          throw err;
        }
        const wrapped = new Error(err.message || 'Gagal memuat stream P2P LK21.');
        wrapped.code = 'LK21_VERIFICATION_REQUIRED';
        wrapped.targetUrl = downstreamEmbedUrl;
        wrapped.embedParent = targetServer.url;
        wrapped.embedOrigin = 'https://videonode.de';
        wrapped.serverName = targetServer.name;
        wrapped.webUrl = pageUrl;
        wrapped.servers = servers;
        throw wrapped;
      }
    }

    // Hydrax (abyssplayer.com) uses an in-browser ServiceWorker player with built-in 480p/720p/1080p
    if (targetServer.name === 'hydrax' || /abyssplayer\.com|abyss\.to|hydrax/i.test(downstreamEmbedUrl)) {
      debugLog('LK21', `Resolved Hydrax iframe embed for ${clean}`, { embedUrl: downstreamEmbedUrl });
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
        webUrl: pageUrl
      };
    }

    // Other servers (e.g. cast / mfw09.org) require interactive browser CAPTCHA verification.
    // Pass the resolved embedUrl directly (never videonode.de/iframe3/*, which framebusts to lk21.de).
    const verifyErr = new Error(`Server ${targetServer.label || targetServer.name} membutuhkan verifikasi CAPTCHA.`);
    verifyErr.code = 'LK21_VERIFICATION_REQUIRED';
    verifyErr.targetUrl = downstreamEmbedUrl;
    verifyErr.embedParent = targetServer.url;
    verifyErr.embedOrigin = 'https://videonode.de';
    verifyErr.serverName = downstreamHost || targetServer.name;
    verifyErr.webUrl = pageUrl;
    verifyErr.servers = servers;
    throw verifyErr;
  }

  /**
   * Opens a visible Electron BrowserWindow on partition 'persist:lk21' so the user can solve
   * an interactive captcha (e.g. Cast/mfw09.org) while capturing the verified .m3u8 / .mp4 stream.
   */
  async openVerificationWindow(targetUrl = '', metaOrReferer = '') {
    const { app, BrowserWindow } = require('electron');
    if (!app.isReady()) {
      await app.whenReady();
    }

    const meta = (metaOrReferer && typeof metaOrReferer === 'object')
      ? metaOrReferer
      : { pageReferer: typeof metaOrReferer === 'string' ? metaOrReferer : '' };

    const url = targetUrl && targetUrl.startsWith('http') ? targetUrl : this.movieBaseUrl;
    const targetParsed = new URL(url);
    const embedOrigin = meta.embedOrigin || 'https://videonode.de';
    const embedParent = meta.embedParent || '';
    const pageReferer = meta.pageReferer || `${embedOrigin}/`;

    if (this.verificationWindow && !this.verificationWindow.isDestroyed()) {
      try {
        this.verificationWindow.hide();
        this.verificationWindow.close();
      } catch (e) {}
    }

    const win = new BrowserWindow({
      show: true,
      width: 1000,
      height: 700,
      title: 'Verifikasi Server LK21 - Klik Play & Selesaikan Verifikasi CAPTCHA',
      autoHideMenuBar: true,
      webPreferences: {
        partition: 'persist:lk21',
        contextIsolation: true,
        nodeIntegration: false
      }
    });

    this.verificationWindow = win;
    const ses = win.webContents.session;
    const wcId = win.webContents.id;

    return await new Promise((resolve) => {
      let finished = false;
      let capturedStream = null;
      let capturedHeaders = null;
      const reqHeadersById = new Map();

      const cleanupListeners = () => {
        try {
          ses.webRequest.onBeforeSendHeaders(null);
          ses.webRequest.onHeadersReceived(null);
          ses.webRequest.onBeforeRequest(null);
          ses.webRequest.onSendHeaders(null);
        } catch (e) {}
      };

      const finish = (result) => {
        if (finished) return;
        finished = true;
        cleanupListeners();
        if (this.verificationWindow === win) {
          this.verificationWindow = null;
        }
        resolve(result);
        // Defer graceful window close off the synchronous webRequest/Mojo stack to avoid WidgetHost errors
        if (!win.isDestroyed()) {
          try { win.hide(); } catch (e) {}
          setImmediate(() => {
            if (!win.isDestroyed()) {
              try { win.close(); } catch (e) {}
            }
          });
        }
      };

      const inspectAndFinish = async () => {
        if (finished || !capturedStream) return;
        let finalStream = capturedStream;
        let availableQualities = [];

        // If JWPlayer inside the embed exposes multiple quality sources, prefer the highest resolution (1080p/720p)
        try {
          if (!win.isDestroyed()) {
            for (const frame of win.webContents.mainFrame.framesInSubtree) {
              const sources = await frame.executeJavaScript(`(() => {
                try {
                  if (typeof jwplayer === 'function') {
                    const pl = jwplayer().getPlaylist && jwplayer().getPlaylist();
                    const s = pl && pl[0] && (pl[0].allSources || pl[0].sources);
                    if (Array.isArray(s)) {
                      return s.map(x => ({ file: x.file || '', label: x.label || '', type: x.type || '' })).filter(x => x.file);
                    }
                  }
                } catch (e) {}
                return [];
              })()`).catch(() => []);
              if (Array.isArray(sources) && sources.length > 0) {
                const scored = sources
                  .filter(s => /^https?:\/\//i.test(s.file))
                  .map(s => {
                    const m = String(s.label).match(/(\d{3,4})/);
                    const rank = /auto|master/i.test(s.label) ? 9999 : (m ? parseInt(m[1], 10) : 0);
                    return { ...s, rank };
                  })
                  .sort((a, b) => b.rank - a.rank);
                if (scored.length > 0) {
                  if (scored[0].file && scored[0].file !== finalStream && /\.(m3u8|mp4)/i.test(scored[0].file)) {
                    finalStream = scored[0].file;
                  }
                  availableQualities = scored.map((s, idx) => ({
                    quality: s.label || `Source ${idx + 1}`,
                    streamUrl: s.file,
                    streamType: s.file.includes('.m3u8') ? 'hls' : 'direct',
                    isDefault: s.file === finalStream
                  }));
                }
                break;
              }
            }
          }
        } catch (e) {}

        const headers = capturedHeaders || {
          referer: `${targetParsed.origin}/`,
          origin: targetParsed.origin
        };
        finish({
          verified: true,
          streamUrl: finalStream,
          referer: headers.referer,
          origin: headers.origin,
          isHls: finalStream.includes('.m3u8') || !/\.(mp4|webm|mkv)(\?|$)/i.test(finalStream),
          availableQualities
        });
      };

      // Block popup ad windows spawned by embed players
      win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

      ses.webRequest.onBeforeSendHeaders({ urls: ['https://*/*', 'http://*/*'] }, (details, callback) => {
        const requestHeaders = { ...details.requestHeaders };
        try {
          const reqHost = new URL(details.url).hostname;
          if (reqHost === targetParsed.hostname && embedParent) {
            // Embed players like mfw09.org authorize playback via parent headers from videonode.de
            requestHeaders['X-Embed-Origin'] = embedOrigin;
            requestHeaders['X-Embed-Referer'] = `${embedOrigin}/`;
            requestHeaders['X-Embed-Parent'] = embedParent;
            if (!requestHeaders['Referer'] && !requestHeaders['referer']) {
              requestHeaders['Referer'] = `${embedOrigin}/`;
            }
          }
        } catch (e) {}
        callback({ cancel: false, requestHeaders });
      });

      ses.webRequest.onBeforeRequest({ urls: ['https://*/*', 'http://*/*'] }, (details, callback) => {
        const reqUrl = details.url || '';
        if (
          !capturedStream &&
          details.webContentsId === wcId &&
          /\.(m3u8|mp4)(\?|$|#)/i.test(reqUrl) &&
          !reqUrl.includes('stopjudi') &&
          !reqUrl.includes('donasi.') &&
          !reqUrl.includes('analytics')
        ) {
          capturedStream = reqUrl;
        }
        callback({});
      });

      ses.webRequest.onSendHeaders({ urls: ['https://*/*', 'http://*/*'] }, (details) => {
        if (details.webContentsId !== wcId) return;
        const headerEntry = {
          referer: details.requestHeaders?.Referer || details.requestHeaders?.referer || `${targetParsed.origin}/`,
          origin: details.requestHeaders?.Origin || details.requestHeaders?.origin || targetParsed.origin
        };
        reqHeadersById.set(details.id, headerEntry);
        if (reqHeadersById.size > 100) {
          const firstKey = reqHeadersById.keys().next().value;
          reqHeadersById.delete(firstKey);
        }
        if (capturedStream && details.url === capturedStream && !capturedHeaders) {
          capturedHeaders = headerEntry;
          setTimeout(() => inspectAndFinish(), 400);
        }
      });

      ses.webRequest.onHeadersReceived({ urls: ['https://*/*', 'http://*/*'] }, (details, callback) => {
        const responseHeaders = { ...details.responseHeaders };
        for (const key of Object.keys(responseHeaders)) {
          if (/^(x-frame-options|content-security-policy|content-security-policy-report-only)$/i.test(key)) {
            delete responseHeaders[key];
          }
        }
        if (!capturedStream && details.webContentsId === wcId) {
          const ctKey = Object.keys(responseHeaders).find(k => k.toLowerCase() === 'content-type');
          const ctVal = ctKey ? String(responseHeaders[ctKey][0] || '').toLowerCase() : '';
          if (ctVal.includes('mpegurl') || ctVal.includes('video/mp4')) {
            const reqUrl = details.url || '';
            if (reqUrl && !reqUrl.includes('stopjudi') && !reqUrl.includes('donasi.')) {
              capturedStream = reqUrl;
              capturedHeaders = reqHeadersById.get(details.id) || {
                referer: `${targetParsed.origin}/`,
                origin: targetParsed.origin
              };
              setTimeout(() => inspectAndFinish(), 400);
            }
          }
        }
        callback({ cancel: false, responseHeaders });
      });

      win.on('closed', () => {
        if (!finished) {
          finish({
            verified: Boolean(capturedStream),
            streamUrl: capturedStream,
            referer: capturedHeaders?.referer || `${targetParsed.origin}/`,
            origin: capturedHeaders?.origin || targetParsed.origin,
            isHls: Boolean(capturedStream && capturedStream.includes('.m3u8'))
          });
        }
      });

      const loadOpts = pageReferer ? { httpReferrer: pageReferer } : undefined;
      win.loadURL(url, loadOpts).catch(() => {});
    });
  }

  destroy() {
    if (this.verificationWindow && !this.verificationWindow.isDestroyed()) {
      try {
        this.verificationWindow.destroy();
      } catch (e) {}
    }
    this.verificationWindow = null;
  }
}

module.exports = new Lk21Service();
