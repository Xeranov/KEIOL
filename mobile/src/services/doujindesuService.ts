/**
 * Doujindesu 18+ Comic Scraper & Bridge Service
 * Ported from PC v2.3.0 with XOR/LCG _enc_resp_ decryption and Android WebView bridge.
 */

import { keiolBridge } from './keiolBridge';
import httpClient from './httpClient';
import { ComicItem, ComicChapter, ComicPageData } from '../types';

const BASE_URL = 'https://doujin.desu.xxx';
const MIRROR_HOSTS = ['doujin.desu.xxx', 'doujindesu.tv', 'doujindesu.xxx'];
const APP_SECRET = 'dfdf72051dbfdc7d76889ebd31324e74';
const ENC_SALT = 'doujindesu-scrapers-cannot-read-this-super-secret-salt-2026-v2';
const ENC_EPOCH_MS = 3600000;

class DoujindesuService {
  private baseUrl = BASE_URL;
  private activeOrigin = BASE_URL;
  private homeCache: { popular: ComicItem[]; latest: ComicItem[]; hasNext: boolean; source: string } | null = null;
  private homeCacheAt = 0;
  private detailCache = new Map<string, { ts: number; data: ComicItem }>();
  private chapterCache = new Map<string, { ts: number; data: ComicPageData }>();

  public clearCache(): void {
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache.clear();
    this.chapterCache.clear();
  }

  private deriveHourKey(bucket: number): string {
    const s = `${ENC_SALT}_${bucket}`;
    let r = 0;
    for (let i = 0; i < s.length; i++) {
      r = (r << 5) - r + s.charCodeAt(i);
      r |= 0;
    }
    let out = '';
    let o = Math.abs(r) || 123456789;
    for (let i = 0; i < 32; i++) {
      o = (o * 1664525 + 1013904223) % 4294967296;
      out += String.fromCharCode(33 + (o % 93));
    }
    return out;
  }

  public decryptPayload(encHex: string): any | null {
    if (!encHex || typeof encHex !== 'string') return null;
    const bucket = Math.floor(Date.now() / ENC_EPOCH_MS);
    const keys = [
      this.deriveHourKey(bucket),
      this.deriveHourKey(bucket - 1),
      this.deriveHourKey(bucket + 1),
    ];

    const bytes: number[] = [];
    for (let x = 0; x < encHex.length; x += 2) {
      const pair = encHex.substring(x, x + 2);
      if (!pair) break;
      bytes.push(parseInt(pair, 16));
    }

    for (const key of keys) {
      try {
        const chars: string[] = [];
        let state = 42;
        for (let x = 0; x < bytes.length; x++) {
          const g = bytes[x];
          const k = key.charCodeAt(x % key.length);
          const n = g ^ k ^ (x * 13) ^ state;
          chars.push(String.fromCharCode(n & 255));
          state = (state + g) % 256;
        }
        return JSON.parse(decodeURIComponent(chars.join('')));
      } catch (_) {}
    }
    return null;
  }

  private isKnownOrigin(urlStr: string): boolean {
    if (!urlStr) return false;
    try {
      const host = new URL(urlStr).hostname.toLowerCase();
      return MIRROR_HOSTS.some((h) => host === h || host.endsWith('.' + h));
    } catch (_) {
      return false;
    }
  }

  public resolveUrl(urlOrPath: string): string {
    if (!urlOrPath) return '';
    const str = String(urlOrPath).trim();
    const targetOrigin = this.activeOrigin || this.baseUrl;
    if (/^https?:\/\//i.test(str)) {
      try {
        const u = new URL(str);
        if (this.isKnownOrigin(str)) {
          return `${targetOrigin}${u.pathname}${u.search}`;
        }
        return u.href;
      } catch (_) {
        return str;
      }
    }
    return `${targetOrigin}${str.startsWith('/') ? '' : '/'}${str}`;
  }

  public extractSlug(slugOrUrl: string): string {
    if (!slugOrUrl) return '';
    const clean = String(slugOrUrl).trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
    const m = clean.match(/\/manga\/([^/]+)/i);
    if (m) return m[1];
    const parts = clean.split('/').filter(Boolean);
    return parts.pop() || clean;
  }

  public extractChapterId(chapterUrlOrId: string): string {
    if (!chapterUrlOrId) return '';
    const str = String(chapterUrlOrId).trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
    const m = str.match(/\/(?:chapters?|read)\/([^/]+)/i);
    if (m) return m[1];
    const parts = str.split('/').filter(Boolean);
    return parts.pop() || str;
  }

  private mapListItem(item: any): ComicItem | null {
    if (!item) return null;
    const slug = item.slug || String(item.id || '');
    const typeRaw = String(item.type || 'Doujinshi').trim();
    const type = typeRaw
      ? typeRaw.charAt(0).toUpperCase() + typeRaw.slice(1).toLowerCase()
      : 'Doujinshi';
    let latestEp = '';
    if (Array.isArray(item.chapters) && item.chapters.length > 0) {
      const valid = item.chapters.filter((c: any) => c && c.is_honeypot !== true);
      if (valid.length > 0) {
        const maxNum = Math.max(...valid.map((c: any) => Number(c.chapter_number) || 0));
        if (maxNum > 0) latestEp = `Ch. ${maxNum}`;
      }
    } else if (item.chapter_count || item._count?.chapters) {
      latestEp = `${item.chapter_count || item._count.chapters} Ch`;
    } else if (item.latest_chapter || item.last_chapter) {
      latestEp = `Ch. ${item.latest_chapter || item.last_chapter}`;
    }

    const origin = this.activeOrigin || this.baseUrl;
    const rawCover = String(item.cover_url || item.cover || item.thumbnail || '').trim();
    const poster = rawCover
      ? /^https?:\/\//i.test(rawCover)
        ? rawCover
        : `${origin}${rawCover.startsWith('/') ? '' : '/'}${rawCover}`
      : '';
    return {
      title: item.title || slug,
      slug,
      url: `${origin}/manga/${slug}`,
      poster,
      latestChapter: latestEp || type,
      type,
      rating: item.rating ? `★ ${item.rating}` : '18+',
      is18Plus: true,
      source: 'doujindesu',
    };
  }

  private decryptPayloadIfNeeded(payload: any): any {
    if (payload && typeof payload === 'object' && typeof payload._enc_resp_ === 'string') {
      const decrypted = this.decryptPayload(payload._enc_resp_);
      if (!decrypted) {
        throw new Error('Gagal mendekripsi payload API Doujindesu');
      }
      return decrypted;
    }
    return payload;
  }

  private async bridgeFetchJson(apiPath: string): Promise<any> {
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    const candidateOrigins = [
      this.activeOrigin,
      ...MIRROR_HOSTS.map((h) => `https://${h}`),
    ].filter((v, idx, arr) => v && arr.indexOf(v) === idx);

    let lastErr: any = null;

    // 1. Direct built-in DoH (1.1.1.1) + TLS SNI request across healthy mirrors first
    for (const candidate of candidateOrigins) {
      try {
        const res = await httpClient.getText(`${candidate}${cleanPath}`, {
          headers: {
            Accept: 'application/json, text/plain, */*',
            'X-App-Secret': APP_SECRET,
            'x-app-secret': APP_SECRET,
            Referer: `${candidate}/`,
            Origin: candidate,
          },
          timeout: 12000,
        });
        const trimmed = (res || '').trim();
        if (trimmed && !trimmed.startsWith('<') && !/Just a moment|Attention Required|cf-turnstile/i.test(trimmed)) {
          const parsed = JSON.parse(trimmed);
          this.activeOrigin = candidate;
          return this.decryptPayloadIfNeeded(parsed);
        }
      } catch (err: any) {
        lastErr = err;
      }
    }

    // 2. Fallback to Android WebView bridge if Cloudflare Turnstile is active
    try {
      const payload = await keiolBridge.doujindesuFetch(
        cleanPath,
        this.activeOrigin || this.baseUrl,
        APP_SECRET,
      );
      return this.decryptPayloadIfNeeded(payload);
    } catch (err: any) {
      if (String(err?.message || '').includes('DOUJINDESU_CAPTCHA_REQUIRED')) {
        const wrapped: any = new Error('DOUJINDESU_CAPTCHA_REQUIRED');
        wrapped.captchaRequired = true;
        wrapped.challengeUrl = this.activeOrigin || this.baseUrl;
        throw wrapped;
      }
      throw err || lastErr || new Error('Doujindesu gagal dimuat melalui DoH');
    }
  }

  public async openVerificationWindow(targetUrl = BASE_URL) {
    return await keiolBridge.openVerificationDialog({
      url: this.resolveUrl(targetUrl || this.activeOrigin || BASE_URL),
      title: 'Verifikasi Doujindesu - Selesaikan Cloudflare lalu tunggu',
      mode: 'cloudflare',
    });
  }

  public async getHome(page = 1): Promise<{
    popular: ComicItem[];
    latest: ComicItem[];
    hasNext: boolean;
    captchaRequired?: boolean;
    challengeUrl?: string;
    source: string;
  }> {
    if (page === 1 && this.homeCache && Date.now() - this.homeCacheAt < 3 * 60 * 1000) {
      return this.homeCache;
    }

    const offset = (Math.max(1, Number(page) || 1) - 1) * 24;
    try {
      const [popData, latestData] = await Promise.all([
        page === 1
          ? this.bridgeFetchJson('/api/manga?limit=12&orderBy=m.rating%20DESC').catch((e: any) => {
              if (e?.captchaRequired) throw e;
              return [];
            })
          : Promise.resolve([]),
        this.bridgeFetchJson(`/api/manga?limit=24&sort=latest_chapter&offset=${offset}`),
      ]);

      const popArr = Array.isArray(popData) ? popData : popData?.data || [];
      const latestArr = Array.isArray(latestData) ? latestData : latestData?.data || [];

      const payload = {
        popular: popArr.map((i: any) => this.mapListItem(i)).filter(Boolean) as ComicItem[],
        latest: latestArr.map((i: any) => this.mapListItem(i)).filter(Boolean) as ComicItem[],
        hasNext: latestArr.length >= 24,
        source: 'doujindesu',
      };

      if (page === 1 && (payload.popular.length > 0 || payload.latest.length > 0)) {
        this.homeCache = payload;
        this.homeCacheAt = Date.now();
      }
      return payload;
    } catch (err: any) {
      if (err?.captchaRequired) {
        return {
          popular: [],
          latest: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: this.activeOrigin || this.baseUrl,
          source: 'doujindesu',
        };
      }
      throw err;
    }
  }

  public async search(query: string, page = 1): Promise<{
    items: ComicItem[];
    hasNext: boolean;
    captchaRequired?: boolean;
    challengeUrl?: string;
    source: string;
  }> {
    const clean = String(query || '').trim();
    if (!clean) return { items: [], hasNext: false, source: 'doujindesu' };
    const offset = (Math.max(1, Number(page) || 1) - 1) * 24;

    try {
      const list = await this.bridgeFetchJson(
        `/api/manga?search=${encodeURIComponent(clean)}&limit=24&offset=${offset}`,
      );
      const arr = Array.isArray(list) ? list : list?.data || [];
      return {
        items: arr.map((i: any) => this.mapListItem(i)).filter(Boolean) as ComicItem[],
        hasNext: arr.length >= 24,
        source: 'doujindesu',
      };
    } catch (err: any) {
      if (err?.captchaRequired) {
        return {
          items: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: this.activeOrigin || this.baseUrl,
          source: 'doujindesu',
        };
      }
      throw err;
    }
  }

  public async getDetail(slugOrUrl: string): Promise<ComicItem> {
    const slug = this.extractSlug(slugOrUrl);
    if (!slug) throw new Error('Slug komik Doujindesu tidak valid');

    const cached = this.detailCache.get(slug);
    if (cached && Date.now() - cached.ts < 8 * 60 * 1000) {
      return cached.data;
    }

    const origin = this.activeOrigin || this.baseUrl;
    let raw: any;
    try {
      raw = await this.bridgeFetchJson(`/api/manga/${encodeURIComponent(slug)}`);
    } catch (err: any) {
      if (err?.captchaRequired) {
        return {
          title: slug,
          slug,
          url: `${origin}/manga/${slug}`,
          poster: '',
          synopsis: 'Verifikasi Cloudflare diperlukan untuk memuat detail & chapter Doujindesu.',
          type: 'Doujinshi',
          status: 'Unknown',
          rating: '18+',
          author: '-',
          genres: [],
          chaptersCount: 0,
          chapters: [],
          is18Plus: true,
          captchaRequired: true,
          challengeUrl: `${origin}/manga/${slug}`,
          source: 'doujindesu',
        };
      }
      throw err;
    }

    const chaptersRaw = Array.isArray(raw?.chapters)
      ? raw.chapters.filter((c: any) => c && c.is_honeypot !== true)
      : [];
    const sortedChapters = [...chaptersRaw].sort(
      (a, b) => (Number(b.chapter_number) || 0) - (Number(a.chapter_number) || 0),
    );

    const genres: string[] = [];
    if (typeof raw?.terms === 'string' && raw.terms) {
      raw.terms.split(',').forEach((part: string) => {
        const name = part.split(':')[0]?.trim();
        if (name && !genres.includes(name)) genres.push(name);
      });
    } else if (typeof raw?.term_list === 'string' && raw.term_list) {
      raw.term_list.split('|').forEach((part: string) => {
        const name = part.split(':')[0]?.trim();
        if (name && !genres.includes(name)) genres.push(name);
      });
    } else if (Array.isArray(raw?.genres)) {
      raw.genres.forEach((g: any) => {
        const name = typeof g === 'string' ? g : g?.name || '';
        if (name) genres.push(name);
      });
    }

    const detail: ComicItem = {
      title: raw?.title || slug,
      slug: raw?.slug || slug,
      url: `${origin}/manga/${raw?.slug || slug}`,
      poster: raw?.cover_url || raw?.cover || '',
      synopsis: raw?.description || raw?.synopsis || 'Tidak ada sinopsis tersedia.',
      type: raw?.type || 'Doujinshi',
      status: raw?.status || 'Ongoing',
      rating: raw?.rating ? String(raw.rating) : '18+',
      author: raw?.author || '-',
      genres: genres.slice(0, 8),
      chaptersCount: sortedChapters.length,
      chapters: sortedChapters.map((c: any) => {
        const chNum =
          c.chapter_number !== undefined && c.chapter_number !== null ? String(c.chapter_number) : '';
        return {
          title: c.title || (chNum ? `Chapter ${chNum}` : `Chapter ${c.id}`),
          number: chNum || String(c.id),
          slug: String(c.id),
          url: `${origin}/chapters/${c.id}`,
          releaseDate: c.created_at ? String(c.created_at).slice(0, 10) : '',
        };
      }),
      is18Plus: true,
      source: 'doujindesu',
    };

    this.detailCache.set(slug, { ts: Date.now(), data: detail });
    return detail;
  }

  public async getChapter(chapterUrlOrId: string): Promise<ComicPageData> {
    const chId = this.extractChapterId(chapterUrlOrId);
    if (!chId) throw new Error('ID Chapter Doujindesu tidak ditemukan');

    const cached = this.chapterCache.get(chId);
    if (cached && Date.now() - cached.ts < 8 * 60 * 1000) {
      return cached.data;
    }

    const data = await this.bridgeFetchJson(`/api/chapters/${encodeURIComponent(chId)}`);
    const rawList = Array.isArray(data?.content_urls)
      ? data.content_urls
      : Array.isArray(data?.images)
        ? data.images
        : [];
    const images = rawList.map((u: any) => String(u || '').trim()).filter((u: string) => /^https?:\/\//i.test(u));

    let nextChapterUrl = '';
    let prevChapterUrl = '';
    let comicTitle = data?.manga_title || '';
    let chapterList: Array<{ url: string; title: string }> = [];
    const mangaSlug = data?.manga_slug || '';
    const origin = this.activeOrigin || this.baseUrl;

    if (mangaSlug) {
      try {
        const detail = await this.getDetail(mangaSlug);
        comicTitle = detail.title || comicTitle;
        chapterList = (detail.chapters || []).map((c) => ({ url: c.url, title: c.title }));
        const idx = chapterList.findIndex((c) => String(c.url).endsWith(`/${chId}`));
        if (idx !== -1) {
          if (idx > 0) nextChapterUrl = chapterList[idx - 1].url;
          if (idx < chapterList.length - 1) prevChapterUrl = chapterList[idx + 1].url;
        }
      } catch (_) {}
    }

    const result: ComicPageData = {
      title: data?.title || (data?.chapter_number ? `Chapter ${data.chapter_number}` : `Chapter ${chId}`),
      number: String(data?.chapter_number || chId),
      comicTitle: comicTitle || 'Doujindesu',
      comicSlug: mangaSlug,
      comicUrl: mangaSlug ? `${origin}/manga/${mangaSlug}` : '',
      url: `${origin}/chapters/${chId}`,
      slug: chId,
      imagesCount: images.length,
      images,
      nextChapterUrl,
      prevChapterUrl,
      chapterList,
      is18Plus: true,
      source: 'doujindesu',
    };

    this.chapterCache.set(chId, { ts: Date.now(), data: result });
    return result;
  }
}

export const doujindesuService = new DoujindesuService();
export default doujindesuService;
