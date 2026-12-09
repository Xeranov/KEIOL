/**
 * Comix.ws Scraper & Bridge Service (English Comic Source)
 * Uses SSR JSON fast-path + Android offscreen WebView bridge (KeiolBridge.comixInvoke)
 * with interactive WAF/Turnstile verification dialog fallback.
 */

import httpClient from './httpClient';
import { keiolBridge } from './keiolBridge';
import { ComicItem, ComicChapter, ComicPageData } from '../types';

const BASE_URL = 'https://comix.ws';

class ComixService {
  private baseUrl = BASE_URL;
  private homeCache: { popular: ComicItem[]; latest: ComicItem[]; hasNext: boolean; source: string } | null = null;
  private homeCacheAt = 0;
  private detailCache = new Map<string, { at: number; data: ComicItem }>();

  public clearCache(): void {
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache.clear();
  }

  public resolveUrl(pathOrUrl: string): string {
    if (!pathOrUrl) return '';
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
    return `${this.baseUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  }

  private resolvePoster(posterObj: any): string {
    if (!posterObj) return '';
    if (typeof posterObj === 'string') return this.resolveUrl(posterObj);
    return this.resolveUrl(posterObj.pC || posterObj.medium || posterObj.rF || posterObj.large || '');
  }

  private capitalizeType(t: string): string {
    const clean = String(t || 'Manga').trim().toLowerCase();
    if (clean === 'manhwa') return 'Manhwa';
    if (clean === 'manhua') return 'Manhua';
    if (clean === 'manga') return 'Manga';
    return 'Comic';
  }

  public extractHid(slugOrUrl: string): string {
    if (!slugOrUrl) return '';
    const str = String(slugOrUrl).trim();
    const m = str.match(/\/title\/([a-z0-9]+)/i);
    if (m) return m[1];
    const parts = str.replace(/^https?:\/\/[^/]+/, '').split('/').filter(Boolean);
    if (parts[0] === 'title' && parts[1]) {
      return parts[1].split('-')[0];
    }
    return str.split('-')[0];
  }

  public extractChapterId(slugOrUrl: string): string {
    if (!slugOrUrl) return '';
    const str = String(slugOrUrl).trim();
    if (/^\d+$/.test(str)) return str;
    const cleanPath = str.split('?')[0].split('#')[0];
    const m =
      cleanPath.match(/\/title\/[^/]+\/(\d+)(?:-[^/]*)?\/?$/i) ||
      cleanPath.match(/\/(\d+)(?:-[^/]*)?\/?$/i) ||
      cleanPath.match(/(\d+)/);
    return m ? m[1] : '';
  }

  private mapComicItem(raw: any): ComicItem | null {
    if (!raw) return null;
    const hid = raw._L || raw.hid || '';
    const title = raw.kU || raw.title || '';
    if (!hid || !title) return null;

    const latestNum = raw.D8 ?? raw.latestChapter;
    return {
      title,
      url: this.resolveUrl(raw.AA || `/title/${hid}`),
      slug: hid,
      poster: this.resolvePoster(raw.fH || raw.poster),
      type: this.capitalizeType(raw.bj || raw.type),
      latestChapter: latestNum ? `Ch. ${latestNum}` : '',
      updatedAt: raw.hy || raw.chapterUpdatedAtFormatted || raw.Sb || '',
      score: raw.cn || raw.ratedAvg ? String(raw.cn || raw.ratedAvg) : '',
      rating: raw.cn || raw.ratedAvg ? String(raw.cn || raw.ratedAvg) : '',
      source: 'comix',
      lang: 'EN',
    };
  }

  private async fetchSsrPageJson(pathOrUrl: string): Promise<any | null> {
    const fullUrl = this.resolveUrl(pathOrUrl);
    const html = await httpClient.getText(fullUrl, {
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
      },
      useCookies: false,
      timeout: 12000,
    });
    const matches = [...html.matchAll(/<script[^>]*>(\{"page":"[^"]+"[\s\S]*?\})<\/script>/g)];
    for (const m of matches) {
      try {
        return JSON.parse(m[1]);
      } catch (_) {}
    }
    return null;
  }

  public async openVerificationWindow(targetUrl = BASE_URL) {
    return await keiolBridge.openVerificationDialog({
      url: this.resolveUrl(targetUrl || BASE_URL),
      title: 'Verifikasi Comix - Selesaikan Cloudflare lalu tunggu',
      mode: 'comix',
    });
  }

  public async getHome(): Promise<{ popular: ComicItem[]; latest: ComicItem[]; hasNext: boolean; source: string }> {
    if (this.homeCache && Date.now() - this.homeCacheAt < 3 * 60 * 1000) {
      return this.homeCache;
    }

    try {
      const ssr = await this.fetchSsrPageJson('/');
      if (ssr && ssr.queries) {
        let popularRaw: any[] = [];
        let latestRaw: any[] = [];
        let hasNext = false;

        for (const [k, v] of Object.entries<any>(ssr.queries)) {
          if (k.includes('"top"') && k.includes('"trending"') && Array.isArray(v)) {
            popularRaw = v;
          } else if (k.includes('"list"') && k.includes('"hot"') && Array.isArray(v?.items)) {
            latestRaw = v.items;
            hasNext = Boolean(v?.meta?.hasNextPage ?? (v?.meta?.last_page > 1));
          }
        }

        const popular = popularRaw.slice(0, 20).map((i) => this.mapComicItem(i)).filter(Boolean) as ComicItem[];
        const latest = latestRaw.map((i) => this.mapComicItem(i)).filter(Boolean) as ComicItem[];

        if (popular.length > 0 || latest.length > 0) {
          const result = { popular, latest, hasNext, source: 'comix' };
          this.homeCache = result;
          this.homeCacheAt = Date.now();
          return result;
        }
      }
    } catch (_) {}

    const raw = await keiolBridge.comixInvoke<any>(
      `async (api) => {
        const [popular, latest] = await Promise.all([
          api.f.HK({ type: 'trending', days: 1, limit: 20, content_rating: ['safe', 'suggestive'] }),
          api.f.aW({ scope: 'hot', order: { chapter_updated_at: 'desc' }, page: 1, limit: 30, content_rating: ['safe', 'suggestive'] })
        ]);
        return { popular: popular || [], latest: latest || {} };
      }`,
      null,
    );

    const popular = (raw?.popular || []).map((i: any) => this.mapComicItem(i)).filter(Boolean) as ComicItem[];
    const latest = (raw?.latest?.yn || []).map((i: any) => this.mapComicItem(i)).filter(Boolean) as ComicItem[];
    const result = {
      popular,
      latest,
      hasNext: Boolean(raw?.latest?.u5?.GN),
      source: 'comix',
    };
    if (popular.length > 0 || latest.length > 0) {
      this.homeCache = result;
      this.homeCacheAt = Date.now();
    }
    return result;
  }

  public async getList(type = '', page = 1): Promise<{ items: ComicItem[]; page: number; hasNext: boolean; source: string }> {
    const safePage = Math.max(1, Number(page) || 1);
    const cleanType = (type || '').trim().toLowerCase();

    const raw = await keiolBridge.comixInvoke<any>(
      `async (api, arg) => {
        const params = {
          order: { chapter_updated_at: 'desc' },
          page: arg.page,
          limit: 30,
          content_rating: ['safe', 'suggestive']
        };
        if (arg.type && ['manga', 'manhwa', 'manhua'].includes(arg.type)) {
          params.types = [arg.type];
        } else {
          params.scope = 'hot';
        }
        return await api.f.aW(params);
      }`,
      { type: cleanType, page: safePage },
    );

    return {
      items: (raw?.yn || []).map((i: any) => this.mapComicItem(i)).filter(Boolean) as ComicItem[],
      page: safePage,
      hasNext: Boolean(raw?.u5?.GN),
      source: 'comix',
    };
  }

  public async search(query: string, page = 1): Promise<{ items: ComicItem[]; page: number; hasNext: boolean; source: string }> {
    const clean = (query || '').trim();
    if (!clean) return { items: [], page: 1, hasNext: false, source: 'comix' };
    const safePage = Math.max(1, Number(page) || 1);

    const raw = await keiolBridge.comixInvoke<any>(
      `async (api, arg) => {
        return await api.f.aW({
          keyword: arg.query,
          page: arg.page,
          limit: 24,
          content_rating: ['safe', 'suggestive']
        });
      }`,
      { query: clean, page: safePage },
    );

    return {
      items: (raw?.yn || []).map((i: any) => this.mapComicItem(i)).filter(Boolean) as ComicItem[],
      page: safePage,
      hasNext: Boolean(raw?.u5?.GN),
      source: 'comix',
    };
  }

  public async getDetail(slugOrUrl: string): Promise<ComicItem> {
    const hid = this.extractHid(slugOrUrl);
    if (!hid) throw new Error('Invalid Comix title identifier');

    const cached = this.detailCache.get(hid);
    if (cached && Date.now() - cached.at < 2 * 60 * 1000 && (cached.data.chapters?.length || 0) > 0) {
      return cached.data;
    }

    let ssrMeta: any = null;
    try {
      const targetPath = slugOrUrl.includes('/title/') ? slugOrUrl : `/title/${hid}`;
      const ssr = await this.fetchSsrPageJson(targetPath);
      const q = ssr?.queries?.[`["manga","detail","${hid}"]`];
      if (q) ssrMeta = q;
    } catch (_) {}

    let rawChapters: any[] = [];
    let detailObj: any = null;
    let captchaRequired = false;

    const invokeDetailAndChapters = async (forceReload = false) =>
      keiolBridge.comixInvoke<any>(
        `async (api, arg) => {
          const pDetail = arg.hasSsr ? Promise.resolve(null) : api.f.Hu(arg.hid);
          const pPage1 = api.f.Iz(arg.hid, { page: 1, limit: 100, 'order[number]': 'desc' });
          const [detail, firstPage] = await Promise.all([pDetail, pPage1]);
          const chapters = Array.isArray(firstPage?.yn) ? [...firstPage.yn] : [];
          const totalPages = Math.min(5, Number(firstPage?.u5?.last_page || firstPage?.u5?.iI || (firstPage?.u5?.GN ? 2 : 1)));
          if (totalPages > 1) {
            const rest = [];
            for (let p = 2; p <= totalPages; p++) {
              rest.push(api.f.Iz(arg.hid, { page: p, limit: 100, 'order[number]': 'desc' }));
            }
            const restRes = await Promise.all(rest);
            for (const r of restRes) {
              if (r && Array.isArray(r.yn)) chapters.push(...r.yn);
            }
          }
          return { detail, chapters };
        }`,
        { hid, hasSsr: Boolean(ssrMeta) },
        forceReload,
      );

    try {
      const chResult = await invokeDetailAndChapters(false);
      detailObj = chResult?.detail || null;
      rawChapters = chResult?.chapters || [];
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (/COMIX_CAPTCHA_REQUIRED|captcha_required/i.test(msg)) {
        captchaRequired = true;
        if (!ssrMeta) throw err;
      } else {
        try {
          const retryResult = await invokeDetailAndChapters(true);
          detailObj = retryResult?.detail || null;
          rawChapters = retryResult?.chapters || [];
        } catch (retryErr: any) {
          const retryMsg = String(retryErr?.message || retryErr);
          if (/COMIX_CAPTCHA_REQUIRED|captcha_required/i.test(retryMsg) || ssrMeta) {
            captchaRequired = true;
          } else {
            throw retryErr;
          }
        }
      }
    }

    const enChapters = rawChapters.filter((ch) => !ch.kb || String(ch.kb).toLowerCase() === 'en');
    const sourceChapters = enChapters.length > 0 ? enChapters : rawChapters;

    const chapters: ComicChapter[] = [];
    const seenNums = new Set<string>();
    for (const ch of sourceChapters) {
      const chNum = ch.gZ !== undefined && ch.gZ !== null ? String(ch.gZ) : '';
      const dedupeKey = chNum || String(ch.xV);
      if (seenNums.has(dedupeKey)) continue;
      seenNums.add(dedupeKey);

      const groupName = ch.Gq?.LW || '';
      const chTitle = ch.LW ? `Ch. ${chNum} - ${ch.LW}` : `Chapter ${chNum || ch.xV}`;
      chapters.push({
        id: ch.xV,
        number: chNum,
        title: chTitle,
        url: this.resolveUrl(ch.AA || `/title/${hid}/${ch.xV}`),
        slug: String(ch.xV),
        releaseDate: [groupName, ch.Sb].filter(Boolean).join(' • '),
      });
    }

    const det = detailObj || {};
    const statusMap: Record<string, string> = {
      releasing: 'Ongoing',
      finished: 'Completed',
      hiatus: 'Hiatus',
      cancelled: 'Cancelled',
    };
    const genres = ssrMeta
      ? (ssrMeta.genres || []).map((g: any) => g.title || g.name).filter(Boolean)
      : (det.WK || []).map((g: any) => g.kU).filter(Boolean);
    const authors = ssrMeta
      ? (ssrMeta.authors || []).map((a: any) => a.title || a.name).filter(Boolean).join(', ') || '-'
      : (det.Vb || []).map((a: any) => a.kU).filter(Boolean).join(', ') || '-';
    const rawStatus = ssrMeta ? ssrMeta.status : det.s$;

    const result: ComicItem = {
      title: ssrMeta?.title || det.kU || '',
      slug: hid,
      url: this.resolveUrl(ssrMeta?.url || det.AA || `/title/${hid}`),
      poster: this.resolvePoster(ssrMeta?.poster || det.fH),
      type: this.capitalizeType(ssrMeta?.type || det.bj),
      status: statusMap[String(rawStatus || '').toLowerCase()] || rawStatus || 'Ongoing',
      rating: ssrMeta?.ratedAvg ? String(ssrMeta.ratedAvg) : det.cn ? String(det.cn) : '',
      author: authors,
      genres,
      synopsis: ssrMeta?.synopsis || det.FO || det.cw || 'No synopsis available.',
      chaptersCount: chapters.length,
      chapters,
      captchaRequired,
      challengeUrl: this.resolveUrl(ssrMeta?.url || det.AA || `/title/${hid}`),
      source: 'comix',
      lang: 'EN',
    };

    if (chapters.length > 0) {
      this.detailCache.set(hid, { at: Date.now(), data: result });
    }
    return result;
  }

  private buildImageFallbacks(imgObj: any, pageIdx = 0): string[] {
    if (!imgObj || !imgObj.AA) return [];
    const fallbacks: string[] = [];
    try {
      const parsed = new URL(imgObj.AA);
      const parts = parsed.hostname.split('.');
      const iSub = parts[0] || '';
      const kDom = parts.slice(1).join('.');
      if (!iSub || !kDom) return [];

      const dbList: string[] = Array.isArray(imgObj.DB) ? imgObj.DB.filter(Boolean) : [];
      const orderedDb =
        dbList.length > 0
          ? [...dbList.slice(pageIdx % dbList.length), ...dbList.slice(0, pageIdx % dbList.length)]
          : [];

      const domains = [kDom, ...orderedDb, imgObj.JG].filter(Boolean);
      const subs = imgObj.ZQ ? [iSub, String(imgObj.ZQ)] : [iSub];

      for (const sub of subs) {
        for (const dom of domains) {
          const candidateHost = `${sub}.${dom}`;
          if (candidateHost && candidateHost !== parsed.hostname) {
            fallbacks.push(`${parsed.protocol}//${candidateHost}${parsed.pathname}${parsed.search}`);
          }
        }
      }
    } catch (_) {}
    return [...new Set(fallbacks.filter((u) => u && u !== imgObj.AA))];
  }

  public async getChapter(slugOrUrl: string): Promise<ComicPageData> {
    const chapterId = this.extractChapterId(slugOrUrl);
    if (!chapterId) throw new Error('Invalid Comix chapter identifier');

    let raw: any;
    try {
      raw = await keiolBridge.comixInvoke<any>(
        `async (api, arg) => await api.n.Hu(arg.chapterId)`,
        { chapterId },
        false,
      );
    } catch (err: any) {
      const msg = String(err?.message || err);
      if (/COMIX_CAPTCHA_REQUIRED|captcha_required/i.test(msg)) throw err;
      raw = await keiolBridge.comixInvoke<any>(
        `async (api, arg) => await api.n.Hu(arg.chapterId)`,
        { chapterId },
        true,
      );
    }

    if (!raw || !Array.isArray(raw.pY)) {
      throw new Error('Comix chapter pages could not be loaded');
    }

    const images: string[] = [];
    const imageFallbacks: string[][] = [];
    for (const page of raw.pY) {
      if (page && page.AA) {
        imageFallbacks.push(this.buildImageFallbacks(page, images.length));
        images.push(page.AA);
      }
    }

    const mangaInfo = raw.rW || {};
    const comicHid = mangaInfo._L || this.extractHid(slugOrUrl);
    const comicTitle = mangaInfo.kU || '';
    const comicUrl = mangaInfo.AA
      ? this.resolveUrl(mangaInfo.AA)
      : comicHid
        ? `${this.baseUrl}/title/${comicHid}`
        : '';
    const chNum = raw.gZ !== undefined && raw.gZ !== null ? String(raw.gZ) : '';
    const chTitle = raw.LW ? `Chapter ${chNum} - ${raw.LW}` : `Chapter ${chNum}`;
    const nextObj = raw.zq || raw.YR;
    const prevObj = raw.fM || raw.BQ;

    return {
      title: chTitle,
      number: chNum,
      comicTitle,
      comicUrl,
      comicSlug: comicHid,
      url: this.resolveUrl(raw.AA || `/title/${comicHid}/${chapterId}`),
      slug: String(chapterId),
      imagesCount: images.length,
      images,
      imageFallbacks,
      noReferer: true,
      nextChapterUrl: nextObj?.AA ? this.resolveUrl(nextObj.AA) : '',
      prevChapterUrl: prevObj?.AA ? this.resolveUrl(prevObj.AA) : '',
      chapterList: [],
      source: 'comix',
    };
  }
}

export const comixService = new ComixService();
export default comixService;
