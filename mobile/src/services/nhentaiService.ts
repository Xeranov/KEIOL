/**
 * NHentai 18+ Comic Scraper Service
 * Ported from PC v2.3.0 (v2 JSON API + DoH + numeric code lookup + Cloudflare verification dialog).
 */

import httpClient from './httpClient';
import { keiolBridge } from './keiolBridge';
import { ComicItem, ComicChapter, ComicPageData } from '../types';

const BASE_URL = 'https://nhentai.net';

class NhentaiService {
  private baseUrl = BASE_URL;
  private imageServers = [
    'https://i1.nhentai.net',
    'https://i2.nhentai.net',
    'https://i3.nhentai.net',
    'https://i4.nhentai.net',
  ];
  private thumbServers = [
    'https://t1.nhentai.net',
    'https://t2.nhentai.net',
    'https://t3.nhentai.net',
    'https://t4.nhentai.net',
  ];
  private cdnLoaded = false;
  private homeCache: any = null;
  private homeCacheAt = 0;
  private detailCache = new Map<string, { ts: number; data: any }>();

  public clearCache(): void {
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache.clear();
  }

  private async fetchJson(endpoint: string): Promise<any> {
    const url = endpoint.startsWith('http')
      ? endpoint
      : `${this.baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
    const res = await httpClient.request<any>(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json, text/plain, */*',
        Referer: `${this.baseUrl}/`,
      },
      useCookies: false,
      responseType: 'text',
      timeout: 14000,
    });

    const txt = typeof res.data === 'string' ? res.data : JSON.stringify(res.data ?? '');
    if (res.status === 403 && /Just a moment|cf-turnstile|Attention Required/i.test(txt)) {
      const err: any = new Error('NHENTAI_CAPTCHA_REQUIRED');
      err.captchaRequired = true;
      err.challengeUrl = url;
      throw err;
    }
    if (res.status >= 400) {
      throw new Error(`NHentai HTTP ${res.status}`);
    }
    return JSON.parse(txt);
  }

  private async ensureCdnHosts(): Promise<void> {
    if (this.cdnLoaded) return;
    try {
      const cdn = await this.fetchJson('/api/v2/cdn');
      if (Array.isArray(cdn?.image_servers) && cdn.image_servers.length > 0) {
        this.imageServers = cdn.image_servers;
      }
      if (Array.isArray(cdn?.thumb_servers) && cdn.thumb_servers.length > 0) {
        this.thumbServers = cdn.thumb_servers;
      }
      this.cdnLoaded = true;
    } catch (_) {}
  }

  private buildThumbUrl(relPath: string): string {
    if (!relPath) return '';
    if (/^https?:\/\//i.test(relPath)) return relPath;
    const base = this.thumbServers[0] || 'https://t1.nhentai.net';
    return `${base}/${String(relPath).replace(/^\/+/, '')}`;
  }

  private buildImageCandidates(relPath: string, preferredIdx = 0): string[] {
    if (!relPath) return [];
    if (/^https?:\/\//i.test(relPath)) return [relPath];
    const clean = String(relPath).replace(/^\/+/, '');
    const count = this.imageServers.length || 1;
    const rotated: string[] = [];
    for (let i = 0; i < count; i++) {
      rotated.push(`${this.imageServers[(preferredIdx + i) % count]}/${clean}`);
    }
    return rotated;
  }

  private extractSeriesBaseTitle(rawTitle: string): string {
    if (!rawTitle) return '';
    let clean = String(rawTitle)
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\|.*$/, ' ')
      .trim();
    clean = clean
      .replace(
        /(?:\s*[-–~:]\s*|\s+)(?:ch(?:apter)?\.?|eps?\.?|vol(?:ume)?\.?|part|bagian|season|s\d+)\s*\d+(?:\.\d+)?(?:\s*-\s*\d+)?\s*$/i,
        '',
      )
      .replace(/(?:\s*[-–~:]\s*|\s+)\d+-genme\s*$/i, '')
      .replace(/\s+#?\d+(?:\.\d+)?\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    return clean;
  }

  private extractPartNumber(rawTitle: string, fallbackId = '1'): string {
    const str = String(rawTitle || '');
    const m =
      str.match(/(?:ch(?:apter)?\.?|eps?\.?|vol(?:ume)?\.?|part)\s*(\d+(?:\.\d+)?)/i) ||
      str.match(/(\d+)-genme/i) ||
      str.match(/\s(\d{1,3})\s*(?:\[|\(|$)/);
    return m ? m[1] : String(fallbackId);
  }

  public extractGalleryId(slugOrUrl: string): string {
    if (!slugOrUrl) return '';
    const m = String(slugOrUrl).trim().match(/(\d+)/);
    return m ? m[1] : String(slugOrUrl).trim();
  }

  private mapListItem(item: any): ComicItem {
    const id = String(item.id || '');
    const title =
      item.english_title ||
      item.japanese_title ||
      (item.title && (item.title.pretty || item.title.english || item.title.japanese)) ||
      `Gallery #${id}`;
    const thumbRel =
      typeof item.thumbnail === 'string'
        ? item.thumbnail
        : item.thumbnail?.path || item.cover?.path || '';
    const numPages = item.num_pages || 0;
    return {
      title,
      slug: id,
      url: `${this.baseUrl}/g/${id}/`,
      poster: this.buildThumbUrl(thumbRel),
      latestChapter: numPages ? `${numPages} Hal` : 'Gallery',
      type: 'Doujinshi',
      rating: item.num_favorites ? `♥ ${item.num_favorites}` : '18+',
      is18Plus: true,
      source: 'nhentai',
    };
  }

  public async openVerificationWindow(targetUrl = BASE_URL) {
    return await keiolBridge.openVerificationDialog({
      url: targetUrl || BASE_URL,
      title: 'Verifikasi NHentai - Selesaikan Cloudflare lalu tunggu',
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
    await this.ensureCdnHosts();

    const [popRes, latestRes] = await Promise.allSettled([
      page === 1 ? this.fetchJson('/api/v2/galleries/popular') : Promise.resolve([]),
      this.fetchJson(`/api/v2/galleries?page=${Math.max(1, Number(page) || 1)}`),
    ]);

    const captchaErr = [popRes, latestRes].find(
      (r): r is PromiseRejectedResult => r.status === 'rejected' && Boolean(r.reason?.captchaRequired),
    )?.reason;
    if (captchaErr && popRes.status === 'rejected' && latestRes.status === 'rejected') {
      return {
        popular: [],
        latest: [],
        hasNext: false,
        captchaRequired: true,
        challengeUrl: this.baseUrl,
        source: 'nhentai',
      };
    }

    const popArr =
      popRes.status === 'fulfilled' && Array.isArray(popRes.value)
        ? popRes.value
        : popRes.status === 'fulfilled' && Array.isArray(popRes.value?.result)
          ? popRes.value.result
          : [];
    const latestArr =
      latestRes.status === 'fulfilled' && Array.isArray(latestRes.value?.result)
        ? latestRes.value.result
        : [];

    const payload = {
      popular: popArr.slice(0, 15).map((g: any) => this.mapListItem(g)),
      latest: latestArr.map((g: any) => this.mapListItem(g)),
      hasNext: latestArr.length >= 20,
      source: 'nhentai',
    };

    if (page === 1 && (payload.popular.length > 0 || payload.latest.length > 0)) {
      this.homeCache = payload;
      this.homeCacheAt = Date.now();
    }
    return payload;
  }

  public async search(query: string, page = 1): Promise<{
    items: ComicItem[];
    hasNext: boolean;
    captchaRequired?: boolean;
    challengeUrl?: string;
    source: string;
  }> {
    const clean = String(query || '').trim();
    if (!clean) return { items: [], hasNext: false, source: 'nhentai' };
    await this.ensureCdnHosts();

    // Direct 4-7 digit gallery ID ("kode nuklir") lookup
    if (/^\d{4,7}$/.test(clean) && Number(page) === 1) {
      try {
        const direct = await this.fetchJson(`/api/v2/galleries/${clean}`);
        if (direct && direct.id) {
          return {
            items: [this.mapListItem(direct)],
            hasNext: false,
            source: 'nhentai',
          };
        }
      } catch (_) {}
    }

    try {
      const data = await this.fetchJson(
        `/api/v2/search?query=${encodeURIComponent(clean)}&page=${Math.max(1, Number(page) || 1)}`,
      );
      const arr = Array.isArray(data?.result) ? data.result : [];
      return {
        items: arr.map((g: any) => this.mapListItem(g)),
        hasNext: Number(page) < Number(data?.num_pages || 1),
        source: 'nhentai',
      };
    } catch (err: any) {
      if (err?.captchaRequired) {
        return {
          items: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: `${this.baseUrl}/search/?q=${encodeURIComponent(clean)}`,
          source: 'nhentai',
        };
      }
      throw err;
    }
  }

  public async getDetail(slugOrUrl: string): Promise<ComicItem & { _rawPages?: any[] }> {
    const id = this.extractGalleryId(slugOrUrl);
    if (!id) throw new Error('ID Galeri NHentai tidak valid');

    const cached = this.detailCache.get(id);
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
      return cached.data;
    }

    await this.ensureCdnHosts();
    let g: any;
    try {
      g = await this.fetchJson(`/api/v2/galleries/${id}`);
    } catch (err: any) {
      if (err?.captchaRequired) {
        return {
          title: `Gallery #${id}`,
          slug: id,
          url: `${this.baseUrl}/g/${id}/`,
          poster: '',
          synopsis: 'Verifikasi Cloudflare diperlukan untuk memuat galeri ini.',
          type: 'Doujinshi',
          status: 'Completed',
          rating: '18+',
          author: '-',
          genres: [],
          chaptersCount: 0,
          chapters: [],
          is18Plus: true,
          captchaRequired: true,
          challengeUrl: `${this.baseUrl}/g/${id}/`,
          source: 'nhentai',
        };
      }
      throw err;
    }

    const tags = Array.isArray(g.tags) ? g.tags : [];
    const genres = tags
      .filter((t: any) => t.type === 'tag' || t.type === 'parody')
      .map((t: any) => t.name)
      .slice(0, 12);
    const artists = tags.filter((t: any) => t.type === 'artist').map((t: any) => t.name);
    const languages = tags
      .filter((t: any) => t.type === 'language' && t.name !== 'translated')
      .map((t: any) => t.name);

    const mainTitle =
      g.title?.pretty || g.title?.english || g.title?.japanese || `Gallery #${id}`;
    const numPages = g.num_pages || (Array.isArray(g.pages) ? g.pages.length : 0);

    const chapters: Array<ComicChapter & { _idNum?: number }> = [
      {
        title: `${mainTitle} (${numPages} Hal)`,
        number: this.extractPartNumber(mainTitle, id),
        slug: id,
        url: `nhentai://gallery/${id}`,
        _idNum: Number(id) || 0,
        releaseDate: `${numPages} hal`,
      },
    ];

    const baseTitle = this.extractSeriesBaseTitle(g.title?.pretty || mainTitle);
    if (baseTitle && baseTitle.length >= 4) {
      try {
        const artistFilter = artists[0] ? ` artist:"${artists[0]}"` : '';
        const searchQ = `"${baseTitle}"${artistFilter}`;
        const sibRes = await this.fetchJson(
          `/api/v2/search?query=${encodeURIComponent(searchQ)}&page=1`,
        );
        const sibList = Array.isArray(sibRes?.result) ? sibRes.result : [];
        const seenIds = new Set([id]);
        const normBase = baseTitle.toLowerCase();
        for (const sib of sibList) {
          const sibId = String(sib.id || '');
          if (!sibId || seenIds.has(sibId)) continue;
          const sibTitleRaw =
            sib.english_title ||
            sib.japanese_title ||
            sib.title?.pretty ||
            sib.title?.english ||
            '';
          const sibBase = this.extractSeriesBaseTitle(sibTitleRaw).toLowerCase();
          const sibPretty = sibTitleRaw.replace(/\[[^\]]*\]|\([^)]*\)/g, '').trim().toLowerCase();
          const sameBase =
            sibBase === normBase ||
            (sibBase.length >= 5 &&
              (sibBase.startsWith(normBase) || normBase.startsWith(sibBase)));
          if (sameBase || sibPretty === normBase) {
            seenIds.add(sibId);
            const cleanSibTitle =
              sibTitleRaw.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() ||
              `Gallery #${sibId}`;
            chapters.push({
              title: `${cleanSibTitle} (${sib.num_pages || '?'} Hal)`,
              number: this.extractPartNumber(cleanSibTitle, sibId),
              slug: sibId,
              url: `nhentai://gallery/${sibId}`,
              _idNum: Number(sibId) || 0,
              releaseDate: `${sib.num_pages || 0} hal`,
            });
          }
          if (chapters.length >= 35) break;
        }
      } catch (_) {}
    }

    chapters.sort((a, b) => {
      const na = parseFloat(a.number);
      const nb = parseFloat(b.number);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && nb !== na && Math.abs(nb - na) < 5000) {
        return nb - na;
      }
      return (b._idNum || 0) - (a._idNum || 0);
    });

    const cleanChapters: ComicChapter[] = chapters.map(({ _idNum, ...rest }) => rest);

    const detail: ComicItem & { _rawPages?: any[] } = {
      title: mainTitle,
      slug: id,
      url: `${this.baseUrl}/g/${id}/`,
      poster: this.buildThumbUrl(g.cover?.path || g.thumbnail?.path || ''),
      synopsis: `${g.title?.english || ''}${languages.length ? ` • Bahasa: ${languages.join(', ')}` : ''} • ${numPages} halaman.${cleanChapters.length > 1 ? ` (${cleanChapters.length} chapter/volume ditemukan)` : ''}`,
      type: 'Doujinshi',
      status: 'Completed',
      rating: g.num_favorites ? `${g.num_favorites} fav` : '18+',
      author: artists.length ? artists.join(', ') : '-',
      genres,
      chaptersCount: cleanChapters.length,
      chapters: cleanChapters,
      is18Plus: true,
      _rawPages: Array.isArray(g.pages) ? g.pages : [],
      source: 'nhentai',
    };

    this.detailCache.set(id, { ts: Date.now(), data: detail });
    return detail;
  }

  public async getChapter(chapterUrlOrId: string): Promise<ComicPageData> {
    const id = this.extractGalleryId(chapterUrlOrId);
    if (!id) throw new Error('ID Galeri NHentai tidak ditemukan');

    const detail = await this.getDetail(id);
    if (detail.captchaRequired) {
      const err: any = new Error('NHENTAI_CAPTCHA_REQUIRED');
      err.captchaRequired = true;
      throw err;
    }

    const rawPages = Array.isArray(detail._rawPages) ? detail._rawPages : [];
    const images: string[] = [];
    const imageFallbacks: string[][] = [];

    rawPages.forEach((page: any, idx: number) => {
      const candidates = this.buildImageCandidates(page.path || '', idx);
      if (candidates.length > 0) {
        images.push(candidates[0]);
        imageFallbacks.push(candidates.slice(1));
      }
    });

    const chapterList = (detail.chapters || []).map((c) => ({ url: c.url, title: c.title }));
    const chIdx = chapterList.findIndex((c) => String(c.url).endsWith(`/${id}`));
    const nextChapterUrl = chIdx > 0 ? chapterList[chIdx - 1].url : '';
    const prevChapterUrl =
      chIdx !== -1 && chIdx < chapterList.length - 1 ? chapterList[chIdx + 1].url : '';

    return {
      title: detail.title,
      number: this.extractPartNumber(detail.title, '1'),
      comicTitle: detail.title,
      comicSlug: id,
      comicUrl: `${this.baseUrl}/g/${id}/`,
      url: `nhentai://gallery/${id}`,
      slug: id,
      imagesCount: images.length,
      images,
      imageFallbacks,
      noReferer: true,
      nextChapterUrl,
      prevChapterUrl,
      chapterList,
      is18Plus: true,
      source: 'nhentai',
    };
  }
}

export const nhentaiService = new NhentaiService();
export default nhentaiService;
