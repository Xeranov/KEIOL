/**
 * Anime & Donghua Streaming Hub Service
 * Scraper, catalog parser, episode resolver, and video streaming extraction
 * for Japanese Anime and Chinese Donghua series.
 */

import httpClient from './httpClient';
import {
  MediaItem,
  Episode,
  StreamSource,
  QualityOption,
  DownloadOption,
  ScheduleDay,
  AlphabetGroup,
  Genre
} from '../types';

const ANIME_BASE_URL = 'https://otakudesu.show';
const OTAKUDESU_MIRROR_HOSTS = [
  'otakudesu.show',
  'otakudesu.blog',
  'otakudesu.cloud',
  'otakudesu.cam',
];
const DONGHUA_BASE_URL = 'https://anichin.ro';
const ANICHIN_MIRROR_HOSTS = [
  'ani-chin.id',
  'anichin.ro',
  'anichin.moe',
  'anichin.live',
  'anichin.cafe',
  'anichin.vip',
  'anichin.asia',
  'anichin.ink',
];

function decodeBase64(str: string): string {
  try {
    return decodeURIComponent(escape(atob(str)));
  } catch (_) {
    try {
      return atob(str);
    } catch (_) {
      return '';
    }
  }
}

class AnimeDonghuaService {
  private animeBaseUrl = ANIME_BASE_URL;
  private donghuaBaseUrl = DONGHUA_BASE_URL;

  private ongoingPosterMap: Map<string, string> = new Map();
  private donghuaCache = {
    ongoing: null as MediaItem[] | null,
    ongoingTimestamp: 0,
    schedule: null as ScheduleDay[] | null,
    scheduleTimestamp: 0
  };
  private readonly CACHE_TTL = 10 * 60 * 1000;

  // -------------------------------------------------------------
  // Helpers
  // -------------------------------------------------------------

  private cleanText(str: string): string {
    if (!str) return '';
    return str
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private extractSlug(url: string, baseUrl?: string): string {
    if (!url) return '';
    try {
      const parsed = new URL(url, baseUrl || this.animeBaseUrl);
      const parts = parsed.pathname.split('/').filter(Boolean);
      return parts[parts.length - 1] || '';
    } catch (_) {
      const cleaned = url.replace(/\/+$/, '');
      const parts = cleaned.split('/');
      return parts[parts.length - 1] || '';
    }
  }

  private resolveUrl(url: string, baseUrl: string): string {
    if (!url) return '';
    try {
      return new URL(url, baseUrl).href;
    } catch (_) {
      return url;
    }
  }

  private normalizeAnimeUrl(url: string): string {
    if (!url || typeof url !== 'string') return url;
    try {
      const parsed = new URL(url, this.animeBaseUrl);
      const host = parsed.hostname.toLowerCase();
      if (OTAKUDESU_MIRROR_HOSTS.some((m) => host === m || host.endsWith('.' + m))) {
        return `${this.animeBaseUrl}${parsed.pathname}${parsed.search}`;
      }
      return parsed.href;
    } catch (_) {
      return url;
    }
  }

  private async fetchAnimeHtml(urlOrPath: string): Promise<string> {
    const normalized = urlOrPath.startsWith('http')
      ? this.normalizeAnimeUrl(urlOrPath)
      : `${this.animeBaseUrl}${urlOrPath.startsWith('/') ? '' : '/'}${urlOrPath}`;
    try {
      return await httpClient.getText(normalized, { headers: { Referer: this.animeBaseUrl } });
    } catch (primaryErr) {
      let relPath = normalized;
      try {
        const u = new URL(normalized);
        relPath = `${u.pathname}${u.search}`;
      } catch (_) {}
      for (const host of OTAKUDESU_MIRROR_HOSTS) {
        const mirrorOrigin = `https://${host}`;
        if (mirrorOrigin === this.animeBaseUrl) continue;
        try {
          const candidateUrl = `${mirrorOrigin}${relPath.startsWith('/') ? '' : '/'}${relPath}`;
          const html = await httpClient.getText(candidateUrl, { headers: { Referer: mirrorOrigin } });
          if (html && html.length > 200) {
            this.animeBaseUrl = mirrorOrigin;
            return html;
          }
        } catch (_) {}
      }
      throw primaryErr;
    }
  }

  private normalizeDonghuaUrl(url: string): string {
    if (!url || typeof url !== 'string') return url;
    try {
      const parsed = new URL(url, this.donghuaBaseUrl);
      const host = parsed.hostname.toLowerCase();
      if (ANICHIN_MIRROR_HOSTS.some((m) => host === m || host.endsWith('.' + m))) {
        return `${this.donghuaBaseUrl}${parsed.pathname}${parsed.search}`;
      }
      return parsed.href;
    } catch (_) {
      return url;
    }
  }

  /**
   * Safe Dean Edwards unpacker without dangerous execution
   */
  public unpackJs(packed: string): string | null {
    if (!packed) return null;
    const match = packed.match(/}\s*\(\s*['"]([\s\S]*?)['"]\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*['"]([\s\S]*?)['"]\.split\(['"]\|['"]\)/);
    if (!match) return null;

    let [_, p, aStr, cStr, kStr] = match;
    const a = parseInt(aStr, 10);
    let c = parseInt(cStr, 10);
    const k = kStr.split('|');

    const baseDecode = (val: number, radix: number): string => {
      const chars = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
      if (radix <= 36) return val.toString(radix);
      let res = '';
      while (val > 0) {
        res = chars[val % radix] + res;
        val = Math.floor(val / radix);
      }
      return res || '0';
    };

    while (c--) {
      const token = baseDecode(c, a);
      if (k[c]) {
        p = p.replace(new RegExp('\\b' + token + '\\b', 'g'), k[c]);
      }
    }
    return p;
  }

  public async isStreamAlive(url: string, referer?: string): Promise<boolean> {
    if (!url) return false;
    const clean = url.replace(/&amp;/g, '&');
    try {
      const headers: Record<string, string> = {
        'Referer': referer || this.animeBaseUrl
      };
      const res = await httpClient.head(clean, { headers, timeout: 4000 });
      return res.status >= 200 && res.status < 400;
    } catch (_) {
      return true; // Default to allow attempt if HEAD check is unviable in client
    }
  }

  // -------------------------------------------------------------
  // 1. Ongoing Releases
  // -------------------------------------------------------------

  public async getOngoingAnime(page = 1): Promise<{ page: number; hasNextPage: boolean; animeList: MediaItem[] }> {
    const path = page > 1 ? `/ongoing-anime/page/${page}/` : '/ongoing-anime/';
    const html = await this.fetchAnimeHtml(path);

    const animeList: MediaItem[] = [];
    const itemRegex = /<div class=['"]detpost['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/li>/gi;
    let match;

    while ((match = itemRegex.exec(html)) !== null) {
      const block = match[1];

      const epMatch = block.match(/<div class=['"]epz['"][^>]*>([\s\S]*?)<\/div>/i);
      const dayMatch = block.match(/<div class=['"]epztipe['"][^>]*>([\s\S]*?)<\/div>/i);
      const dateMatch = block.match(/<div class=['"]newnime['"][^>]*>([\s\S]*?)<\/div>/i);
      const linkMatch = block.match(/<a href=['"]([^'"]+)['"][^>]*>/i);
      const imgMatch = block.match(/<img[^>]+src=['"]([^'"]+)['"][^>]*>/i);
      const titleMatch = block.match(/<h2 class=['"]jdlflm['"][^>]*>([^<]+)<\/h2>/i);

      if (linkMatch && (titleMatch || imgMatch)) {
        const itemSlug = this.extractSlug(linkMatch[1]);
        const itemPoster = imgMatch ? imgMatch[1] : '';
        if (itemSlug && itemPoster) {
          this.ongoingPosterMap.set(itemSlug, itemPoster);
        }

        animeList.push({
          id: itemSlug || linkMatch[1],
          title: titleMatch ? titleMatch[1].trim() : '',
          url: linkMatch[1],
          slug: itemSlug,
          poster: itemPoster,
          episode: epMatch ? this.cleanText(epMatch[1]) : '',
          latestEpisode: epMatch ? this.cleanText(epMatch[1]) : '',
          day: dayMatch ? this.cleanText(dayMatch[1]) : '',
          date: dateMatch ? this.cleanText(dateMatch[1]) : '',
          type: 'anime',
          typeName: 'Anime',
          isDonghua: false,
          source: 'anime'
        });
      }
    }

    const hasNextPage = /class=['"]next page-numbers['"]/i.test(html) || /class=['"]pagenavix['"]/i.test(html);
    return { page, hasNextPage, animeList };
  }

  public async getOngoingDonghua(page = 1): Promise<{ page: number; hasNextPage: boolean; animeList: MediaItem[] }> {
    if (page === 1 && this.donghuaCache.ongoing && Date.now() - this.donghuaCache.ongoingTimestamp < this.CACHE_TTL) {
      return { page: 1, hasNextPage: true, animeList: this.donghuaCache.ongoing };
    }

    const path = page > 1 ? `/anime?page=${page}` : '/';
    const url = `${this.donghuaBaseUrl}${path}`;
    const html = await httpClient.getText(url, { headers: { 'Referer': this.donghuaBaseUrl } });

    const items: MediaItem[] = [];
    const articleRegex = /<article[^>]+class=['"]bs[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/article>/gi;
    let m;

    while ((m = articleRegex.exec(html)) !== null) {
      const rawUrl = m[1];
      const rawTitle = m[2];
      const rawPoster = m[3];

      const epMatch = m[0].match(/<span[^>]*class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);
      const seriesTitleMatch = m[0].match(/<div[^>]*class=['"]tt['"][^>]*>([\s\S]*?)(?:<h2|$)/i);
      const resolvedTitle = seriesTitleMatch ? this.cleanText(seriesTitleMatch[1]) : this.cleanText(rawTitle);

      items.push({
        id: this.extractSlug(rawUrl, this.donghuaBaseUrl) || rawUrl,
        title: resolvedTitle,
        url: this.resolveUrl(rawUrl, this.donghuaBaseUrl),
        slug: this.extractSlug(rawUrl, this.donghuaBaseUrl),
        poster: this.resolveUrl(rawPoster, this.donghuaBaseUrl),
        latestEpisode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
        episode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
        type: 'donghua',
        typeName: 'Donghua',
        isDonghua: true,
        source: 'donghua'
      });
    }

    if (page === 1) {
      this.donghuaCache.ongoing = items;
      this.donghuaCache.ongoingTimestamp = Date.now();
    }

    return { page, hasNextPage: items.length >= 10, animeList: items };
  }

  public async getOngoing(page = 1, source: 'anime' | 'donghua' | 'all' = 'all'): Promise<MediaItem[]> {
    if (source === 'anime') {
      const res = await this.getOngoingAnime(page);
      return res.animeList;
    }
    if (source === 'donghua') {
      const res = await this.getOngoingDonghua(page);
      return res.animeList;
    }

    // Combined: interleave or merge
    const [animeRes, donghuaRes] = await Promise.allSettled([
      this.getOngoingAnime(page),
      this.getOngoingDonghua(page)
    ]);

    const aList = animeRes.status === 'fulfilled' ? animeRes.value.animeList : [];
    const dList = donghuaRes.status === 'fulfilled' ? donghuaRes.value.animeList : [];

    const merged: MediaItem[] = [];
    const maxLen = Math.max(aList.length, dList.length);
    for (let i = 0; i < maxLen; i++) {
      if (i < aList.length) merged.push(aList[i]);
      if (i < dList.length) merged.push(dList[i]);
    }
    return merged;
  }

  // -------------------------------------------------------------
  // 2. Weekly Release Schedule
  // -------------------------------------------------------------

  public async getSchedule(source: 'anime' | 'donghua' | 'all' = 'all'): Promise<ScheduleDay[]> {
    if (source === 'donghua') {
      return await this.getDonghuaSchedule();
    }
    if (source === 'anime') {
      return await this.getAnimeSchedule();
    }

    const [animeSched, donghuaSched] = await Promise.allSettled([
      this.getAnimeSchedule(),
      this.getDonghuaSchedule()
    ]);

    const aDays = animeSched.status === 'fulfilled' ? animeSched.value : [];
    const dDays = donghuaSched.status === 'fulfilled' ? donghuaSched.value : [];

    // Merge by day name
    const mergedMap = new Map<string, MediaItem[]>();
    const dayOrder = ['Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu', 'Minggu'];

    aDays.forEach(d => {
      mergedMap.set(d.day, [...(mergedMap.get(d.day) || []), ...d.animeList]);
    });
    dDays.forEach(d => {
      mergedMap.set(d.day, [...(mergedMap.get(d.day) || []), ...d.animeList]);
    });

    return dayOrder.map(day => ({
      day,
      animeList: mergedMap.get(day) || []
    }));
  }

  private async getAnimeSchedule(): Promise<ScheduleDay[]> {
    const html = await this.fetchAnimeHtml('/jadwal-rilis/');
    const scheduleDays: ScheduleDay[] = [];

    const dayRegex = /<div class=['"]kglist321['"][^>]*>[\s\S]*?<h2>([^<]+)<\/h2>([\s\S]*?)<\/div>/gi;
    let match;

    while ((match = dayRegex.exec(html)) !== null) {
      const dayName = match[1].trim();
      const content = match[2];

      const animeItems: MediaItem[] = [];
      const linkRegex = /<a href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi;
      let linkMatch;

      while ((linkMatch = linkRegex.exec(content)) !== null) {
        const title = linkMatch[2].trim();
        const itemUrl = linkMatch[1];
        const slug = this.extractSlug(itemUrl);
        const poster = this.ongoingPosterMap.get(slug) || '';

        animeItems.push({
          id: slug || itemUrl,
          title,
          url: itemUrl,
          slug,
          poster,
          type: 'anime',
          typeName: 'Anime',
          source: 'anime'
        });
      }

      scheduleDays.push({
        day: dayName,
        animeList: animeItems
      });
    }

    return scheduleDays;
  }

  private async getDonghuaSchedule(): Promise<ScheduleDay[]> {
    if (this.donghuaCache.schedule && Date.now() - this.donghuaCache.scheduleTimestamp < this.CACHE_TTL) {
      return this.donghuaCache.schedule;
    }

    const url = `${this.donghuaBaseUrl}/schedule`;
    const html = await httpClient.getText(url, { headers: { 'Referer': this.donghuaBaseUrl } });
    const schedule: ScheduleDay[] = [];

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

      const animeList: MediaItem[] = [];
      const itemRegex = /<div[^>]+class=['"]bsx['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/div>/gi;
      let m;

      while ((m = itemRegex.exec(blockHtml)) !== null) {
        const itemUrl = m[1];
        const title = this.cleanText(m[2]);
        const poster = m[3];
        const epMatch = m[0].match(/<span[^>]*class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);

        animeList.push({
          id: this.extractSlug(itemUrl, this.donghuaBaseUrl) || itemUrl,
          title,
          url: this.resolveUrl(itemUrl, this.donghuaBaseUrl),
          slug: this.extractSlug(itemUrl, this.donghuaBaseUrl),
          poster: this.resolveUrl(poster, this.donghuaBaseUrl),
          episode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
          type: 'donghua',
          typeName: 'Donghua',
          source: 'donghua',
          isDonghua: true
        });
      }

      schedule.push({
        day: label,
        dayEn: en,
        animeList
      });
    });

    this.donghuaCache.schedule = schedule;
    this.donghuaCache.scheduleTimestamp = Date.now();
    return schedule;
  }

  // -------------------------------------------------------------
  // 3. Genres & Catalog by Genre
  // -------------------------------------------------------------

  public async getGenres(): Promise<Genre[]> {
    const html = await this.fetchAnimeHtml('/genre-list/');
    const genres: Genre[] = [];

    const genreRegex = /<a href=['"](\/genres\/[^'"]+)['"][^>]*>([^<]+)<\/a>/gi;
    let match;

    while ((match = genreRegex.exec(html)) !== null) {
      const path = match[1];
      const name = match[2].trim();
      const slug = path.replace(/\/genres\//i, '').replace(/\//g, '');
      genres.push({ name, slug });
    }

    return genres;
  }

  public async getAnimeByGenre(genreSlug: string, page = 1): Promise<{ genre: string; page: number; hasNextPage: boolean; animeList: MediaItem[] }> {
    const cleanSlug = genreSlug.replace(/^\/genres\//, '').replace(/\//g, '');
    const path = page > 1 ? `/genres/${cleanSlug}/page/${page}/` : `/genres/${cleanSlug}/`;
    const html = await this.fetchAnimeHtml(path);

    const animeList: MediaItem[] = [];
    const itemRegex = /<div class=['"]col-anime['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi;
    let match;

    while ((match = itemRegex.exec(html)) !== null) {
      const block = match[1];
      const titleMatch = block.match(/<div class=['"]col-anime-title['"][^>]*><a href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/i);
      const imgMatch = block.match(/<img[^>]+src=['"]([^'"]+)['"][^>]*>/i);
      const studioMatch = block.match(/<div class=['"]col-anime-studio['"][^>]*>([^<]+)<\/div>/i);
      const epsMatch = block.match(/<div class=['"]col-anime-eps['"][^>]*>([^<]+)<\/div>/i);
      const ratingMatch = block.match(/<div class=['"]col-anime-rating['"][^>]*>([^<]+)<\/div>/i);
      const synopsisMatch = block.match(/<div class=['"]col-synopsis['"][^>]*>([\s\S]*?)<\/div>/i);

      if (titleMatch) {
        const aSlug = this.extractSlug(titleMatch[1]);
        animeList.push({
          id: aSlug || titleMatch[1],
          title: titleMatch[2].trim(),
          url: titleMatch[1],
          slug: aSlug,
          poster: imgMatch ? imgMatch[1] : '',
          studio: studioMatch ? studioMatch[1].trim() : '',
          totalEpisodes: epsMatch ? epsMatch[1].trim() : '',
          rating: ratingMatch ? ratingMatch[1].trim() : '',
          synopsis: synopsisMatch ? this.cleanText(synopsisMatch[1]) : '',
          type: 'anime',
          source: 'anime'
        });
      }
    }

    const hasNextPage = /class=['"]next page-numbers['"]/i.test(html);
    return { genre: cleanSlug, page, hasNextPage, animeList };
  }

  // -------------------------------------------------------------
  // 4. A-Z Directory
  // -------------------------------------------------------------

  public async getAnimeList(): Promise<AlphabetGroup[]> {
    const html = await this.fetchAnimeHtml('/anime-list/');
    const groups: AlphabetGroup[] = [];

    const blockRegex = /<div class=['"]bariskelom['"]>([\s\S]*?)(?=<div class=['"]bariskelom['"]|<div id=['"]footer['"]|$)/gi;
    let match;

    while ((match = blockRegex.exec(html)) !== null) {
      const block = match[1];
      const letterMatch = block.match(/<div class=['"]barispenz['"]>[\s\S]*?<a[^>]*>([^<]+)<\/a>/i);
      if (!letterMatch) continue;
      const letter = letterMatch[1].trim();

      const items: MediaItem[] = [];
      const linkRegex = /<a class=['"]hodebgst['"][^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
      let lMatch;

      while ((lMatch = linkRegex.exec(block)) !== null) {
        const itemUrl = lMatch[1];
        const rawTitle = lMatch[2].replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&#8211;/g, '-').trim();
        if (rawTitle) {
          const aSlug = this.extractSlug(itemUrl);
          items.push({
            id: aSlug || itemUrl,
            title: rawTitle,
            url: itemUrl,
            slug: aSlug,
            poster: '',
            type: 'anime',
            source: 'anime'
          });
        }
      }

      if (items.length > 0) {
        groups.push({ letter, items });
      }
    }

    return groups;
  }

  // -------------------------------------------------------------
  // 5. Search
  // -------------------------------------------------------------

  public async search(query: string, type: 'all' | 'anime' | 'donghua' = 'all'): Promise<MediaItem[]> {
    if (!query || !query.trim()) return [];
    const q = query.trim();

    if (type === 'anime') {
      return await this.searchAnime(q);
    }
    if (type === 'donghua') {
      return await this.searchDonghua(q);
    }

    const [aRes, dRes] = await Promise.allSettled([
      this.searchAnime(q),
      this.searchDonghua(q)
    ]);

    const animeResults = aRes.status === 'fulfilled' ? aRes.value : [];
    const donghuaResults = dRes.status === 'fulfilled' ? dRes.value : [];
    return [...animeResults, ...donghuaResults];
  }

  private async searchAnime(query: string): Promise<MediaItem[]> {
    const encoded = encodeURIComponent(query);
    const html = await this.fetchAnimeHtml(`/?s=${encoded}&post_type=anime`);

    const results: MediaItem[] = [];
    const liRegex = /<ul class=['"]chivsrc['"][^>]*>([\s\S]*?)<\/ul>/i;
    const containerMatch = html.match(liRegex);

    if (containerMatch) {
      const itemRegex = /<li[^>]*>([\s\S]*?)<\/li>/gi;
      let match;

      while ((match = itemRegex.exec(containerMatch[1])) !== null) {
        const block = match[1];
        const imgMatch = block.match(/<img[^>]+src=['"]([^'"]+)['"][^>]*>/i);
        const titleMatch = block.match(/<h2><a href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a><\/h2>/i);
        const genresMatch = block.match(/<b>Genres<\/b>\s*:\s*([\s\S]*?)<\/div>/i);
        const statusMatch = block.match(/<b>Status<\/b>\s*:\s*([^<]+)/i);
        const ratingMatch = block.match(/<b>Rating<\/b>\s*:\s*([^<]+)/i);

        if (titleMatch) {
          const aSlug = this.extractSlug(titleMatch[1]);
          results.push({
            id: aSlug || titleMatch[1],
            title: titleMatch[2].trim(),
            url: titleMatch[1],
            slug: aSlug,
            poster: imgMatch ? imgMatch[1] : '',
            status: statusMatch ? statusMatch[1].trim() : '',
            rating: ratingMatch ? ratingMatch[1].trim() : '',
            type: 'anime',
            typeName: 'Anime',
            source: 'anime'
          });
        }
      }
    }

    return results;
  }

  private async searchDonghua(query: string): Promise<MediaItem[]> {
    const cleanQuery = query.trim();
    const url = `${this.donghuaBaseUrl}/search?s=${encodeURIComponent(cleanQuery)}`;
    let html = '';
    try {
      html = await httpClient.getText(url, { headers: { Referer: this.donghuaBaseUrl }, useCookies: false });
    } catch (_) {
      try {
        html = await httpClient.getText(`${this.donghuaBaseUrl}/?s=${encodeURIComponent(cleanQuery)}`, {
          headers: { Referer: this.donghuaBaseUrl },
          useCookies: false,
        });
      } catch (_) {}
    }

    const results: MediaItem[] = [];
    const articleRegex = /<article[^>]+class=['"]bs[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]+title=['"]([^'"]+)['"][\s\S]*?<img[^>]+src=['"]([^'"]+)['"][\s\S]*?<\/article>/gi;
    let m;

    while ((m = articleRegex.exec(html)) !== null) {
      const rawUrl = m[1];
      const rawTitle = m[2];
      const rawPoster = m[3];
      const epMatch = m[0].match(/<span[^>]+class=['"]epx['"][^>]*>([\s\S]*?)<\/span>/i);
      const seriesTitleMatch = m[0].match(/<div[^>]*class=['"]tt['"][^>]*>([\s\S]*?)(?:<h2|$)/i);
      const resolvedTitle = seriesTitleMatch ? this.cleanText(seriesTitleMatch[1]) : this.cleanText(rawTitle);

      results.push({
        id: this.extractSlug(rawUrl, this.donghuaBaseUrl) || rawUrl,
        title: resolvedTitle,
        url: this.resolveUrl(rawUrl, this.donghuaBaseUrl),
        slug: this.extractSlug(rawUrl, this.donghuaBaseUrl),
        poster: this.resolveUrl(rawPoster, this.donghuaBaseUrl),
        latestEpisode: epMatch ? this.cleanText(epMatch[1]) : 'Donghua',
        type: 'donghua',
        typeName: 'Donghua',
        source: 'donghua',
        isDonghua: true
      });
    }

    if (results.length === 0) {
      try {
        const sugData = await httpClient.get<any>(
          `${this.donghuaBaseUrl}/api/theme/search/suggestions?keyword=${encodeURIComponent(cleanQuery)}`,
          {
            headers: {
              Accept: 'application/json',
              Referer: this.donghuaBaseUrl,
              'X-Requested-With': 'XMLHttpRequest',
            },
            useCookies: false,
          },
        );
        const sugHtml = sugData?.html || '';
        const liRegex = /<li>\s*<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/li>/gi;
        let lm;
        while ((lm = liRegex.exec(sugHtml)) !== null) {
          const href = lm[1];
          const block = lm[2];
          const imgM = block.match(/<img[^>]+src=['"]([^'"]+)['"]/i);
          const titleM =
            block.match(/<span[^>]*class=['"][^'"]*post-title[^'"]*['"][^>]*>([\s\S]*?)<\/span>/i) ||
            block.match(/alt=['"]([^'"]+)['"]/i);
          const tText = this.cleanText((titleM ? titleM[1] : block).replace(/<[^>]+>/g, ''));
          if (href && tText) {
            results.push({
              id: this.extractSlug(href, this.donghuaBaseUrl) || href,
              title: tText,
              url: this.resolveUrl(href, this.donghuaBaseUrl),
              slug: this.extractSlug(href, this.donghuaBaseUrl),
              poster: this.resolveUrl(imgM ? imgM[1] : '', this.donghuaBaseUrl),
              latestEpisode: 'Donghua',
              type: 'donghua',
              typeName: 'Donghua',
              source: 'donghua',
              isDonghua: true,
            });
          }
        }
      } catch (_) {}
    }

    return results;
  }

  // -------------------------------------------------------------
  // 6. Series Detail & Episode List
  // -------------------------------------------------------------

  public async getDetail(urlOrSlug: string, source: 'anime' | 'donghua' = 'anime'): Promise<MediaItem> {
    if (source === 'donghua' || urlOrSlug.includes('anichin') || urlOrSlug.includes('/donghua/')) {
      return await this.getDonghuaDetail(urlOrSlug);
    }
    return await this.getAnimeDetail(urlOrSlug);
  }

  private async getAnimeDetail(urlOrSlug: string): Promise<MediaItem> {
    let url = urlOrSlug.startsWith('http') ? this.normalizeAnimeUrl(urlOrSlug) : `${this.animeBaseUrl}/anime/${urlOrSlug.replace(/^\/anime\//, '')}/`;

    if (url.includes('/episode/')) {
      try {
        const epHtml = await this.fetchAnimeHtml(url);
        const parentMatch = epHtml.match(/<a[^>]+href=['"]([^'"]*\/anime\/[^'"]*)['"][^>]*>/i);
        if (parentMatch && parentMatch[1]) {
          url = this.normalizeAnimeUrl(parentMatch[1]);
        } else {
          const epSlug = this.extractSlug(url);
          const deducedSlug = epSlug.replace(/-episode-\d+.*$/, '');
          url = `${this.animeBaseUrl}/anime/${deducedSlug}/`;
        }
      } catch (_) {}
    }

    const html = await this.fetchAnimeHtml(url);

    const posterMatch = html.match(/<div class=['"]fotoanime['"][^>]*>[\s\S]*?<img[^>]+src=['"]([^'"]+)['"]/i);
    const infoBlock = html.match(/<div class=['"]infozin['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
    const infoText = infoBlock ? infoBlock[1] : html;

    const extractMeta = (field: string) => {
      const reg = new RegExp(`<b>${field}<\\/b>\\s*:\\s*([^<\\n\\r]+)`, 'i');
      const m = infoText.match(reg);
      return m ? m[1].replace(/<\/span>|<\/p>/g, '').trim() : '';
    };

    const parsedTitle = extractMeta('Judul') || (html.match(/<h1[^>]*>([^<]+)<\/h1>/i) ? html.match(/<h1[^>]*>([^<]+)<\/h1>/i)![1] : '');
    const japaneseTitle = extractMeta('Japanese');
    const score = extractMeta('Skor');
    const producer = extractMeta('Produser');
    const type = extractMeta('Tipe');
    const status = extractMeta('Status');
    const totalEpisodes = extractMeta('Total Episode');
    const duration = extractMeta('Durasi');
    const releaseDate = extractMeta('Tanggal Rilis');
    const studio = extractMeta('Studio');

    const genres: Genre[] = [];
    const genreBlock = infoText.match(/<b>Genre<\/b>\s*:\s*([\s\S]*?)<\/span>/i) || infoText.match(/<b>Genre<\/b>\s*:\s*([\s\S]*?)<\/p>/i);
    if (genreBlock) {
      const gRegex = /<a[^>]+href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi;
      let gm;
      while ((gm = gRegex.exec(genreBlock[1])) !== null) {
        genres.push({
          name: gm[2].trim(),
          slug: this.extractSlug(gm[1])
        });
      }
    }

    const synBlock = html.match(/<div class=['"]sinopc['"][^>]*>([\s\S]*?)<\/div>/i);
    const synopsis = synBlock ? this.cleanText(synBlock[1]) : '';

    const episodes: Episode[] = [];
    const epRegex = /<li>[\s\S]*?<span><a href=['"]((?:https?:\/\/[^'"]+)?\/episode\/[^'"]+)['"][^>]*>([^<]+)<\/a><\/span>(?:[\s\S]*?<span class=['"]zeebr['"][^>]*>([^<]+)<\/span>)?[\s\S]*?<\/li>/gi;
    let em;
    while ((em = epRegex.exec(html)) !== null) {
      const epUrl = em[1].startsWith('http') ? em[1] : `${this.animeBaseUrl}${em[1].startsWith('/') ? '' : '/'}${em[1]}`;
      episodes.push({
        title: em[2].trim(),
        url: epUrl,
        slug: this.extractSlug(epUrl),
        date: em[3] ? em[3].trim() : '',
        source: 'anime'
      });
    }

    // Sort ascending
    episodes.sort((a, b) => {
      const isOvaA = /ova|special|sp\b/i.test(a.title);
      const isOvaB = /ova|special|sp\b/i.test(b.title);
      const getNum = (ep: Episode) => {
        const m = (ep.title + ' ' + ep.slug).match(/episode[-_\s]*([0-9]+(?:\.[0-9]+)?)/i) || 
                  (ep.title + ' ' + ep.slug).match(/ep[-_\s]*([0-9]+(?:\.[0-9]+)?)/i);
        return m ? parseFloat(m[1]) : 0;
      };
      const numA = getNum(a);
      const numB = getNum(b);

      if (!isOvaA && isOvaB) return -1;
      if (isOvaA && !isOvaB) return 1;
      if (numA > 0 && numB > 0 && numA !== numB) return numA - numB;
      return 0;
    });

    return {
      title: parsedTitle ? parsedTitle.replace('Subtitle Indonesia', '').trim() : '',
      url,
      slug: this.extractSlug(url),
      poster: posterMatch ? posterMatch[1] : '',
      japaneseTitle,
      score,
      rating: score,
      producer,
      type: 'anime',
      typeName: type || 'Anime',
      status,
      totalEpisodes,
      duration,
      releaseDate,
      studio,
      genres,
      synopsis,
      episodes,
      source: 'anime',
      isDonghua: false
    };
  }

  private async getDonghuaDetail(urlOrSlug: string): Promise<MediaItem> {
    let url = urlOrSlug.startsWith('http') ? urlOrSlug : `${this.donghuaBaseUrl}/anime/${urlOrSlug.replace(/^\/anime\//, '')}`;
    let html = await httpClient.getText(url, { headers: { 'Referer': this.donghuaBaseUrl } });

    if (!html.includes('class="eplister"') && !html.includes("class='eplister'")) {
      const seriesLinkMatch = html.match(/<div[^>]*class=['"][^'"]*ts-breadcrumb[^'"]*['"][\s\S]*?<a[^>]+href=['"]([^'"]*\/anime\/[^'"]+)['"]/i) ||
                              html.match(/<a[^>]+href=['"](https?:\/\/[^'"]*\/anime\/[^'"]+)['"][^>]*>/i);
      if (seriesLinkMatch) {
        const rawSeriesUrl = seriesLinkMatch[1];
        url = this.resolveUrl(rawSeriesUrl, this.donghuaBaseUrl);
        html = await httpClient.getText(url, { headers: { 'Referer': this.donghuaBaseUrl } });
      }
    }

    const titleMatch = html.match(/<h1[^>]*class=['"]entry-title['"][^>]*>([\s\S]*?)<\/h1>/i);
    const title = titleMatch ? this.cleanText(titleMatch[1].replace(/Subtitle Indonesia.*$/i, '')) : 'Donghua Series';

    const posterMatch = html.match(/<div[^>]*class=['"]thumb['"][^>]*>\s*<img[^>]+src=['"]([^'"]+)['"]/i);
    const poster = posterMatch ? this.resolveUrl(posterMatch[1], this.donghuaBaseUrl) : '';

    const synMatch = html.match(/<div[^>]*class=['"]desc mindes['"][^>]*>([\s\S]*?)<\/div>/i) ||
                     html.match(/<div[^>]*class=['"]entry-content['"][^>]*>([\s\S]*?)<\/div>/i);
    const synopsis = synMatch ? this.cleanText(synMatch[1]) : '';

    const rateMatch = html.match(/Rating\s*([0-9.]+)/i) || html.match(/<div class=['"]numscore['"][^>]*>([0-9.]+)<\/div>/i);
    const score = rateMatch ? rateMatch[1] : '8.5';

    const statusMatch = html.match(/<b>Status:<\/b>\s*([^<]+)/i);
    const status = statusMatch ? this.cleanText(statusMatch[1]) : 'Ongoing';

    const genres: Genre[] = [];
    const genxedMatch = html.match(/<div[^>]*class=['"][^'"]*genxed[^'"]*['"][^>]*>([\s\S]*?)<\/div>/i);
    const genreRegex = /<a[^>]+href=['"](?:https?:\/\/[^'"]+)?\/genres\/([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    let gm;
    while ((gm = genreRegex.exec(genxedMatch ? genxedMatch[1] : html)) !== null) {
      genres.push({
        name: this.cleanText(gm[2]),
        slug: this.extractSlug(gm[1], this.donghuaBaseUrl)
      });
    }

    const episodes: Episode[] = [];
    const epRegex = /<li[^>]*data-index=['"]([^'"]+)['"][^>]*>[\s\S]*?<a[^>]+href=['"]([^'"]+)['"][^>]*>[\s\S]*?<div[^>]+class=['"]epl-num['"][^>]*>([\s\S]*?)<\/div>[\s\S]*?<div[^>]+class=['"]epl-title['"][^>]*>([\s\S]*?)<\/div>/gi;
    let em;
    while ((em = epRegex.exec(html)) !== null) {
      episodes.push({
        index: em[1],
        url: this.resolveUrl(em[2], this.donghuaBaseUrl),
        slug: this.extractSlug(em[2], this.donghuaBaseUrl),
        episodeNumber: em[3].trim(),
        title: this.cleanText(em[4]) || `${title} Episode ${em[3].trim()}`,
        source: 'donghua'
      });
    }

    episodes.sort((a, b) => {
      const numA = parseFloat(String(a.episodeNumber || 0)) || 0;
      const numB = parseFloat(String(b.episodeNumber || 0)) || 0;
      return numA - numB;
    });

    return {
      title,
      url,
      slug: this.extractSlug(url, this.donghuaBaseUrl),
      poster,
      score,
      rating: score,
      status,
      type: 'donghua',
      typeName: 'Donghua',
      genres,
      synopsis,
      episodes,
      source: 'donghua',
      isDonghua: true
    };
  }

  // -------------------------------------------------------------
  // 7. Video Stream Resolvers
  // -------------------------------------------------------------

  public async getEpisodeStream(urlOrSlug: string, source: 'anime' | 'donghua' = 'anime'): Promise<StreamSource> {
    if (source === 'donghua' || urlOrSlug.includes('anichin') || urlOrSlug.includes('/donghua/')) {
      return await this.getDonghuaEpisodeStream(urlOrSlug);
    }
    return await this.getAnimeEpisodeStream(urlOrSlug);
  }

  private parseMirrorsAndActions(html: string) {
    const mirrorRegex = /<li[^>]*><a[^>]+data-content=['"]([^'"]+)['"][^>]*>([^<]+)<\/a><\/li>/gi;
    let m;
    const mirrors: Array<{ server: string; data: any; rawContent: string }> = [];
    while ((m = mirrorRegex.exec(html || '')) !== null) {
      try {
        const raw = atob(m[1]);
        const data = JSON.parse(raw);
        mirrors.push({
          server: m[2].trim(),
          data,
          rawContent: m[1],
        });
      } catch (_) {}
    }

    let nonceAction = 'aa1208d27f29ca340c92c66d1926f13f';
    let streamAction = '2a3505c93b0035d3f455df82bf976b84';
    const nonceActionMatch = (html || '').match(/data:\s*\{\s*action:\s*["']([a-f0-9]{32})["']\s*\}/i);
    if (nonceActionMatch) nonceAction = nonceActionMatch[1];
    const streamActionMatch =
      (html || '').match(/nonce:[^,]+,\s*action:\s*["']([a-f0-9]{32})["']/i) ||
      (html || '').match(/action:\s*["']([a-f0-9]{32})["'],\s*nonce:/i) ||
      (html || '').match(/action:\s*["']([a-f0-9]{32})["']/i);
    if (streamActionMatch) streamAction = streamActionMatch[1];

    return { mirrors, nonceAction, streamAction };
  }

  private extractAnimeAvailableServers(
    html: string,
    pageUrl: string,
    embedUrl: string | null,
    activeStreamUrl: string | null,
    activeStreamType: 'direct' | 'hls' | 'iframe' | null,
    chosenServer: string,
    downloadOptions: DownloadOption[],
  ) {
    const servers: any[] = [];
    const seen = new Set<string>();

    if (embedUrl) {
      const name = 'Desustream (Default)';
      seen.add(name);
      servers.push({
        id: 'default-embed',
        name,
        quality: 'Auto',
        label: 'Desustream (Default)',
        embedUrl,
        streamUrl: activeStreamType === 'iframe' ? embedUrl : activeStreamUrl,
        streamType: activeStreamType || 'iframe',
        isDefault: chosenServer.startsWith('Desustream'),
        source: 'otakudesu',
      });
    }

    const { mirrors, nonceAction, streamAction } = this.parseMirrorsAndActions(html);
    const qualityPriority: Record<string, number> = { '1080p': 4, '720p': 3, '480p': 2, '360p': 1 };
    const preferredServers = ['vidhide', 'odvidhide', 'yourupload', 'yuplod', 'odstream', 'arcg', 'ondesuvip', 'desu', 'mega', 'acefile'];

    const sortedMirrors = [...mirrors]
      .filter((mr) => !/solidfiles/i.test(mr.server))
      .sort((a, b) => {
        const qA = qualityPriority[a.data?.q] || 0;
        const qB = qualityPriority[b.data?.q] || 0;
        if (qB !== qA) return qB - qA;
        const sA = preferredServers.findIndex((s) => a.server.toLowerCase().includes(s));
        const sB = preferredServers.findIndex((s) => b.server.toLowerCase().includes(s));
        return (sA === -1 ? 99 : sA) - (sB === -1 ? 99 : sB);
      });

    for (const mr of sortedMirrors) {
      const q = mr.data?.q || 'Auto';
      const displayName = `${mr.server} (${q})`;
      if (seen.has(displayName)) continue;
      seen.add(displayName);
      const isChosen = chosenServer === displayName;
      servers.push({
        id: `mirror-${q}-${mr.server}-${mr.data?.i ?? 0}`,
        name: displayName,
        host: mr.server,
        quality: q,
        label: `${mr.server} • ${q}`,
        streamUrl: isChosen ? activeStreamUrl : null,
        streamType: isChosen ? activeStreamType : null,
        isDefault: isChosen,
        source: 'otakudesu',
        mirrorPayload: {
          pageUrl,
          id: mr.data.id,
          i: mr.data.i,
          q,
          server: mr.server,
          nonceAction,
          streamAction,
        },
      });
    }

    for (const group of downloadOptions) {
      const qMatch = (group.quality || '').match(/(1080p|720p|480p|360p)/i);
      const q = qMatch ? qMatch[1].toLowerCase() : group.quality || 'HD';
      for (const m of group.mirrors || []) {
        if (/pixeldrain|pdrain/i.test(m.host) || /pixeldrain\.com/i.test(m.url)) {
          const directPd = this.resolvePixeldrainDirectUrl(m.url);
          if (directPd) {
            const label = `Pixeldrain (${q})`;
            if (seen.has(label)) continue;
            seen.add(label);
            servers.push({
              id: `pixeldrain-${q}`,
              name: label,
              host: 'Pixeldrain',
              quality: q,
              label: `Pixeldrain • ${q}`,
              streamUrl: directPd,
              streamType: 'direct',
              isDefault: false,
              source: 'otakudesu',
            });
          }
        }
      }
    }

    return servers;
  }

  public async resolveServerChoice(server: any, pageUrl = ''): Promise<{ streamUrl: string; streamType: 'direct' | 'hls' | 'iframe' }> {
    if (!server) throw new Error('Server tidak valid');
    if (server.streamUrl) {
      return {
        streamUrl: server.streamUrl,
        streamType: server.streamType || (server.streamUrl.includes('.m3u8') ? 'hls' : 'direct'),
      };
    }

    // Otakudesu mirror AJAX payload
    if (server.mirrorPayload) {
      const mp = server.mirrorPayload;
      const ajaxEndpoint = `${this.animeBaseUrl}/wp-admin/admin-ajax.php`;
      const nonceRes = await httpClient.post<any>(ajaxEndpoint, `action=${encodeURIComponent(mp.nonceAction)}`, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          Referer: mp.pageUrl || pageUrl || this.animeBaseUrl,
        },
        useCookies: false,
        timeout: 6000,
      });
      const nonce = nonceRes?.data || nonceRes;
      if (nonce && typeof nonce === 'string') {
        const body = new URLSearchParams({
          action: mp.streamAction,
          id: String(mp.id),
          i: String(mp.i),
          q: String(mp.q),
          nonce,
        }).toString();
        const streamRes = await httpClient.post<any>(ajaxEndpoint, body, {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
            'X-Requested-With': 'XMLHttpRequest',
            Referer: mp.pageUrl || pageUrl || this.animeBaseUrl,
          },
          useCookies: false,
          timeout: 6000,
        });
        const rawEncoded = streamRes?.data;
        if (rawEncoded) {
          const decodedHtml = atob(rawEncoded);
          const iframeMatch = decodedHtml.match(/src=['"]([^'"]+)['"]/i);
          if (iframeMatch) {
            const direct = await this.resolveDesuStream(iframeMatch[1]);
            if (direct) {
              return {
                streamUrl: direct,
                streamType: direct.includes('.m3u8') ? 'hls' : 'direct',
              };
            }
            return { streamUrl: iframeMatch[1], streamType: 'iframe' };
          }
        }
      }
    }

    // Anichin embedUrl or hash resolution
    let targetEmbed = server.embedUrl || server.url || '';
    if (!targetEmbed && server.hash) {
      const hashUrl = `${this.donghuaBaseUrl}/api/theme/episode/source?get=${encodeURIComponent(server.hash)}`;
      const srcRes = await httpClient.get<any>(hashUrl, {
        headers: { Referer: pageUrl || this.donghuaBaseUrl, 'X-Requested-With': 'XMLHttpRequest' },
        useCookies: false,
      });
      targetEmbed = srcRes?.url || '';
    }
    if (targetEmbed) {
      const extracted = await this.extractAnichinEmbed(targetEmbed, server.name || 'Server');
      return {
        streamUrl: extracted.streamUrl || targetEmbed,
        streamType: extracted.streamType || 'iframe',
      };
    }

    throw new Error('Gagal membuka server yang dipilih');
  }

  private async extractAnichinEmbed(embedUrl: string, serverName: string): Promise<{ streamUrl: string; streamType: 'direct' | 'hls' | 'iframe' }> {
    try {
      if (/ok\.ru\/videoembed/i.test(embedUrl)) {
        const okHtml = await httpClient.getText(embedUrl, { headers: { Referer: this.donghuaBaseUrl }, useCookies: false });
        const optMatch = okHtml.match(/data-options="([^"]+)"/);
        if (optMatch) {
          const raw = optMatch[1].replace(/&quot;/g, '"');
          const opt = JSON.parse(raw);
          const meta =
            typeof opt.flashvars?.metadata === 'string'
              ? JSON.parse(opt.flashvars.metadata)
              : opt.flashvars?.metadata;
          if (meta && meta.hlsManifestUrl) {
            return { streamUrl: meta.hlsManifestUrl, streamType: 'hls' };
          }
          if (meta && Array.isArray(meta.videos) && meta.videos.length > 0) {
            const best =
              meta.videos.find((v: any) => v.name === 'full' || v.name === 'hd') ||
              meta.videos[meta.videos.length - 1];
            if (best?.url) return { streamUrl: best.url, streamType: 'direct' };
          }
        }
      } else if (/(?:morencius|vidhide|vgembed|vidspeed|dhtpre|niikaptx|swdyu|strwish|hglink|smoothpre|earnvids|movearnpre|filemoon|lulu)/i.test(embedUrl)) {
        const vhHtml = await httpClient.getText(embedUrl, { headers: { Referer: this.donghuaBaseUrl }, useCookies: false });
        const packedMatch = vhHtml.match(new RegExp('(?:eval)' + '\\(function\\(p,a,c,k,e,d\\)[\\s\\S]*?\\.split\\(\\\'\\|\\\'\\)\\)'));
        if (packedMatch) {
          const unpacked = this.unpackJs(packedMatch[0]);
          if (unpacked) {
            const m3u8Match = unpacked.match(/https?:\/\/[^"']+\.(?:m3u8|mp4)[^"']*/i);
            if (m3u8Match) {
              const outUrl = m3u8Match[0].replace(/&amp;/g, '&');
              return { streamUrl: outUrl, streamType: outUrl.includes('.m3u8') ? 'hls' : 'direct' };
            }
          }
        }
      }
    } catch (_) {
      console.warn(`[Ani-Chin] Gagal ekstrak direct stream untuk ${serverName}`);
    }
    return { streamUrl: embedUrl, streamType: 'iframe' };
  }

  private async getAnimeEpisodeStream(urlOrSlug: string): Promise<StreamSource> {
    const url = urlOrSlug.startsWith('http') ? this.normalizeAnimeUrl(urlOrSlug) : `${this.animeBaseUrl}/episode/${urlOrSlug.replace(/^\/episode\//, '')}/`;
    const html = await this.fetchAnimeHtml(url);

    const titleMatch = html.match(/<h1 class=['"]posttl['"][^>]*>([^<]+)<\/h1>/i) ||
                       html.match(/<h1 class=['"]entry-title['"][^>]*>([^<]+)<\/h1>/i);
    const episodeTitle = titleMatch ? titleMatch[1].trim() : '';

    const iframeMatch = html.match(/<div class=['"]responsive-embed-stream['"][^>]*>[\s\S]*?<iframe[^>]+src=['"]([^'"]+)['"]/i) ||
                        html.match(/<iframe[^>]+src=['"](https?:\/\/desustream\.[^'"]+)['"]/i);
    const embedUrl = iframeMatch ? iframeMatch[1] : null;

    let streamUrl: string | null = null;
    let streamType: 'direct' | 'hls' | 'iframe' | null = null;
    let chosenServer = embedUrl ? 'Desustream (Default)' : '';

    if (embedUrl) {
      try {
        const resolved = await this.resolveDesuStream(embedUrl);
        if (resolved) {
          streamUrl = resolved;
          streamType = resolved.includes('.m3u8') ? 'hls' : 'direct';
        }
      } catch (_) {}
    }

    const isLowQualityGoogleVideo = Boolean(streamUrl && (streamUrl.includes('googlevideo.com') || streamUrl.includes('itag=18')));
    if (!streamUrl || isLowQualityGoogleVideo) {
      if (isLowQualityGoogleVideo) streamUrl = null;
      try {
        const mirrorStream = await this.resolveMirrorStreamUrl(html, url);
        if (mirrorStream) {
          streamUrl = mirrorStream;
          streamType = mirrorStream.includes('.m3u8') ? 'hls' : (mirrorStream.includes('<iframe') || !mirrorStream.match(/\.(mp4|m3u8)/i) ? 'iframe' : 'direct');
          chosenServer = 'Mirror HD';
        }
      } catch (_) {}
    }

    // Mirror downloads extraction
    const downloadOptions: DownloadOption[] = [];
    const dlSection = html.match(/<div class=['"]download['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i);
    if (dlSection) {
      const liRegex = /<li[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>([\s\S]*?)<\/li>/gi;
      let liMatch;
      while ((liMatch = liRegex.exec(dlSection[1])) !== null) {
        const formatQuality = liMatch[1].trim();
        const linksBlock = liMatch[2];
        const sizeMatch = linksBlock.match(/<i>([^<]+)<\/i>/i) || linksBlock.match(/([\d.]+\s*(?:MB|GB))/i);
        const size = sizeMatch ? sizeMatch[1].trim() : '';

        const mirrors: Array<{ host: string; url: string }> = [];
        const aRegex = /<a href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi;
        let aMatch;
        while ((aMatch = aRegex.exec(linksBlock)) !== null) {
          mirrors.push({
            host: aMatch[2].trim(),
            url: aMatch[1]
          });
        }

        if (mirrors.length > 0) {
          downloadOptions.push({ quality: formatQuality, size, mirrors });
        }
      }
    }

    // Fallback direct Pixeldrain stream check
    if (!streamUrl && downloadOptions.length > 0) {
      for (const opt of downloadOptions) {
        const pdMirror = opt.mirrors.find(m => /pixeldrain|pdrain/i.test(m.host));
        if (pdMirror) {
          const directPd = this.resolvePixeldrainDirectUrl(pdMirror.url);
          if (directPd) {
            streamUrl = directPd;
            streamType = 'direct';
            chosenServer = 'Pixeldrain (Direct)';
            break;
          }
        }
      }
    }

    if (!streamUrl && embedUrl) {
      streamUrl = embedUrl;
      streamType = 'iframe';
      chosenServer = 'Desustream (Embed)';
    }

    const availableQualities: QualityOption[] = [];
    if (streamUrl) {
      availableQualities.push({
        quality: '720p',
        label: '720p HD (Server Cepat & Stabil)',
        streamUrl,
        isDefault: true,
        streamType: streamType || 'direct'
      });
    }

    const availableServers = this.extractAnimeAvailableServers(
      html,
      url,
      embedUrl,
      streamUrl,
      streamType,
      chosenServer,
      downloadOptions,
    );

    // Navigation
    const prevMatch = html.match(/<div class=['"]flir['"][^>]*>[\s\S]*?<a href=['"]([^'"]+)['"][^>]*>Previous Eps\.<\/a>/i);
    const nextMatch = html.match(/<div class=['"]flir['"][^>]*>[\s\S]*?<a href=['"]([^'"]+)['"][^>]*>Next Eps\.<\/a>/i);
    const allEpsMatch = html.match(/<div class=['"]flir['"][^>]*>[\s\S]*?<a href=['"]([^'"]+)['"][^>]*>See All Episodes<\/a>/i);

    return {
      title: episodeTitle,
      url,
      streamUrl,
      embedUrl,
      streamType,
      chosenServer,
      availableServers,
      availableQualities,
      currentQuality: availableQualities[0]?.quality || '720p',
      downloadOptions,
      navigation: {
        prev: prevMatch ? prevMatch[1] : null,
        next: nextMatch ? nextMatch[1] : null,
        allEpisodes: allEpsMatch ? allEpsMatch[1] : null
      },
      source: 'anime'
    };
  }

  private async getDonghuaEpisodeStream(urlOrSlug: string): Promise<StreamSource> {
    let url = this.normalizeDonghuaUrl(urlOrSlug);
    if (!url.startsWith('http')) {
      url = `${this.donghuaBaseUrl}/${urlOrSlug}`;
    }
    const html = await httpClient.getText(url, { headers: { 'Referer': this.donghuaBaseUrl }, useCookies: false });

    const ssrServersBlock =
      html.match(/id=['"]as-servers['"][^>]*>([\s\S]*?)<section/i)?.[1] ||
      html.match(/id=['"]as-servers['"][^>]*>([\s\S]{0,6000})/i)?.[1] ||
      '';
    const ssrDownloadsBlock =
      html.match(/id=['"]as-downloads['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/i)?.[1] ||
      html.match(/id=['"]as-downloads['"][^>]*>([\s\S]{0,6000})/i)?.[1] ||
      '';

    const serverRegex = /<div class=['"]server-item['"]>\s*<a[^>]+data-hash=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
    let sm;
    const serverHashes: Array<{ hash: string; name: string }> = [];
    while ((sm = serverRegex.exec(ssrServersBlock)) !== null) {
      serverHashes.push({
        hash: sm[1],
        name: this.cleanText(sm[2]),
      });
    }

    let downloadHtml = ssrDownloadsBlock;
    if (serverHashes.length === 0) {
      const epIdMatch =
        html.match(/id=['"]as-servers['"][^>]+data-episode=['"]([^'"]+)['"]/i) ||
        html.match(/data-episode=['"]([^'"]+)['"]/i);
      const episodeId = epIdMatch ? epIdMatch[1] : null;
      if (episodeId) {
        try {
          const apiUrl = `${this.donghuaBaseUrl}/api/theme/episode/servers?episodeId=${encodeURIComponent(episodeId)}`;
          const serverData = await httpClient.get<any>(apiUrl, {
            headers: { Referer: url, 'X-Requested-With': 'XMLHttpRequest' },
            useCookies: false,
          });
          const serverHtml = (serverData && serverData.html) || '';
          if (serverData?.downloads) downloadHtml = serverData.downloads;
          while ((sm = serverRegex.exec(serverHtml)) !== null) {
            serverHashes.push({
              hash: sm[1],
              name: this.cleanText(sm[2]),
            });
          }
        } catch (_) {}
      }
    }

    const scoreServerName = (name: string): number => {
      const low = (name || '').trim().toLowerCase();
      if (low === 'ok.ru') return 1050;
      if (low.includes('ok.ru')) return 1000;
      if (low.includes('vidhide')) return 900;
      if (low.includes('rumble')) return 800;
      if (low.includes('odysee')) return 750;
      if (low.includes('dailymotion')) return 700;
      if (low.includes('streamruby') || low.includes('ruby')) return 650;
      if (low.includes('dood')) return 600;
      if (low.includes('abyss')) return 500;
      return 400;
    };
    serverHashes.sort((a, b) => scoreServerName(b.name) - scoreServerName(a.name));

    let streamUrl: string | null = null;
    let streamType: 'direct' | 'hls' | 'iframe' = 'hls';
    let chosenServer = 'Server Utama';
    const availableServers: any[] = [];
    const downloadOptions: DownloadOption[] = [];

    // Register all servers lazily; eagerly resolve only top 2 candidates for fast startup
    const eagerTargets = serverHashes.slice(0, 2);
    const eagerResults = await Promise.all(
      eagerTargets.map(async (s) => {
        try {
          const hashUrl = `${this.donghuaBaseUrl}/api/theme/episode/source?get=${encodeURIComponent(s.hash)}`;
          const srcRes = await httpClient.get<any>(hashUrl, {
            headers: { Referer: url, 'X-Requested-With': 'XMLHttpRequest' },
            useCookies: false,
          });
          if (srcRes && srcRes.url) {
            const extracted = await this.extractAnichinEmbed(srcRes.url, s.name);
            return { s, embedUrl: srcRes.url, type: srcRes.type || 'iframe', extracted };
          }
        } catch (_) {}
        return { s, embedUrl: '', type: 'iframe', extracted: null };
      }),
    );

    const bestDirect =
      eagerResults.find((r) => r.extracted?.streamUrl && r.extracted.streamType !== 'iframe') ||
      eagerResults.find((r) => r.embedUrl);

    if (bestDirect) {
      streamUrl = bestDirect.extracted?.streamUrl || bestDirect.embedUrl;
      streamType = bestDirect.extracted?.streamType || 'iframe';
      chosenServer = bestDirect.s.name;
    }

    for (let idx = 0; idx < serverHashes.length; idx++) {
      const s = serverHashes[idx];
      const eager = eagerResults.find((r) => r.s.hash === s.hash);
      availableServers.push({
        id: `donghua-${idx}-${s.hash.slice(0, 8)}`,
        name: s.name,
        label: s.name,
        embedUrl: eager?.embedUrl || undefined,
        streamUrl: eager?.extracted?.streamUrl || undefined,
        streamType: eager?.extracted?.streamType || undefined,
        hash: s.hash,
        type: eager?.type || 'iframe',
        isDefault: Boolean(bestDirect && bestDirect.s.hash === s.hash),
        source: 'anichin',
      });
    }

    const soraRegex = /<div class=['"]soraurlx['"]>[\s\S]*?<strong>([^<]+)<\/strong>([\s\S]*?)<\/div>/gi;
    let dm;
    while ((dm = soraRegex.exec(downloadHtml)) !== null) {
      const quality = this.cleanText(dm[1]);
      const linkBlock = dm[2];
      const mirrors: Array<{ host: string; url: string }> = [];
      const linkRegex = /<a[^>]+href=['"]([^'"]+)['"][^>]*>([\s\S]*?)<\/a>/gi;
      let lm;
      while ((lm = linkRegex.exec(linkBlock)) !== null) {
        mirrors.push({
          host: this.cleanText(lm[2]),
          url: lm[1],
        });
      }
      if (mirrors.length > 0) {
        downloadOptions.push({ quality, mirrors });
      }
    }

    const availableQualities: QualityOption[] = [];
    if (streamUrl) {
      availableQualities.push({
        quality: '720p',
        label: `720p HD (${chosenServer})`,
        streamUrl,
        isDefault: true,
        streamType,
      });
    }

    return {
      url,
      streamUrl: streamUrl || availableServers[0]?.embedUrl || null,
      embedUrl: availableServers[0]?.embedUrl || null,
      streamType: streamUrl ? streamType : availableServers[0] ? 'iframe' : null,
      availableQualities,
      currentQuality: '720p',
      chosenServer,
      availableServers,
      downloadOptions,
      source: 'donghua',
    };
  }

  private async resolveMirrorStreamUrl(html: string, pageUrl: string): Promise<string | null> {
    const mirrorRegex = /<li[^>]*><a[^>]+data-content=['"]([^'"]+)['"][^>]*>([^<]+)<\/a><\/li>/gi;
    let m;
    const mirrors: Array<{ server: string; data: any; rawContent: string }> = [];
    while ((m = mirrorRegex.exec(html)) !== null) {
      try {
        const raw = atob(m[1]);
        const data = JSON.parse(raw);
        mirrors.push({
          server: m[2].trim(),
          data,
          rawContent: m[1]
        });
      } catch (_) {}
    }

    if (mirrors.length === 0) return null;

    let nonceAction = 'aa1208d27f29ca340c92c66d1926f13f';
    let streamAction = '2a3505c93b0035d3f455df82bf976b84';

    const nonceActionMatch = html.match(/data:\s*\{\s*action:\s*["']([a-f0-9]{32})["']\s*\}/i);
    if (nonceActionMatch) nonceAction = nonceActionMatch[1];
    const streamActionMatch = html.match(/nonce:[^,]+,\s*action:\s*["']([a-f0-9]{32})["']/i) ||
                              html.match(/action:\s*["']([a-f0-9]{32})["'],\s*nonce:/i);
    if (streamActionMatch) streamAction = streamActionMatch[1];

    const ajaxEndpoint = `${this.animeBaseUrl}/wp-admin/admin-ajax.php`;
    try {
      const nonceRes = await httpClient.post<any>(ajaxEndpoint, `action=${encodeURIComponent(nonceAction)}`, {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          'X-Requested-With': 'XMLHttpRequest',
          'Referer': pageUrl
        },
        timeout: 4000
      });

      const nonce = nonceRes && nonceRes.data ? nonceRes.data : null;
      if (!nonce) return null;

      const qualityPriority: Record<string, number> = { '720p': 3, '480p': 2, '360p': 1 };
      const preferredServers = ['yourupload', 'yuplod', 'vidhide', 'odvidhide', 'odstream', 'arcg', 'ondesuvip', 'desu'];

      const sortedMirrors = [...mirrors].sort((a, b) => {
        const qA = qualityPriority[a.data?.q] || 0;
        const qB = qualityPriority[b.data?.q] || 0;
        if (qB !== qA) return qB - qA;
        const sA = preferredServers.findIndex(s => a.server.toLowerCase().includes(s));
        const sB = preferredServers.findIndex(s => b.server.toLowerCase().includes(s));
        return (sA === -1 ? 99 : sA) - (sB === -1 ? 99 : sB);
      });

      for (const mirror of sortedMirrors.slice(0, 5)) {
        try {
          const body = new URLSearchParams({
            action: streamAction,
            id: String(mirror.data?.id),
            i: String(mirror.data?.i),
            q: mirror.data?.q,
            nonce: nonce
          }).toString();

          const streamRes = await httpClient.post<any>(ajaxEndpoint, body, {
            headers: {
              'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
              'X-Requested-With': 'XMLHttpRequest',
              'Referer': pageUrl
            },
            timeout: 4000
          });

          if (!streamRes || !streamRes.data) continue;
          const decodedHtml = atob(streamRes.data);
          const iframeMatch = decodedHtml.match(/src=['"]([^'"]+)['"]/i);
          if (iframeMatch) {
            const direct = await this.resolveDesuStream(iframeMatch[1]);
            if (direct) return direct;
            if (iframeMatch[1].startsWith('http')) return iframeMatch[1];
          }
        } catch (_) {}
      }
    } catch (_) {}

    return null;
  }

  public async resolveDesuStream(embedUrl: string): Promise<string | null> {
    if (!embedUrl) return null;

    if (embedUrl.includes('vidhide') || embedUrl.includes('odvidhide')) {
      try {
        const vhHtml = await httpClient.getText(embedUrl, { headers: { 'Referer': this.animeBaseUrl } });
        const packedMatch = vhHtml.match(new RegExp('(?:eval)' + '\\(function\\(p,a,c,k,e,d\\)[\\s\\S]*?\\.split\\(\\\'\\|\\\'\\)\\)'));
        if (packedMatch) {
          const unpacked = this.unpackJs(packedMatch[0]);
          if (unpacked) {
            const m3u8Match = unpacked.match(/https?:\/\/[^"']+\.m3u8[^"']*/i);
            if (m3u8Match) return m3u8Match[0].replace(/&amp;/g, '&');
          }
        }
      } catch (_) {}
    }

    if (embedUrl.includes('desudrive.com') || embedUrl.includes('yourupload.com')) {
      try {
        let yuUrl = embedUrl;
        if (embedUrl.includes('desudrive.com')) {
          const yuHtml = await httpClient.getText(embedUrl, { headers: { 'Referer': this.animeBaseUrl } });
          const ifm = yuHtml.match(/src=['"]([^'"]*yourupload\.com\/embed\/[^'"]+)['"]/i);
          if (ifm) yuUrl = ifm[1];
        }
        if (yuUrl.includes('yourupload.com')) {
          const actualHtml = await httpClient.getText(yuUrl, { headers: { 'Referer': 'https://desudrive.com/' } });
          const vidMatch = actualHtml.match(/file\s*:\s*['"]([^'"]+\.mp4[^'"]*)['"]/i) ||
                           actualHtml.match(/<video[^>]+src=['"]([^'"]+)['"]/i) ||
                           actualHtml.match(/<source[^>]+src=['"]([^'"]+)['"]/i);
          if (vidMatch) {
            return vidMatch[1].replace(/&amp;/g, '&');
          }
        }
      } catch (_) {}
    }

    try {
      const html = await httpClient.getText(embedUrl, { headers: { 'Referer': this.animeBaseUrl } });
      const videoUrlMatch = html.match(/const\s+videoURL\s*=\s*["']([^"']+)["']/i);
      if (videoUrlMatch) return videoUrlMatch[1].replace(/&amp;/g, '&');

      const sourceMatch = html.match(/<source[^>]+src=['"]([^'"]+)['"]/i);
      if (sourceMatch) return sourceMatch[1].replace(/&amp;/g, '&');

      const fileMatch = html.match(/file\s*:\s*["']([^"']+\.(?:mp4|m3u8)[^"']*)["']/i);
      if (fileMatch) return fileMatch[1].replace(/&amp;/g, '&');

      const videoTagMatch = html.match(/<video[^>]+src=['"]([^'"]+)['"]/i);
      if (videoTagMatch) return videoTagMatch[1].replace(/&amp;/g, '&');
    } catch (_) {}

    return null;
  }

  private resolvePixeldrainDirectUrl(url: string): string | null {
    if (!url) return null;
    const match = url.match(/pixeldrain\.com\/(?:u|api\/file)\/([a-zA-Z0-9]+)/i);
    return match ? `https://pixeldrain.com/api/file/${match[1]}` : null;
  }

  // -------------------------------------------------------------
  // 8. Batch Downloads
  // -------------------------------------------------------------

  public async getBatchDetails(urlOrSlug: string): Promise<{ title: string; url: string; batchOptions: DownloadOption[] }> {
    const url = urlOrSlug.startsWith('http') ? this.normalizeAnimeUrl(urlOrSlug) : `${this.animeBaseUrl}/batch/${urlOrSlug.replace(/^\/batch\//, '')}/`;
    const html = await this.fetchAnimeHtml(url);

    const titleMatch = html.match(/<h1 class=['"]posttl['"][^>]*>([^<]+)<\/h1>/i) ||
                       html.match(/<h1 class=['"]entry-title['"][^>]*>([^<]+)<\/h1>/i);

    const batchOptions: DownloadOption[] = [];
    const dlSection = html.match(/<div class=['"]download['"][^>]*>([\s\S]*?)<\/div>\s*<\/div>/i) ||
                      html.match(/<div class=['"]batchlink['"][^>]*>([\s\S]*?)<\/div>/i);

    if (dlSection) {
      const liRegex = /<li[^>]*>[\s\S]*?<strong>([^<]+)<\/strong>([\s\S]*?)<\/li>/gi;
      let liMatch;

      while ((liMatch = liRegex.exec(dlSection[1])) !== null) {
        const quality = liMatch[1].trim();
        const linksBlock = liMatch[2];
        const sizeMatch = linksBlock.match(/<i>([^<]+)<\/i>/i) || linksBlock.match(/([\d.]+\s*(?:MB|GB))/i);
        const size = sizeMatch ? sizeMatch[1].trim() : '';

        const mirrors: Array<{ host: string; url: string }> = [];
        const aRegex = /<a href=['"]([^'"]+)['"][^>]*>([^<]+)<\/a>/gi;
        let aMatch;

        while ((aMatch = aRegex.exec(linksBlock)) !== null) {
          mirrors.push({
            host: aMatch[2].trim(),
            url: aMatch[1]
          });
        }

        if (mirrors.length > 0) {
          batchOptions.push({ quality, size, mirrors });
        }
      }
    }

    return {
      title: titleMatch ? titleMatch[1].trim() : '',
      url,
      batchOptions
    };
  }
}

export const animeDonghuaService = new AnimeDonghuaService();
export default animeDonghuaService;
