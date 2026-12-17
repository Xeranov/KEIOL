/**
 * Ani-Chin Integration Service
 * Scraper & API Client for https://ani-chin.id/
 * Handles Donghua ongoing releases, weekly schedule, A-Z directory,
 * series details, streaming extraction (OK.ru, VidHide, etc.), and download mirrors.
 */

const { dohFetch } = require('./dohResolver');
const mediaServer = require('./mediaServer');
const { sniffEmbedStream } = require('./embedSniffer');

const ANICHIN_MIRROR_HOSTS = [
  'ani-chin.id',
  'anichin.ro',
  'anichin.moe',
  'anichin.live',
  'anichin.cafe',
  'anichin.vip',
  'anichin.asia',
  'anichin.ink'
];

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7'
};

class AnichinService {
  constructor() {
    this.baseUrl = 'https://anichin.ro';
    this.cache = {
      ongoing: null,
      ongoingTimestamp: 0,
      schedule: null,
      scheduleTimestamp: 0,
      animeList: null,
      animeListTimestamp: 0
    };
    this.CACHE_TTL = 10 * 60 * 1000; // 10 menit
    this.EPISODE_STREAM_TTL = 5 * 60 * 1000; // 5 menit
    this.SERVER_SOURCE_TTL = 15 * 60 * 1000; // 15 menit
    this.episodeStreamCache = new Map();
    this.inFlightEpisodeStreams = new Map();
    this.serverSourceCache = new Map();
    this._anichinActiveRequests = 0;
    this._anichinQueue = [];
    this._maxAnichinConcurrency = 2;
    this._minAnichinSpacingMs = 150;
    this._lastAnichinRequestAt = 0;
    this._anichinRateLimitResetAt = 0;
  }

  _enqueueAnichinRequest(taskFn) {
    return new Promise((resolve, reject) => {
      this._anichinQueue.push({ taskFn, resolve, reject });
      this._drainAnichinQueue();
    });
  }

  _drainAnichinQueue() {
    while (this._anichinActiveRequests < this._maxAnichinConcurrency && this._anichinQueue.length > 0) {
      const { taskFn, resolve, reject } = this._anichinQueue.shift();
      this._anichinActiveRequests++;
      Promise.resolve()
        .then(async () => {
          const now = Date.now();
          const waitUntil = Math.max(
            this._anichinRateLimitResetAt,
            this._lastAnichinRequestAt + this._minAnichinSpacingMs
          );
          if (waitUntil > now) {
            await new Promise(r => setTimeout(r, waitUntil - now));
          }
          this._lastAnichinRequestAt = Date.now();
          return await taskFn();
        })
        .then(resolve, reject)
        .finally(() => {
          this._anichinActiveRequests = Math.max(0, this._anichinActiveRequests - 1);
          this._drainAnichinQueue();
        });
    }
  }

  async _fetchAnichinWithRetry(url, options = {}, maxRetries = 2) {
    let attempt = 0;
    while (true) {
      const res = await this._enqueueAnichinRequest(() => this.safeFetch(url, options));
      if (res && res.status === 429 && attempt < maxRetries) {
        attempt++;
        const retryAfterSec = parseInt(res.headers?.get?.('retry-after') || '0', 10);
        const delayMs = retryAfterSec > 0
          ? Math.min(Math.max(retryAfterSec * 1000, 1000), 6000)
          : Math.min(1200 * Math.pow(2, attempt - 1), 5000);
        this._anichinRateLimitResetAt = Math.max(this._anichinRateLimitResetAt, Date.now() + delayMs);
        await new Promise(r => setTimeout(r, delayMs));
        continue;
      }
      if (res && res.headers) {
        const remaining = parseInt(res.headers.get('x-ratelimit-remaining') || '', 10);
        if (!Number.isNaN(remaining) && remaining <= 3) {
          this._anichinRateLimitResetAt = Math.max(this._anichinRateLimitResetAt, Date.now() + 1200);
        }
      }
      return res;
    }
  }

  cleanText(str) {
    if (!str) return '';
    return str
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&nbsp;/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  resolveUrl(url) {
    if (!url) return '';
    try {
      return new URL(url, this.baseUrl).href;
    } catch (e) {
      return url;
    }
  }

  extractSlug(url) {
    if (!url) return '';
    try {
      const u = new URL(url, this.baseUrl);
      const parts = u.pathname.replace(/\/$/, '').split('/');
      return parts.pop() || '';
    } catch (e) {
      const clean = url.replace(/\/$/, '');
      const parts = clean.split('/');
      return parts.pop() || '';
    }
  }

  unpackJs(packed) {
    try {
      const match = packed.match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\)\)\)/);
      if (!match) return null;

      let code = match[0];
      code = code.replace(/^eval/, '');
      const unpacked = new Function('return ' + code)();
      return typeof unpacked === 'string' ? unpacked : null;
    } catch (e) {
      return null;
    }
  }

  normalizeKnownUrl(url) {
    if (!url || typeof url !== 'string') return url;
    try {
      const parsed = new URL(url, this.baseUrl);
      const host = parsed.hostname.toLowerCase();
      if (ANICHIN_MIRROR_HOSTS.some(m => host === m || host.endsWith('.' + m))) {
        return `${this.baseUrl}${parsed.pathname}${parsed.search}`;
      }
      return parsed.href;
    } catch (e) {
      return url;
    }
  }

  async safeFetch(url, options = {}) {
    const fetchOpts = {
      signal: AbortSignal.timeout(options.timeoutMs || 12000),
      ...options
    };
    try {
      return await fetch(url, fetchOpts);
    } catch (err) {
      return await dohFetch(url, {
        ...fetchOpts,
        timeoutMs: options.timeoutMs || 12000
      });
    }
  }

  async fetchHtml(url, customHeaders = {}) {
    const fullUrl = url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
    const headers = {
      ...DEFAULT_HEADERS,
      'Referer': this.baseUrl,
      ...customHeaders
    };

    let res;
    try {
      res = await this._fetchAnichinWithRetry(fullUrl, { headers });
    } catch (err) {
      const rewritten = this.normalizeKnownUrl(fullUrl);
      if (rewritten && rewritten !== fullUrl) {
        res = await this._fetchAnichinWithRetry(rewritten, { headers });
      } else {
        throw err;
      }
    }

    if (!res.ok) {
      const rewritten = this.normalizeKnownUrl(fullUrl);
      if (rewritten && rewritten !== fullUrl) {
        const retryRes = await this._fetchAnichinWithRetry(rewritten, { headers });
        if (retryRes.ok) {
          res = retryRes;
        }
      }
    }

    if (!res.ok) {
      throw new Error(`Gagal memuat halaman Ani-Chin (${res.status}): ${fullUrl}`);
    }

    if (res.url) {
      try {
        const redirectedOrigin = new URL(res.url).origin;
        if (redirectedOrigin && redirectedOrigin.startsWith('http')) {
          this.baseUrl = redirectedOrigin;
        }
      } catch (_) {}
    }

    return await res.text();
  }

  /**
   * 1. Mengambil Donghua Sedang Tayang (Ongoing / Latest Updates)
   */
  async getOngoing(page = 1) {
    if (page === 1 && this.cache.ongoing && Date.now() - this.cache.ongoingTimestamp < this.CACHE_TTL) {
      return this.cache.ongoing;
    }

    const url = page > 1 ? `/anime?page=${page}` : '/';
    const html = await this.fetchHtml(url);

    const items = [];
    // Match articles in .listupd
    const articleRegex = /<article[^>]+class=['"]bs[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/article>/gi;
    let m;
    while ((m = articleRegex.exec(html)) !== null) {
      const rawUrl = m[1];
      const rawTitle = m[2];
      const rawPoster = m[3];

      // Extract episode string if available
      const epMatch = m[0].match(/<span[^>]*class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);
      const typeMatch = m[0].match(/<div[^>]*class=['"]typez[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);

      // Prefer the true series title from <div class="tt">Series Name<h2...
      const seriesTitleMatch = m[0].match(/<div[^>]*class=['"]tt['"][^>]*>([\s\S]*?)(?:<h2|$)/i);
      let resolvedTitle = seriesTitleMatch ? this.cleanText(seriesTitleMatch[1]) : '';
      if (!resolvedTitle) {
        resolvedTitle = this.cleanText(rawTitle);
      }

      items.push({
        title: resolvedTitle,
        url: this.resolveUrl(rawUrl),
        slug: this.extractSlug(rawUrl),
        poster: this.resolveUrl(rawPoster),
        latestEpisode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
        type: typeMatch ? this.cleanText(typeMatch[1]) : 'Donghua',
        source: 'anichin',
        isDonghua: true
      });
    }

    const result = {
      page,
      animeList: items,
      source: 'anichin'
    };

    if (page === 1) {
      this.cache.ongoing = result;
      this.cache.ongoingTimestamp = Date.now();
    }

    return result;
  }

  /**
   * 2. Mengambil Jadwal Rilis Mingguan Donghua (Schedule)
   */
  async getSchedule() {
    if (this.cache.schedule && Date.now() - this.cache.scheduleTimestamp < this.CACHE_TTL) {
      return this.cache.schedule;
    }

    const html = await this.fetchHtml('/schedule');
    const schedule = [];

    const daySections = [
      { key: 'monday', label: 'Senin', en: 'Monday' },
      { key: 'tuesday', label: 'Selasa', en: 'Tuesday' },
      { key: 'wednesday', label: 'Rabu', en: 'Wednesday' },
      { key: 'thursday', label: 'Kamis', en: 'Thursday' },
      { key: 'friday', label: 'Jumat', en: 'Friday' },
      { key: 'saturday', label: 'Sabtu', en: 'Saturday' },
      { key: 'sunday', label: 'Minggu', en: 'Sunday' }
    ];

    daySections.forEach(({ key, label, en }) => {
      const regex = new RegExp(`class=['"]bixbox schedulepage sch_${key}['"][\\s\\S]*?class=['"]bixbox schedulepage|class=['"]bixbox schedulepage sch_${key}['"][\\s\\S]*?<div id=['"]footer['"]`, 'i');
      const blockMatch = html.match(regex);
      const blockHtml = blockMatch ? blockMatch[0] : '';

      const animeList = [];
      const itemRegex = /<div[^>]+class=['"]bsx['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/div>/gi;
      let m;
      while ((m = itemRegex.exec(blockHtml)) !== null) {
        const url = m[1];
        const title = this.cleanText(m[2]);
        const poster = m[3];
        const epMatch = m[0].match(/<span[^>]*class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);

        animeList.push({
          title,
          url: this.resolveUrl(url),
          slug: this.extractSlug(url),
          poster: this.resolveUrl(poster),
          episode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
          source: 'anichin',
          isDonghua: true
        });
      }

      schedule.push({
        day: label,
        dayEn: en,
        animeList
      });
    });

    this.cache.schedule = schedule;
    this.cache.scheduleTimestamp = Date.now();
    return schedule;
  }

  /**
   * 3. Mengambil Direktori Abjad A-Z Ani-Chin
   */
  async getAnimeList() {
    if (this.cache.animeList && Date.now() - this.cache.animeListTimestamp < this.CACHE_TTL) {
      return this.cache.animeList;
    }

    const alphabetLetters = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R', 'S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z', '0-9', '.'];
    const groupsMap = new Map();

    // Ambil A-Z secara paralel terbatasi (batch 6) agar loading direktori 5x lebih cepat
    const BATCH_SIZE = 6;
    for (let i = 0; i < alphabetLetters.length; i += BATCH_SIZE) {
      const batch = alphabetLetters.slice(i, i + BATCH_SIZE);
      await Promise.allSettled(batch.map(async (letter) => {
        try {
          const url = `/az-list/${letter}`;
          const html = await this.fetchHtml(url);

          const items = [];
          const cardRegex = /<article[^>]+class=['"]bs[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/article>/gi;
          let m;
          while ((m = cardRegex.exec(html)) !== null) {
            const rawUrl = m[1];
            if (!rawUrl.includes('/anime/')) continue;

            const titleMatch = m[0].match(/<div class=['"]tt['"][^>]*>([\s\S]*?)<\/div>/i) ||
                               m[0].match(/title=['"]([^'"]+)['"]/i);
            let rawTitle = titleMatch ? titleMatch[1].replace(/<[^>]+>/g, '').trim() : '';
            rawTitle = rawTitle.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();

            const posterMatch = m[0].match(/<img[^>]+src=['"]([^'"]+)['"]/i);

            if (rawTitle && rawUrl) {
              items.push({
                title: this.cleanText(rawTitle),
                url: this.resolveUrl(rawUrl),
                slug: this.extractSlug(rawUrl),
                poster: this.resolveUrl(posterMatch ? posterMatch[1] : ''),
                source: 'anichin',
                isDonghua: true
              });
            }
          }

          const displayLetter = letter === '.' ? '#' : letter;
          if (items.length > 0) {
            groupsMap.set(displayLetter, items);
          }
        } catch (err) {
          console.warn(`[Ani-Chin] Gagal memuat az-list/${letter}:`, err.message);
        }
      }));
    }

    const groups = [];
    for (const letter of alphabetLetters) {
      const displayLetter = letter === '.' ? '#' : letter;
      if (groupsMap.has(displayLetter)) {
        groups.push({ letter: displayLetter, items: groupsMap.get(displayLetter) });
      }
    }

    this.cache.animeList = groups;
    this.cache.animeListTimestamp = Date.now();
    return groups;
  }

  /**
   * 4. Mengambil Detail Donghua (Informasi & Daftar Episode)
   */
  async getDetail(urlOrSlug) {
    if (!urlOrSlug) throw new Error('Parameter urlOrSlug tidak boleh kosong');

    let html = null;
    let url = '';

    // 1. Jika sudah berupa full URL:
    if (typeof urlOrSlug === 'string' && urlOrSlug.startsWith('http')) {
      try {
        html = await this.fetchHtml(urlOrSlug);
        if (html) url = urlOrSlug;
      } catch (err) {
        console.warn(`[Ani-Chin] Gagal memuat URL langsung (${urlOrSlug}):`, err.message);
      }
    }

    // 2. Jika belum berupa full URL atau fetch awal gagal: coba kandidat URL
    if (!html) {
      const cleanSlug = typeof urlOrSlug === 'string'
        ? urlOrSlug.replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, '').replace(/\/+$/, '')
        : String(urlOrSlug);

      const candidateUrls = [
        // a. Coba /anime/<slug>
        cleanSlug.startsWith('anime/') ? `${this.baseUrl}/${cleanSlug}` : `${this.baseUrl}/anime/${cleanSlug}`,
        // b. Jika slug mengandung -episode-, coba potong suffix episode untuk dapatkan parent series
        ...(cleanSlug.includes('-episode-') ? [
          `${this.baseUrl}/anime/${cleanSlug.replace(/-episode-\d+.*$/, '')}`,
          `${this.baseUrl}/${cleanSlug}`
        ] : []),
        // c. Coba langsung /<slug>
        `${this.baseUrl}/${cleanSlug}`
      ];

      for (const candUrl of candidateUrls) {
        try {
          html = await this.fetchHtml(candUrl);
          if (html) {
            url = candUrl;
            break;
          }
        } catch (e) {
          // lanjut ke kandidat berikutnya
        }
      }
    }

    // 3. Fallback: cari anime berdasarkan judul / slug jika semua kandidat 404
    if (!html) {
      const searchKeyword = String(urlOrSlug)
        .replace(/^https?:\/\/[^/]+/i, '')
        .replace(/\/anime\//i, '')
        .replace(/-episode-\d+.*$/i, '')
        .replace(/[-_]/g, ' ')
        .trim();

      if (searchKeyword) {
        try {
          const searchResults = await this.search(searchKeyword);
          if (searchResults && searchResults.length > 0) {
            const firstMatch = searchResults[0];
            if (firstMatch && firstMatch.url && firstMatch.url !== urlOrSlug) {
              return await this.getDetail(firstMatch.url);
            }
          }
        } catch (searchErr) {
          console.warn('[Ani-Chin] Fallback search getDetail gagal:', searchErr.message);
        }
      }
    }

    if (!html) {
      throw new Error(`Data series donghua tidak ditemukan untuk: ${urlOrSlug}`);
    }

    // Jika URL adalah link episode atau tidak memiliki .eplister, cari link halaman series utamanya
    // agar seluruh episode lengkap (bisa ratusan episode) dari .eplister dapat dimuat
    if (!html.includes('class="eplister"') && !html.includes("class='eplister'")) {
      const seriesLinkMatch = html.match(/<div[^>]*class=['"][^'"]*ts-breadcrumb[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]*\/anime\/[^'"]+)['"]/i) ||
                              html.match(/<a[^>]+href=['"](https?:\/\/[^'"]*\/anime\/[^'"]+)['"][^>]*>/i) ||
                              html.match(/<a[^>]+href=['"](\/anime\/[^'"]+)['"][^>]*>/i) ||
                              html.match(/<div class=['"]allinfo['"][^>]*>[\s\S]*?<a[^>]+href=['"]([^'"]+)['"]/i);
      if (seriesLinkMatch) {
        const rawSeriesUrl = seriesLinkMatch[1];
        const seriesUrl = rawSeriesUrl.startsWith('http') ? rawSeriesUrl : `${this.baseUrl}${rawSeriesUrl}`;
        try {
          const seriesHtml = await this.fetchHtml(seriesUrl);
          if (seriesHtml && (seriesHtml.includes('class="eplister"') || seriesHtml.includes("class='eplister'"))) {
            html = seriesHtml;
            url = seriesUrl;
          }
        } catch (err) {
          console.warn('[Ani-Chin] Gagal mengambil halaman utama series:', err.message);
        }
      }
    }

    // Judul
    const titleMatch = html.match(/<h1[^>]*class=['"]entry-title['"][^>]*>([\s\S]*?)<\/h1>/i) ||
                       html.match(/<meta property=['"]og:title['"] content=['"]([^'"]+)['"]/i);
    const title = titleMatch ? this.cleanText(titleMatch[1].replace(/Subtitle Indonesia.*$/i, '')) : 'Donghua Ani-Chin';

    // Poster
    const posterMatch = html.match(/<div[^>]*class=['"]thumb['"][^>]*>\s*<img[^>]+src=['"]([^'"]+)['"]/i) ||
                        html.match(/<meta property=['"]og:image['"] content=['"]([^'"]+)['"]/i);
    const poster = posterMatch ? this.resolveUrl(posterMatch[1]) : '';

    // Sinopsis
    const synMatch = html.match(/<div[^>]*class=['"]desc mindes['"][^>]*>([\s\S]*?)<\/div>/i) ||
                     html.match(/<div[^>]*class=['"]entry-content['"][^>]*>([\s\S]*?)<\/div>/i);
    const synopsis = synMatch ? this.cleanText(synMatch[1].replace(/<[^>]+>/g, '')) : 'Tidak ada sinopsis.';

    // Rating
    const rateMatch = html.match(/Rating\s*([0-9.]+)/i) || html.match(/<div class=['"]numscore['"][^>]*>([0-9.]+)<\/div>/i);
    const score = rateMatch ? rateMatch[1] : '8.5';

    // Status & Genres
    const statusMatch = html.match(/<b>Status:<\/b>\s*([^<]+)/i);
    const status = statusMatch ? this.cleanText(statusMatch[1]) : 'Ongoing';

    const genreMatches = [];
    const genxedMatch = html.match(/<div[^>]*class=['"][^'"]*genxed[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
    const genreHtmlScope = genxedMatch ? genxedMatch[1] : html;
    const genreRegex = /<a[^>]+href=['"](?:https?:\/\/[^'"]+)?\/genres\/([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    let gm;
    while ((gm = genreRegex.exec(genreHtmlScope)) !== null) {
      const gName = this.cleanText(gm[2]);
      if (gName) {
        genreMatches.push({
          name: gName,
          slug: this.extractSlug(gm[1]) || gName.toLowerCase()
        });
      }
    }
    const genres = genreMatches.length > 0 ? genreMatches : [
      { name: 'Donghua', slug: 'donghua' },
      { name: 'Action', slug: 'action' },
      { name: 'Fantasy', slug: 'fantasy' }
    ];

    // Daftar Episode dari .eplister
    const episodes = [];
    const eplisterMatch = html.match(/<div[^>]*class=['"]eplister['"][\s\S]*?<\/ul>/i);
    const searchScope = eplisterMatch ? eplisterMatch[0] : html;

    const epRegex = /<li[^>]*data-index=['"]([^'"]+)['"][^>]*>[\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]*>[\s\S]*?<div[^>]+class=['"]epl-num['"][^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]+class=['"]epl-title['"][^>]*>([\s\S]*?)<\/div>/gi;
    let em;
    while ((em = epRegex.exec(searchScope)) !== null) {
      episodes.push({
        index: em[1],
        url: em[2],
        slug: this.extractSlug(em[2]),
        episodeNumber: em[3].trim(),
        title: this.cleanText(em[4]) || `${title} Episode ${em[3].trim()}`,
        source: 'anichin'
      });
    }

    // Fallback jika tidak ada data-index (.ep-item baru atau link episode)
    if (episodes.length === 0) {
      const epItemRegex = /<a[^>]+href=['"]([^'"]+)['"][^>]*class=['"][^'"]*ep-item[^'"]*['"][^>]*data-number=['"]([^'"]+)['"][^>]*>/gi;
      let eim;
      const seenItem = new Set();
      while ((eim = epItemRegex.exec(html)) !== null) {
        const epUrl = this.resolveUrl(eim[1]);
        if (!seenItem.has(epUrl)) {
          seenItem.add(epUrl);
          const num = String(eim[2] || (episodes.length + 1)).trim();
          episodes.push({
            index: num,
            url: epUrl,
            slug: this.extractSlug(epUrl),
            episodeNumber: num,
            title: `${title} Episode ${num}`,
            source: 'anichin'
          });
        }
      }
    }

    if (episodes.length === 0) {
      const epFallbackRegex = /<a[^>]+href=['"]((?:https?:\/\/[^'"]+)?\/[a-z0-9-]+-episode-[0-9]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
      let efm;
      const seen = new Set();
      while ((efm = epFallbackRegex.exec(html)) !== null) {
        const epUrl = efm[1];
        if (!seen.has(epUrl)) {
          seen.add(epUrl);
          const epSlug = this.extractSlug(epUrl);
          const numMatch = epSlug.match(/episode-([0-9]+)/i);
          const num = numMatch ? numMatch[1] : (episodes.length + 1).toString();
          episodes.push({
            index: (episodes.length + 1).toString(),
            url: epUrl,
            slug: epSlug,
            episodeNumber: num,
            title: `${title} Episode ${num}`,
            source: 'anichin'
          });
        }
      }
    }

    // Urutkan episode mulai dari episode 1 (ascending)
    episodes.sort((a, b) => {
      const numA = parseFloat(a.episodeNumber) || 0;
      const numB = parseFloat(b.episodeNumber) || 0;
      return numA - numB;
    });

    return {
      title,
      japanese: 'Chinese Donghua',
      poster,
      score,
      status,
      type: 'Donghua',
      genres,
      synopsis,
      episodes,
      source: 'anichin',
      isDonghua: true
    };
  }

  /**
   * 5. Helper mengambil data server dan download dari API resmi Ani-Chin
   */
  async getEpisodeServers(episodeId, refererUrl = '') {
    if (!episodeId) return null;
    const apiUrl = `${this.baseUrl}/api/theme/episode/servers?episodeId=${encodeURIComponent(episodeId)}`;
    const res = await this._fetchAnichinWithRetry(apiUrl, {
      headers: {
        ...DEFAULT_HEADERS,
        'Accept': 'application/json, text/plain, */*',
        'Referer': refererUrl || this.baseUrl,
        'X-Requested-With': 'XMLHttpRequest'
      }
    });

    if (!res.ok) {
      throw new Error(`API servers Ani-Chin merespons HTTP ${res.status}`);
    }

    return await res.json();
  }

  /**
   * 6. Helper menyelesaikan hash server menjadi URL embed / stream (with cache & 429 retry)
   */
  async resolveServerHash(hash, refererUrl = '') {
    if (!hash) return null;
    const cached = this.serverSourceCache.get(hash);
    if (cached && (Date.now() - cached.ts) < this.SERVER_SOURCE_TTL) {
      return cached.data;
    }

    const apiUrl = `${this.baseUrl}/api/theme/episode/source?get=${encodeURIComponent(hash)}`;
    const res = await this._fetchAnichinWithRetry(apiUrl, {
      headers: {
        ...DEFAULT_HEADERS,
        'Accept': 'application/json, text/plain, */*',
        'Referer': refererUrl || this.baseUrl,
        'X-Requested-With': 'XMLHttpRequest'
      }
    });

    if (!res.ok) return null;
    const data = await res.json();
    if (data && data.url) {
      this.serverSourceCache.set(hash, { data, ts: Date.now() });
    }
    return data;
  }

  /**
   * 7. Ekstrak streaming langsung (OK.ru / VidHide) dan mirror unduhan dari episode Ani-Chin
   */
  async getEpisodeStream(urlOrSlug) {
    let url = this.normalizeKnownUrl(urlOrSlug);
    if (!url.startsWith('http')) {
      url = `${this.baseUrl}/${urlOrSlug}`;
    }

    const cached = this.episodeStreamCache.get(url);
    if (cached && (Date.now() - cached.ts) < this.EPISODE_STREAM_TTL) {
      return cached.data;
    }

    if (this.inFlightEpisodeStreams.has(url)) {
      return await this.inFlightEpisodeStreams.get(url);
    }

    const workPromise = this._fetchEpisodeStreamUncached(url)
      .then((result) => {
        if (result && (result.streamUrl || (result.availableServers && result.availableServers.length > 0))) {
          this.episodeStreamCache.set(url, { data: result, ts: Date.now() });
        }
        return result;
      })
      .finally(() => {
        this.inFlightEpisodeStreams.delete(url);
      });

    this.inFlightEpisodeStreams.set(url, workPromise);
    return await workPromise;
  }

  async _fetchEpisodeStreamUncached(url) {

    const html = await this.fetchHtml(url);

    // Ekstrak #as-servers dan #as-downloads yang sudah tersedia langsung di SSR HTML
    const ssrServersBlock = html.match(/id=['"]as-servers['"][^>]*>([\s\S]*?)<section/i)?.[1] ||
                            html.match(/id=['"]as-servers['"][^>]*>([\s\S]{0,6000})/i)?.[1] || '';
    const ssrDownloadsBlock = html.match(/id=['"]as-downloads['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/i)?.[1] ||
                              html.match(/id=['"]as-downloads['"][^>]*>([\s\S]{0,6000})/i)?.[1] || '';

    const serverRegex = /<div class=['"]server-item['"]>\s*<a[^>]+data-hash=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    const availableServers = [];
    let sm;
    while ((sm = serverRegex.exec(ssrServersBlock)) !== null) {
      availableServers.push({
        hash: sm[1],
        name: this.cleanText(sm[2])
      });
    }

    // Jika tidak ada server di SSR HTML, fallback ke API /api/theme/episode/servers
    let downloadHtml = ssrDownloadsBlock;
    if (availableServers.length === 0) {
      const epIdMatch = html.match(/id=['"]as-servers['"][^>]+data-episode=['"]([^'"]+)['"]/i) ||
                        html.match(/data-episode=['"]([^'"]+)['"]/i);
      const episodeId = epIdMatch ? epIdMatch[1] : null;
      if (episodeId) {
        const serverData = await this.getEpisodeServers(episodeId, url);
        const apiServerHtml = (serverData && serverData.html) || '';
        if (serverData && serverData.downloads) {
          downloadHtml = serverData.downloads;
        }
        serverRegex.lastIndex = 0;
        while ((sm = serverRegex.exec(apiServerHtml)) !== null) {
          availableServers.push({
            hash: sm[1],
            name: this.cleanText(sm[2])
          });
        }
      }
    }

    // Cek juga select.mirror jika tema memakai dropdown server
    if (availableServers.length === 0) {
      const optRegex = /<option[^>]+value=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/option>/gi;
      let om;
      while ((om = optRegex.exec(ssrServersBlock)) !== null) {
        const val = om[1].trim();
        const label = this.cleanText(om[2]);
        if (val && !/pilih|select/i.test(label)) {
          availableServers.push({ hash: val, name: label || 'Server' });
        }
      }
    }

    // Fallback iframe embed yang sudah ada di #pembed jika hash kosong
    const ssrEmbedMatch = html.match(/id=['"]pembed['"][^>]*>\s*<iframe[^>]+src=['"]([^'"]+)['"]/i);
    if (availableServers.length === 0 && !ssrEmbedMatch) {
      throw new Error('Server atau Episode ID tidak ditemukan di halaman Ani-Chin.');
    }

    // Resolusi server utama (Prioritas: OK.ru, VidHide, Abyss, Rumble)
    let streamUrl = null;
    let streamType = 'hls';
    let chosenServerName = '';
    let availableQualities = [];

    const sortedServers = [...availableServers].sort((a, b) => {
      const getScore = (name) => {
        if (/^ok\.ru$/i.test(name.trim())) return 1050;
        if (/ok\.ru/i.test(name)) return 1000;
        if (/vidhide/i.test(name)) return 900;
        if (/abyss/i.test(name)) return 800;
        if (/rumble/i.test(name)) return 700;
        return 500;
      };
      return getScore(b.name) - getScore(a.name);
    });

    // Daftarkan seluruh server dengan hash terlebih dahulu agar mirror lain di-resolve on-demand saat dipilih,
    // menghindari burst 11+ HTTP requests sekaligus yang memicu Laravel HTTP 429 (limit 90/menit).
    const resolvedMirrors = sortedServers.map((server) => ({
      id: `anichin-${server.hash}`,
      name: server.name,
      label: server.name,
      hash: server.hash,
      refererUrl: url,
      embedUrl: null,
      type: 'iframe',
      source: 'anichin',
      isDefault: false
    }));

    // Resolve hanya kandidat teratas secara sekuensial sampai mendapat direct stream atau embed siap pakai
    let firstWorkingEmbedMirror = null;
    const maxProbeCount = Math.min(resolvedMirrors.length, 4);
    for (let i = 0; i < maxProbeCount; i++) {
      const mirrorEntry = resolvedMirrors[i];
      try {
        const srcRes = await this.resolveServerHash(mirrorEntry.hash, url);
        if (!srcRes || !srcRes.url) continue;

        mirrorEntry.embedUrl = srcRes.url;
        mirrorEntry.type = srcRes.type || 'iframe';
        if (!firstWorkingEmbedMirror) {
          firstWorkingEmbedMirror = mirrorEntry;
        }

        const isDirectCandidate = /ok\.ru|vidhide|morencius/i.test(mirrorEntry.name) ||
          /ok\.ru\/videoembed|morencius\.com|vidhide/i.test(mirrorEntry.embedUrl || '');
        if (!isDirectCandidate) {
          continue;
        }

        const extracted = await this.resolveServerEmbed(mirrorEntry.embedUrl, mirrorEntry.name);
        if (extracted && extracted.streamUrl && extracted.streamType !== 'iframe') {
          streamUrl = extracted.streamUrl;
          streamType = extracted.streamType;
          chosenServerName = mirrorEntry.name;
          mirrorEntry.streamUrl = extracted.streamUrl;
          mirrorEntry.streamType = extracted.streamType;
          mirrorEntry.isDefault = true;
          if (Array.isArray(extracted.availableQualities) && extracted.availableQualities.length > 0) {
            availableQualities = extracted.availableQualities;
          }
          break;
        }
      } catch (err) {
        console.warn(`[Ani-Chin] Gagal menyelesaikan server ${mirrorEntry.name}:`, err.message);
      }
    }

    if (resolvedMirrors.length === 0 && ssrEmbedMatch?.[1]) {
      resolvedMirrors.push({
        id: 'anichin-default-embed',
        name: 'Default',
        label: 'Default',
        embedUrl: ssrEmbedMatch[1],
        type: 'iframe',
        source: 'anichin',
        isDefault: false
      });
    }

    const fallbackMirror = firstWorkingEmbedMirror || resolvedMirrors.find(m => m.embedUrl);
    if (!streamUrl && fallbackMirror) {
      streamUrl = fallbackMirror.embedUrl;
      streamType = fallbackMirror.type || 'iframe';
      chosenServerName = fallbackMirror.name;
      fallbackMirror.isDefault = true;
    } else if (!streamUrl && resolvedMirrors[0]) {
      // Resolusi darurat mirror pertama jika kandidat direct tidak memberi stream langsung
      const firstMirror = resolvedMirrors[0];
      try {
        if (!firstMirror.embedUrl && firstMirror.hash) {
          const srcRes = await this.resolveServerHash(firstMirror.hash, url);
          if (srcRes && srcRes.url) {
            firstMirror.embedUrl = srcRes.url;
            firstMirror.type = srcRes.type || 'iframe';
          }
        }
      } catch (_) {}
      chosenServerName = firstMirror.name;
      firstMirror.isDefault = true;
      streamUrl = firstMirror.embedUrl || null;
      streamType = firstMirror.type || 'iframe';
    }

    // Parse download packages dari downloadHtml
    const downloadOptions = [];
    const soraRegex = /<div class=['"]soraurlx['"]>[\s\S]*?<strong>([^<]+)<\/strong>([\s\S]*?)<\/div>/gi;
    let dm;
    while ((dm = soraRegex.exec(downloadHtml)) !== null) {
      const quality = this.cleanText(dm[1]);
      const linkBlock = dm[2];

      const linkRegex = /<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
      let lm;
      const mirrors = [];
      while ((lm = linkRegex.exec(linkBlock)) !== null) {
        const linkUrl = lm[1];
        const host = this.cleanText(lm[2]);
        mirrors.push({ host, url: linkUrl });
      }

      if (mirrors.length > 0) {
        downloadOptions.push({
          quality,
          mirrors
        });
      }
    }

    return {
      streamUrl: streamUrl || (resolvedMirrors[0] ? resolvedMirrors[0].embedUrl : null),
      streamType: streamType || 'hls',
      chosenServer: chosenServerName,
      availableServers: resolvedMirrors,
      availableQualities,
      downloadOptions,
      source: 'anichin'
    };
  }

  /**
   * Helper mengekstrak direct HLS/MP4 stream dan variasi kualitas dari embed URL atau hash Ani-Chin
   */
  async resolveServerEmbed(embedUrlOrPayload, serverName = '') {
    let embedUrl = typeof embedUrlOrPayload === 'string' ? embedUrlOrPayload : '';
    if (embedUrlOrPayload && typeof embedUrlOrPayload === 'object') {
      embedUrl = embedUrlOrPayload.embedUrl || '';
      serverName = serverName || embedUrlOrPayload.name || '';
      if (!embedUrl && embedUrlOrPayload.hash) {
        try {
          const resolvedHash = await this.resolveServerHash(
            embedUrlOrPayload.hash,
            embedUrlOrPayload.refererUrl || ''
          );
          if (resolvedHash && resolvedHash.url) {
            embedUrl = resolvedHash.url;
          }
        } catch (err) {
          console.warn(`[Ani-Chin] Gagal resolve hash untuk ${serverName}:`, err.message);
        }
      }
    }
    if (!embedUrl) return null;
    let streamUrl = null;
    let streamType = 'iframe';
    const availableQualities = [];

    try {
      // A. OK.ru direct HLS / MP4
      if (/ok\.ru\/videoembed/i.test(embedUrl)) {
        const okRes = await fetch(embedUrl, {
          headers: { ...DEFAULT_HEADERS, 'Referer': this.baseUrl },
          signal: AbortSignal.timeout(5000)
        });
        if (okRes.ok) {
          const okHtml = await okRes.text();
          const optMatch = okHtml.match(/data-options="([^"]+)"/);
          if (optMatch) {
            const raw = optMatch[1].replace(/&quot;/g, '"');
            const opt = JSON.parse(raw);
            const meta = typeof opt.flashvars?.metadata === 'string' ? JSON.parse(opt.flashvars.metadata) : opt.flashvars?.metadata;
            if (meta && Array.isArray(meta.videos)) {
              const qMap = { full: '1080p', hd: '720p', sd: '480p', low: '360p', lowest: '240p', mobile: '144p' };
              for (const v of meta.videos) {
                if (v.url) {
                  const qKey = qMap[v.name] || v.name;
                  availableQualities.push({
                    quality: qKey,
                    label: `${qKey} (OK.ru)`,
                    streamUrl: v.url,
                    isDefault: false,
                    streamType: 'direct'
                  });
                }
              }
            }
            if (meta && meta.hlsManifestUrl) {
              streamUrl = meta.hlsManifestUrl;
              streamType = 'hls';
            } else if (meta && Array.isArray(meta.videos) && meta.videos.length > 0) {
              const best = meta.videos.find(v => v.name === 'full' || v.name === 'hd') || meta.videos[meta.videos.length - 1];
              if (best && best.url) {
                streamUrl = best.url;
                streamType = 'direct';
              }
            }
          }
        }
      }

      // B. VidHide packed m3u8
      if (!streamUrl && (/morencius\.com|vidhide/i.test(embedUrl))) {
        const vhRes = await fetch(embedUrl, {
          headers: { ...DEFAULT_HEADERS, 'Referer': this.baseUrl },
          signal: AbortSignal.timeout(5000)
        });
        if (vhRes.ok) {
          const vhHtml = await vhRes.text();
          const packedMatch = vhHtml.match(/eval\(function\(p,a,c,k,e,d\)[\s\S]*?\.split\('\|'\)\)\)/);
          if (packedMatch) {
            const unpacked = this.unpackJs(packedMatch[0]);
            if (unpacked) {
              const m3u8Match = unpacked.match(/https?:\/\/[^"']+\.m3u8[^"']*/i);
              if (m3u8Match) {
                streamUrl = m3u8Match[0].replace(/&amp;/g, '&');
                streamType = 'hls';
              }
            }
          }
        }
      }
    } catch (err) {
      console.warn(`[Ani-Chin] Gagal ekstrak direct stream untuk ${serverName}:`, err.message);
    }

    // C. Mega.nz proxy dekripsi lokal
    if (!streamUrl && /mega\.(?:nz|co\.nz)\/(?:embed|file|#!)/i.test(embedUrl) && mediaServer.parseMegaUrl(embedUrl)) {
      if (mediaServer.port > 0) {
        streamUrl = `http://127.0.0.1:${mediaServer.port}/mega-stream?url=${encodeURIComponent(embedUrl)}`;
        streamType = 'direct';
      }
    }

    // D. Universal Electron BrowserWindow sniffer untuk embed JS/SPA (Filelions, StreamWish, Rumble, Dailymotion, VidHide, New Player, dll.)
    if (!streamUrl) {
      try {
        const sniffed = await sniffEmbedStream(embedUrl, { referer: this.baseUrl, timeoutMs: 12000 });
        if (sniffed && sniffed.streamUrl) {
          streamUrl = sniffed.streamUrl;
          streamType = sniffed.streamType || (/(?:\.m3u8|\/(?:master|playlist|index)\.txt(?:$|\?))/i.test(sniffed.streamUrl) ? 'hls' : 'direct');
        }
      } catch (err) {
        console.warn(`[Ani-Chin] Sniffer gagal untuk ${serverName}:`, err.message);
      }
    }

    if (!streamUrl) {
      streamUrl = embedUrl;
      streamType = 'iframe';
    }

    return {
      streamUrl,
      streamType,
      embedUrl,
      server: serverName,
      availableQualities
    };
  }

  /**
   * 8. Pencarian Donghua di Ani-Chin (/search?s=... + fallback API suggestions)
   */
  async search(query) {
    if (!query || !query.trim()) return [];
    const cleanQuery = query.trim();
    const url = `/search?s=${encodeURIComponent(cleanQuery)}`;
    const html = await this.fetchHtml(url);

    const results = [];
    const articleRegex = /<article[^>]+class=['"]bs[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/article>/gi;
    let m;
    while ((m = articleRegex.exec(html)) !== null) {
      const rawUrl = m[1];
      const rawTitle = m[2];
      const rawPoster = m[3];

      const typeMatch = m[0].match(/<div[^>]+class=['"]typez[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
      const epMatch = m[0].match(/<span[^>]+class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);

      const seriesTitleMatch = m[0].match(/<div[^>]*class=['"]tt['"][^>]*>([\s\S]*?)(?:<h2|$)/i);
      let resolvedTitle = seriesTitleMatch ? this.cleanText(seriesTitleMatch[1]) : '';
      if (!resolvedTitle) {
        resolvedTitle = this.cleanText(rawTitle);
      }

      results.push({
        title: resolvedTitle,
        url: this.resolveUrl(rawUrl),
        slug: this.extractSlug(rawUrl),
        poster: this.resolveUrl(rawPoster),
        type: typeMatch ? this.cleanText(typeMatch[1]) : 'Donghua',
        latestEpisode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
        source: 'anichin',
        isDonghua: true
      });
    }

    // Fallback ke live search API jika HTML search tidak mengembalikan artikel
    if (results.length === 0) {
      try {
        const sugRes = await this.safeFetch(`${this.baseUrl}/api/theme/search/suggestions?keyword=${encodeURIComponent(cleanQuery)}`, {
          headers: { ...DEFAULT_HEADERS, 'Accept': 'application/json', 'Referer': this.baseUrl, 'X-Requested-With': 'XMLHttpRequest' }
        });
        if (sugRes.ok) {
          const sugData = await sugRes.json();
          const sugHtml = sugData?.html || '';
          const liRegex = /<li>\s*<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/li>/gi;
          let lm;
          while ((lm = liRegex.exec(sugHtml)) !== null) {
            const href = lm[1];
            const block = lm[2];
            const imgM = block.match(/<img[^>]+src=['"]([^'"]+)['"]/i);
            const titleM = block.match(/<span[^>]*class=['"][^'"]*post-title[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i) ||
                           block.match(/alt=['"]([^'"]+)['"]/i);
            const tText = this.cleanText((titleM ? titleM[1] : block).replace(/<[^>]+>/g, ''));
            if (href && tText) {
              results.push({
                title: tText,
                url: this.resolveUrl(href),
                slug: this.extractSlug(href),
                poster: this.resolveUrl(imgM ? imgM[1] : ''),
                type: 'Donghua',
                latestEpisode: 'Donghua',
                source: 'anichin',
                isDonghua: true
              });
            }
          }
        }
      } catch (e) {}
    }

    return results;
  }
}

module.exports = new AnichinService();

