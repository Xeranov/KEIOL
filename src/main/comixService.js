/**
 * Comix.ws Scraper & Bridge Service (English Comic Source)
 * Mengambil katalog, pencarian, detail, daftar chapter, dan halaman komik
 * dari comix.ws melalui Electron BrowserWindow bridge agar token API & dekripsi x-enc berjalan native.
 */

const { dohFetch } = require('./dohResolver');

const BASE_URL = 'https://comix.ws';

class ComixService {
  constructor() {
    this.baseUrl = BASE_URL;
    this.bridgeWindow = null;
    this.bridgeInitPromise = null;
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache = new Map();
  }

  async fetchSsrPageJson(url) {
    const fullUrl = this.resolveUrl(url);
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
      'Accept-Language': 'en-US,en;q=0.9'
    };

    let res;
    try {
      res = await fetch(fullUrl, { headers, signal: AbortSignal.timeout(10000) });
    } catch (e) {
      res = await dohFetch(fullUrl, { headers, timeoutMs: 10000 });
    }
    if (!res.ok) {
      throw new Error(`Comix HTTP ${res.status}`);
    }
    const html = await res.text();
    const matches = [...html.matchAll(/<script[^>]*>(\{"page":"[^"]+"[\s\S]*?\})<\/script>/g)];
    for (const m of matches) {
      try {
        return JSON.parse(m[1]);
      } catch (e) {}
    }
    return null;
  }

  /**
   * Pastikan hidden BrowserWindow untuk comix.ws siap dan modul apicore telah dimuat
   */
  async ensureBridge() {
    if (this.bridgeWindow && !this.bridgeWindow.isDestroyed()) {
      const ready = await this.bridgeWindow.webContents.executeJavaScript('Boolean(window.__keiolComixApi)').catch(() => false);
      if (ready) return this.bridgeWindow;
    }

    if (this.bridgeInitPromise) {
      return this.bridgeInitPromise;
    }

    this.bridgeInitPromise = (async () => {
      const { app, BrowserWindow } = require('electron');
      if (!app.isReady()) {
        await app.whenReady();
      }

      if (this.bridgeWindow && !this.bridgeWindow.isDestroyed()) {
        try { this.bridgeWindow.destroy(); } catch (e) {}
      }

      const win = new BrowserWindow({
        show: false,
        width: 1100,
        height: 760,
        title: 'Comix Verification',
        autoHideMenuBar: true,
        webPreferences: {
          contextIsolation: false,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      });

      this.bridgeWindow = win;
      this._captchaDetectedInBridge = false;

      if (!win.__keiolWebRequestHooked) {
        win.__keiolWebRequestHooked = true;
        win.webContents.session.webRequest.onCompleted((details) => {
          if (details.webContentsId === win.webContents.id && details.statusCode === 403 && details.url.includes('comix.ws/api/')) {
            this._captchaDetectedInBridge = true;
          }
        });
      }

      win.on('closed', () => {
        if (this.bridgeWindow === win) {
          this.bridgeWindow = null;
        }
      });

      await win.loadURL(this.baseUrl);

      await win.webContents.executeJavaScript(`(async () => {
        if (!window.__keiolComixFetchHooked) {
          window.__keiolComixFetchHooked = true;
          const origFetch = window.fetch.bind(window);
          window.fetch = async function(...args) {
            const resp = await origFetch(...args);
            if (resp && resp.status === 403) {
              try {
                const clone = resp.clone();
                const text = await clone.text();
                if (text.includes('captcha_required') || text.includes('/@waf/challenge')) {
                  window.__keiolLastCaptchaError = 'COMIX_CAPTCHA_REQUIRED';
                }
              } catch (_) {}
            }
            return resp;
          };
        }
        if (window.__keiolComixApi) return true;
        const mainScript = document.querySelector('script[src*="main-"]')?.getAttribute('src');
        if (!mainScript) throw new Error('Comix main script tidak ditemukan');
        const mainText = await (await fetch(mainScript)).text();
        const apiFile = mainText.match(/apicore-[^"']+\\.js/)?.[0];
        if (!apiFile) throw new Error('Comix apicore module tidak ditemukan');
        const base = mainScript.replace(/main-[^/]+$/, '');
        window.__keiolComixApi = await import(base + apiFile);
        return true;
      })()`);

      return win;
    })();

    try {
      return await this.bridgeInitPromise;
    } finally {
      this.bridgeInitPromise = null;
    }
  }

  async invokeApi(expr, payload = null, retry = true) {
    const win = await this.ensureBridge();
    const argJson = JSON.stringify(payload);
    this._captchaDetectedInBridge = false;
    let pollTimer;
    let timeoutTimer;
    try {
      const result = await Promise.race([
        win.webContents.executeJavaScript(`(async () => {
          window.__keiolLastCaptchaError = null;
          const api = window.__keiolComixApi;
          const arg = ${argJson};
          return await (${expr})(api, arg);
        })()`),
        new Promise((_, reject) => {
          pollTimer = setInterval(async () => {
            if (!this.bridgeWindow || this.bridgeWindow.isDestroyed()) {
              clearInterval(pollTimer);
              clearTimeout(timeoutTimer);
              return reject(new Error('Comix bridge window closed'));
            }
            if (this._captchaDetectedInBridge) {
              clearInterval(pollTimer);
              clearTimeout(timeoutTimer);
              return reject(new Error('COMIX_CAPTCHA_REQUIRED: Comix membutuhkan verifikasi human (Cloudflare Turnstile).'));
            }
            const cap = await this.bridgeWindow.webContents.executeJavaScript('window.__keiolLastCaptchaError || null').catch(() => null);
            if (cap) {
              clearInterval(pollTimer);
              clearTimeout(timeoutTimer);
              reject(new Error('COMIX_CAPTCHA_REQUIRED: Comix membutuhkan verifikasi human (Cloudflare Turnstile).'));
            }
          }, 150);
          timeoutTimer = setTimeout(() => {
            clearInterval(pollTimer);
            reject(new Error('COMIX_TIMEOUT: Permintaan ke Comix melebihi batas waktu.'));
          }, 12000);
        })
      ]);
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      return result;
    } catch (err) {
      clearInterval(pollTimer);
      clearTimeout(timeoutTimer);
      const msg = String(err.message || err);
      if (/COMIX_CAPTCHA_REQUIRED|captcha_required/i.test(msg)) {
        throw new Error('COMIX_CAPTCHA_REQUIRED: Comix membutuhkan verifikasi human (Cloudflare Turnstile).');
      }
      if (retry && /network|destroyed|apicore/i.test(msg)) {
        this.destroy();
        return this.invokeApi(expr, payload, false);
      }
      throw err;
    }
  }

  async openVerificationWindow(targetUrl = '') {
    const win = await this.ensureBridge();
    const url = targetUrl && targetUrl.startsWith('http') ? targetUrl : this.baseUrl;
    if (win.isDestroyed()) {
      this.destroy();
      return { verified: false };
    }

    win.setTitle('Verifikasi Comix - Selesaikan Verifikasi Cloudflare lalu tutup atau tunggu');
    await win.loadURL(url).catch(() => {});
    win.show();
    win.focus();

    // Tunggu sampai user menyelesaikan verifikasi secara manual di jendela terlihat atau menutup jendela
    return await new Promise((resolve) => {
      let finished = false;
      const done = async (verified) => {
        if (finished) return;
        finished = true;
        clearInterval(pollTimer);
        if (!win.isDestroyed()) {
          win.hide();
        }
        resolve({ verified });
      };

      win.once('close', (e) => {
        if (!finished) {
          e.preventDefault();
          done(false);
        }
      });

      const pollTimer = setInterval(async () => {
        if (win.isDestroyed()) {
          return done(false);
        }
        try {
          const check = await win.webContents.executeJavaScript(`(async () => {
            try {
              const mainScript = document.querySelector('script[src*="main-"]')?.getAttribute('src');
              if (!window.__keiolComixApi && mainScript) {
                const mainText = await (await fetch(mainScript)).text();
                const apiFile = mainText.match(/apicore-[^"']+\\.js/)?.[0];
                if (apiFile) {
                  const base = mainScript.replace(/main-[^/]+$/, '');
                  window.__keiolComixApi = await import(base + apiFile);
                }
              }
              if (!window.__keiolComixApi) return false;
              const test = await window.__keiolComixApi.f.Iz('7l3e', { page: 1, limit: 1 });
              return Boolean(test && Array.isArray(test.yn));
            } catch (_) {
              return false;
            }
          })()`);
          if (check) {
            await done(true);
          }
        } catch (_) {}
      }, 1500);
    });
  }

  destroy() {
    this.bridgeInitPromise = null;
    if (this.bridgeWindow && !this.bridgeWindow.isDestroyed()) {
      try {
        this.bridgeWindow.destroy();
      } catch (e) {}
    }
    this.bridgeWindow = null;
  }

  resolveUrl(pathOrUrl) {
    if (!pathOrUrl) return '';
    if (pathOrUrl.startsWith('http://') || pathOrUrl.startsWith('https://')) return pathOrUrl;
    return `${this.baseUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  }

  resolvePoster(posterObj) {
    if (!posterObj) return '';
    if (typeof posterObj === 'string') return this.resolveUrl(posterObj);
    return this.resolveUrl(posterObj.pC || posterObj.medium || posterObj.rF || posterObj.large || '');
  }

  capitalizeType(t) {
    const clean = String(t || 'Manga').trim().toLowerCase();
    if (clean === 'manhwa') return 'Manhwa';
    if (clean === 'manhua') return 'Manhua';
    if (clean === 'manga') return 'Manga';
    return 'Comic';
  }

  extractHid(slugOrUrl) {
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

  extractChapterId(slugOrUrl) {
    if (!slugOrUrl) return '';
    const str = String(slugOrUrl).trim();
    if (/^\d+$/.test(str)) return str;
    const cleanPath = str.split('?')[0].split('#')[0];
    const m = cleanPath.match(/\/title\/[^/]+\/(\d+)(?:-[^/]*)?\/?$/i) ||
              cleanPath.match(/\/(\d+)(?:-[^/]*)?\/?$/i) ||
              cleanPath.match(/(\d+)/);
    return m ? m[1] : '';
  }

  mapComicItem(raw) {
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
      score: raw.cn || raw.ratedAvg || '',
      source: 'comix',
      lang: 'EN'
    };
  }

  async getHome() {
    if (this.homeCache && Date.now() - this.homeCacheAt < 3 * 60 * 1000) {
      return this.homeCache;
    }

    // Fast path via SSR JSON (~400ms, tanpa perlu cold start BrowserWindow)
    try {
      const ssr = await this.fetchSsrPageJson('/');
      if (ssr && ssr.queries) {
        let popularRaw = [];
        let latestRaw = [];
        let hasNextPage = false;

        for (const [k, v] of Object.entries(ssr.queries)) {
          if (k.includes('"top"') && k.includes('"trending"') && Array.isArray(v)) {
            popularRaw = v;
          } else if (k.includes('"list"') && k.includes('"hot"') && Array.isArray(v?.items)) {
            latestRaw = v.items;
            hasNextPage = Boolean(v?.meta?.hasNextPage ?? (v?.meta?.last_page > 1) ?? true);
          }
        }

        const popular = popularRaw.slice(0, 20).map(item => this.mapComicItem(item)).filter(Boolean);
        const latest = latestRaw.map(item => this.mapComicItem(item)).filter(Boolean);

        if (popular.length > 0 || latest.length > 0) {
          const result = { popular, latest, hasNextPage, source: 'comix' };
          this.homeCache = result;
          this.homeCacheAt = Date.now();
          return result;
        }
      }
    } catch (e) {}

    const raw = await this.invokeApi(async (api) => {
      const [popular, latest] = await Promise.all([
        api.f.HK({
          type: 'trending',
          days: 1,
          limit: 20,
          content_rating: ['safe', 'suggestive']
        }),
        api.f.aW({
          scope: 'hot',
          order: { chapter_updated_at: 'desc' },
          page: 1,
          limit: 30,
          content_rating: ['safe', 'suggestive']
        })
      ]);
      return { popular: popular || [], latest: latest || {} };
    });

    const popular = (raw.popular || []).map(item => this.mapComicItem(item)).filter(Boolean);
    const latestItems = (raw.latest?.yn || []).map(item => this.mapComicItem(item)).filter(Boolean);

    const result = {
      popular,
      latest: latestItems,
      hasNextPage: Boolean(raw.latest?.u5?.GN),
      source: 'comix'
    };
    this.homeCache = result;
    this.homeCacheAt = Date.now();
    return result;
  }

  async getList({ type = '', page = 1 } = {}) {
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const cleanType = (type || '').trim().toLowerCase();
    const raw = await this.invokeApi(async (api, arg) => {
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
    }, { type: cleanType, page: safePage });

    return {
      items: (raw?.yn || []).map(item => this.mapComicItem(item)).filter(Boolean),
      page: safePage,
      hasNext: Boolean(raw?.u5?.GN),
      source: 'comix'
    };
  }

  async search(query, page = 1) {
    if (!query || !query.trim()) return { items: [], page: 1, hasNext: false, source: 'comix' };
    const safePage = Math.max(1, parseInt(page, 10) || 1);
    const raw = await this.invokeApi(async (api, arg) => {
      return await api.f.aW({
        keyword: arg.query,
        page: arg.page,
        limit: 24,
        content_rating: ['safe', 'suggestive']
      });
    }, { query: query.trim(), page: safePage });

    return {
      query: query.trim(),
      items: (raw?.yn || []).map(item => this.mapComicItem(item)).filter(Boolean),
      page: safePage,
      hasNext: Boolean(raw?.u5?.GN),
      source: 'comix'
    };
  }

  async getDetail(slugOrUrl) {
    const hid = this.extractHid(slugOrUrl);
    if (!hid) throw new Error('Invalid Comix title identifier');

    const cached = this.detailCache.get(hid);
    if (cached && Date.now() - cached.at < 2 * 60 * 1000 && cached.data?.chapters?.length > 0) {
      return cached.data;
    }

    // 1. Ambil metadata komik secepat mungkin via SSR JSON (tanpa tunggu bridge)
    let ssrMeta = null;
    try {
      const targetPath = typeof slugOrUrl === 'string' && slugOrUrl.includes('/title/')
        ? slugOrUrl
        : `/title/${hid}`;
      const ssr = await this.fetchSsrPageJson(targetPath);
      const q = ssr?.queries?.[`["manga","detail","${hid}"]`];
      if (q) ssrMeta = q;
    } catch (e) {}

    // 2. Ambil daftar chapter lewat API (dengan paralelisasi halaman & deteksi Turnstile fail-fast)
    let rawChapters = [];
    let detailObj = null;
    let captchaRequired = false;

    try {
      const chResult = await this.invokeApi(async (api, arg) => {
        const pDetail = arg.hasSsr ? Promise.resolve(null) : api.f.Hu(arg.hid);
        const pPage1 = api.f.Iz(arg.hid, {
          page: 1,
          limit: 100,
          'order[number]': 'desc'
        });
        const [detail, firstPage] = await Promise.all([pDetail, pPage1]);
        const chapters = Array.isArray(firstPage?.yn) ? [...firstPage.yn] : [];
        const totalPages = Math.min(5, Number(firstPage?.u5?.last_page || firstPage?.u5?.iI || (firstPage?.u5?.GN ? 2 : 1)));
        if (totalPages > 1) {
          const restPages = [];
          for (let p = 2; p <= totalPages; p++) {
            restPages.push(api.f.Iz(arg.hid, { page: p, limit: 100, 'order[number]': 'desc' }));
          }
          const restRes = await Promise.all(restPages);
          for (const r of restRes) {
            if (r && Array.isArray(r.yn)) chapters.push(...r.yn);
          }
        }
        return { detail, chapters };
      }, { hid, hasSsr: Boolean(ssrMeta) });

      detailObj = chResult?.detail || null;
      rawChapters = chResult?.chapters || [];
    } catch (err) {
      if (/COMIX_CAPTCHA_REQUIRED|captcha_required/i.test(String(err.message || err))) {
        captchaRequired = true;
        if (!ssrMeta) {
          throw err;
        }
      } else if (!ssrMeta) {
        throw err;
      }
    }

    // Filter English chapters when tagged, otherwise keep all
    const enChapters = rawChapters.filter(ch => !ch.kb || String(ch.kb).toLowerCase() === 'en');
    const sourceChapters = enChapters.length > 0 ? enChapters : rawChapters;

    // Deduplicate by chapter number while preserving descending order
    const chapters = [];
    const seenNums = new Set();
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
        releaseDate: [groupName, ch.Sb].filter(Boolean).join(' • ')
      });
    }

    const det = detailObj || {};
    const statusMap = { releasing: 'Ongoing', finished: 'Completed', hiatus: 'Hiatus', cancelled: 'Cancelled' };
    const genres = ssrMeta
      ? (ssrMeta.genres || []).map(g => g.title || g.name).filter(Boolean)
      : (det.WK || []).map(g => g.kU).filter(Boolean);
    const authors = ssrMeta
      ? (ssrMeta.authors || []).map(a => a.title || a.name).filter(Boolean).join(', ') || '-'
      : (det.Vb || []).map(a => a.kU).filter(Boolean).join(', ') || '-';
    const rawStatus = ssrMeta ? ssrMeta.status : det.s$;

    const result = {
      title: ssrMeta?.title || det.kU || '',
      slug: hid,
      url: this.resolveUrl(ssrMeta?.url || det.AA || `/title/${hid}`),
      poster: this.resolvePoster(ssrMeta?.poster || det.fH),
      type: this.capitalizeType(ssrMeta?.type || det.bj),
      status: statusMap[String(rawStatus || '').toLowerCase()] || (rawStatus || 'Ongoing'),
      rating: ssrMeta?.ratedAvg ? String(ssrMeta.ratedAvg) : (det.cn ? String(det.cn) : ''),
      author: authors,
      genres,
      synopsis: ssrMeta?.synopsis || det.FO || det.cw || 'No synopsis available.',
      chaptersCount: chapters.length,
      chapters,
      captchaRequired,
      challengeUrl: this.resolveUrl(ssrMeta?.url || det.AA || `/title/${hid}`),
      source: 'comix'
    };

    if (chapters.length > 0) {
      this.detailCache.set(hid, { at: Date.now(), data: result });
    }
    return result;
  }

  buildImageFallbacks(imgObj) {
    if (!imgObj || !imgObj.AA) return [];
    const fallbacks = [];
    try {
      const parsed = new URL(imgObj.AA);
      const subPrefix = parsed.hostname.split('.')[0];
      if (Array.isArray(imgObj.DB)) {
        for (const host of imgObj.DB) {
          if (!host) continue;
          const candidateHost = subPrefix && host.includes('.') ? `${subPrefix}.${host}` : host;
          fallbacks.push(`${parsed.protocol}//${candidateHost}${parsed.pathname}${parsed.search}`);
        }
      }
      if (imgObj.JG && imgObj.ZQ) {
        fallbacks.push(`https://${imgObj.JG}/${imgObj.ZQ}${parsed.pathname}`);
      }
    } catch (e) {}
    return [...new Set(fallbacks.filter(u => u && u !== imgObj.AA))];
  }

  async getChapter(slugOrUrl) {
    const chapterId = this.extractChapterId(slugOrUrl);
    if (!chapterId) throw new Error('Invalid Comix chapter identifier');

    const raw = await this.invokeApi(async (api, arg) => {
      return await api.n.Hu(arg.chapterId);
    }, { chapterId });

    if (!raw || !Array.isArray(raw.pY)) {
      throw new Error('Comix chapter pages could not be loaded');
    }

    const images = [];
    const imageFallbacks = [];
    for (const page of raw.pY) {
      if (page && page.AA) {
        images.push(page.AA);
        imageFallbacks.push(this.buildImageFallbacks(page));
      }
    }

    const mangaInfo = raw.rW || {};
    const comicHid = mangaInfo._L || this.extractHid(slugOrUrl);
    const comicTitle = mangaInfo.kU || '';
    const comicUrl = mangaInfo.AA ? this.resolveUrl(mangaInfo.AA) : (comicHid ? `${this.baseUrl}/title/${comicHid}` : '');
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
      source: 'comix'
    };
  }
}

module.exports = new ComixService();
