/**
 * nhentai.net 18+ Comic Scraper Service (via NHentai v2 API + curl/DoH + Cloudflare challenge handling)
 */

const { execFile } = require('child_process');
const { dohFetch } = require('./dohResolver');

const BASE_URL = 'https://nhentai.net';
const USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

class NhentaiService {
  constructor() {
    this.baseUrl = BASE_URL;
    this.imageServers = [
      'https://i1.nhentai.net',
      'https://i2.nhentai.net',
      'https://i3.nhentai.net',
      'https://i4.nhentai.net'
    ];
    this.thumbServers = [
      'https://t1.nhentai.net',
      'https://t2.nhentai.net',
      'https://t3.nhentai.net',
      'https://t4.nhentai.net'
    ];
    this.cdnLoaded = false;
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache = new Map();
    this.bridgeWindow = null;
  }

  _fetchViaCurl(url) {
    return new Promise((resolve, reject) => {
      execFile(
        'curl.exe',
        [
          '-sSL',
          '-m', '14',
          '-A', USER_AGENT,
          '-H', `Referer: ${this.baseUrl}/`,
          '-H', 'Accept: application/json, text/plain, */*',
          '-w', '\n__HTTP_STATUS__:%{http_code}',
          url
        ],
        { maxBuffer: 12 * 1024 * 1024 },
        (err, stdout, stderr) => {
          if (err) {
            return reject(new Error(stderr?.trim() || err.message));
          }
          let body = stdout || '';
          let status = 0;
          const idx = body.lastIndexOf('\n__HTTP_STATUS__:');
          if (idx !== -1) {
            status = parseInt(body.slice(idx + '\n__HTTP_STATUS__:'.length).trim(), 10) || 0;
            body = body.slice(0, idx);
          }
          resolve({ status, body });
        }
      );
    });
  }

  async fetchJson(endpoint) {
    const url = endpoint.startsWith('http') ? endpoint : `${this.baseUrl}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;

    // 1. Prioritaskan curl.exe (TLS fingerprint browser, bypass DNS block lewat 1.1.1.1 fallback jika gagal)
    try {
      const res = await this._fetchViaCurl(url);
      if (res.status === 403 && /Just a moment|cf-turnstile|Attention Required/i.test(res.body)) {
        const err = new Error('NHENTAI_CAPTCHA_REQUIRED');
        err.captchaRequired = true;
        err.challengeUrl = url;
        throw err;
      }
      if (res.status >= 200 && res.status < 300) {
        return JSON.parse(res.body);
      }
    } catch (e) {
      if (e.captchaRequired) throw e;
    }

    // 2. Fallback dohFetch 1.1.1.1 jika curl diblokir ISP
    const headers = {
      'User-Agent': USER_AGENT,
      'Accept': 'application/json, text/plain, */*',
      'Referer': `${this.baseUrl}/`
    };
    let resp;
    try {
      resp = await fetch(url, { headers, signal: AbortSignal.timeout(12000) });
    } catch (_) {
      resp = await dohFetch(url, { headers, timeoutMs: 12000 });
    }

    const txt = await resp.text();
    if (resp.status === 403 && /Just a moment|cf-turnstile|Attention Required/i.test(txt)) {
      const err = new Error('NHENTAI_CAPTCHA_REQUIRED');
      err.captchaRequired = true;
      err.challengeUrl = url;
      throw err;
    }
    if (!resp.ok) {
      throw new Error(`NHentai HTTP ${resp.status}`);
    }
    return JSON.parse(txt);
  }

  async ensureCdnHosts() {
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

  buildThumbUrl(relPath) {
    if (!relPath) return '';
    if (/^https?:\/\//i.test(relPath)) return relPath;
    const base = this.thumbServers[0] || 'https://t1.nhentai.net';
    return `${base}/${String(relPath).replace(/^\/+/, '')}`;
  }

  buildImageCandidates(relPath, preferredServerIdx = 0) {
    if (!relPath) return [];
    if (/^https?:\/\//i.test(relPath)) return [relPath];
    const clean = String(relPath).replace(/^\/+/, '');
    const count = this.imageServers.length || 1;
    const rotated = [];
    for (let i = 0; i < count; i++) {
      rotated.push(`${this.imageServers[(preferredServerIdx + i) % count]}/${clean}`);
    }
    return rotated;
  }

  extractSeriesBaseTitle(rawTitle) {
    if (!rawTitle) return '';
    let clean = String(rawTitle)
      .replace(/\[[^\]]*\]/g, ' ')
      .replace(/\{[^}]*\}/g, ' ')
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\|.*$/, ' ')
      .trim();
    clean = clean
      .replace(/(?:\s*[-–~:]\s*|\s+)(?:ch(?:apter)?\.?|eps?\.?|vol(?:ume)?\.?|part|bagian|season|s\d+)\s*\d+(?:\.\d+)?(?:\s*-\s*\d+)?\s*$/i, '')
      .replace(/(?:\s*[-–~:]\s*|\s+)\d+-genme\s*$/i, '')
      .replace(/\s+#?\d+(?:\.\d+)?\s*$/, '')
      .replace(/\s+/g, ' ')
      .trim();
    return clean;
  }

  extractPartNumber(rawTitle, fallbackId = '1') {
    const str = String(rawTitle || '');
    const m = str.match(/(?:ch(?:apter)?\.?|eps?\.?|vol(?:ume)?\.?|part)\s*(\d+(?:\.\d+)?)/i)
      || str.match(/(\d+)-genme/i)
      || str.match(/\s(\d{1,3})\s*(?:\[|\(|$)/);
    return m ? m[1] : String(fallbackId);
  }

  extractGalleryId(slugOrUrl) {
    if (!slugOrUrl) return '';
    const str = String(slugOrUrl).trim();
    const m = str.match(/(\d+)/);
    return m ? m[1] : str;
  }

  mapListItem(item) {
    const id = String(item.id || '');
    const title = item.english_title || item.japanese_title || (item.title && (item.title.pretty || item.title.english || item.title.japanese)) || `Gallery #${id}`;
    const thumbRel = typeof item.thumbnail === 'string' ? item.thumbnail : (item.thumbnail?.path || item.cover?.path || '');
    const numPages = item.num_pages || 0;
    return {
      title,
      slug: id,
      url: `${this.baseUrl}/g/${id}/`,
      poster: this.buildThumbUrl(thumbRel),
      latestChapter: numPages ? `${numPages} Hal` : 'Gallery',
      type: 'Doujinshi',
      rating: item.num_favorites ? `♥ ${item.num_favorites}` : '18+',
      source: 'nhentai'
    };
  }

  async getHome(page = 1) {
    if (page === 1 && this.homeCache && Date.now() - this.homeCacheAt < 3 * 60 * 1000) {
      return this.homeCache;
    }
    await this.ensureCdnHosts();

    const [popRes, latestRes] = await Promise.allSettled([
      page === 1 ? this.fetchJson('/api/v2/galleries/popular') : Promise.resolve([]),
      this.fetchJson(`/api/v2/galleries?page=${Math.max(1, Number(page) || 1)}`)
    ]);

    const captchaErr = [popRes, latestRes].find(r => r.status === 'rejected' && r.reason?.captchaRequired)?.reason;
    if (captchaErr && popRes.status === 'rejected' && latestRes.status === 'rejected') {
      return {
        popular: [],
        latest: [],
        hasNext: false,
        captchaRequired: true,
        challengeUrl: this.baseUrl,
        source: 'nhentai'
      };
    }

    const popArr = popRes.status === 'fulfilled' && Array.isArray(popRes.value)
      ? popRes.value
      : (popRes.status === 'fulfilled' && Array.isArray(popRes.value?.result) ? popRes.value.result : []);
    const latestArr = latestRes.status === 'fulfilled' && Array.isArray(latestRes.value?.result)
      ? latestRes.value.result
      : [];

    const payload = {
      popular: popArr.slice(0, 15).map((g) => this.mapListItem(g)),
      latest: latestArr.map((g) => this.mapListItem(g)),
      hasNext: latestArr.length >= 20,
      source: 'nhentai'
    };

    if (page === 1 && (payload.popular.length > 0 || payload.latest.length > 0)) {
      this.homeCache = payload;
      this.homeCacheAt = Date.now();
    }
    return payload;
  }

  async search(query, page = 1) {
    const clean = String(query || '').trim();
    if (!clean) return { items: [], hasNext: false, source: 'nhentai' };
    await this.ensureCdnHosts();

    // Kode nuklir / ID galeri numerik langsung
    if (/^\d{4,7}$/.test(clean) && Number(page) === 1) {
      try {
        const direct = await this.fetchJson(`/api/v2/galleries/${clean}`);
        if (direct && direct.id) {
          return {
            items: [this.mapListItem(direct)],
            hasNext: false,
            source: 'nhentai'
          };
        }
      } catch (_) {}
    }

    try {
      const data = await this.fetchJson(`/api/v2/search?query=${encodeURIComponent(clean)}&page=${Math.max(1, Number(page) || 1)}`);
      const arr = Array.isArray(data?.result) ? data.result : [];
      return {
        items: arr.map((g) => this.mapListItem(g)),
        hasNext: Number(page) < Number(data?.num_pages || 1),
        source: 'nhentai'
      };
    } catch (err) {
      if (err.captchaRequired) {
        return {
          items: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: `${this.baseUrl}/search/?q=${encodeURIComponent(clean)}`,
          source: 'nhentai'
        };
      }
      throw err;
    }
  }

  async getDetail(slugOrUrl) {
    const id = this.extractGalleryId(slugOrUrl);
    if (!id) throw new Error('ID Galeri NHentai tidak valid');

    const cached = this.detailCache.get(id);
    if (cached && Date.now() - cached.ts < 10 * 60 * 1000) {
      return cached.data;
    }

    await this.ensureCdnHosts();
    let g;
    try {
      g = await this.fetchJson(`/api/v2/galleries/${encodeURIComponent(id)}`);
    } catch (err) {
      if (err.captchaRequired) {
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
          captchaRequired: true,
          challengeUrl: `${this.baseUrl}/g/${id}/`,
          source: 'nhentai'
        };
      }
      throw err;
    }

    const tags = Array.isArray(g.tags) ? g.tags : [];
    const artists = tags.filter(t => t.type === 'artist').map(t => t.name);
    const languages = tags.filter(t => t.type === 'language' && t.name !== 'translated').map(t => t.name);
    const genres = tags.filter(t => t.type === 'tag' || t.type === 'parody').slice(0, 8).map(t => t.name);
    const numPages = g.num_pages || (Array.isArray(g.pages) ? g.pages.length : 0);
    const mainTitle = g.title?.pretty || g.title?.english || g.title?.japanese || `Gallery #${id}`;
    const baseSeriesTitle = this.extractSeriesBaseTitle(mainTitle);

    // Kumpulkan seluruh chapter/volume seri yang sama (bila doujin diunggah per chapter/volume)
    const chapters = [
      {
        title: `${mainTitle} (${numPages} Hal)`,
        number: this.extractPartNumber(mainTitle, '1'),
        url: `nhentai://gallery/${id}`,
        _idNum: Number(id) || 0,
        releaseDate: languages.join(', ') || `${numPages} hal`
      }
    ];

    if (baseSeriesTitle && baseSeriesTitle.length >= 4) {
      try {
        const searchRes = await this.fetchJson(`/api/v2/search?query=${encodeURIComponent(`"${baseSeriesTitle}"`)}&page=1`);
        const matches = Array.isArray(searchRes?.result) ? searchRes.result : [];
        const normBase = baseSeriesTitle.toLowerCase();
        const artistTagIds = new Set(tags.filter(t => t.type === 'artist').map(t => t.id));
        const seenIds = new Set([id]);

        for (const sib of matches) {
          const sibId = String(sib.id || '');
          if (!sibId || seenIds.has(sibId)) continue;
          const sibTitleRaw = sib.english_title || sib.japanese_title || '';
          const sibPretty = this.extractSeriesBaseTitle(sibTitleRaw).toLowerCase();
          const hasMatchingArtist = artistTagIds.size > 0 && Array.isArray(sib.tag_ids) && sib.tag_ids.some(tid => artistTagIds.has(tid));
          const sameBase = sibPretty === normBase || sibPretty.startsWith(normBase) || normBase.startsWith(sibPretty);
          if (sameBase && (hasMatchingArtist || sibPretty === normBase)) {
            seenIds.add(sibId);
            const cleanSibTitle = sibTitleRaw.replace(/\[[^\]]*\]/g, '').replace(/\s+/g, ' ').trim() || `Gallery #${sibId}`;
            chapters.push({
              title: `${cleanSibTitle} (${sib.num_pages || '?'} Hal)`,
              number: this.extractPartNumber(cleanSibTitle, sibId),
              url: `nhentai://gallery/${sibId}`,
              _idNum: Number(sibId) || 0,
              releaseDate: `${sib.num_pages || 0} hal`
            });
          }
          if (chapters.length >= 35) break;
        }
      } catch (_) {}
    }

    // Urutkan chapter terbaru di atas, pertama di bawah (selaras BacaKomik/Doujindesu)
    chapters.sort((a, b) => {
      const na = parseFloat(a.number);
      const nb = parseFloat(b.number);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && nb !== na && Math.abs(nb - na) < 5000) {
        return nb - na;
      }
      return (b._idNum || 0) - (a._idNum || 0);
    });

    const cleanChapters = chapters.map(({ _idNum, ...rest }) => rest);

    const detail = {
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
      _rawPages: Array.isArray(g.pages) ? g.pages : [],
      source: 'nhentai'
    };

    this.detailCache.set(id, { ts: Date.now(), data: detail });
    return detail;
  }

  async getChapter(chapterUrlOrId) {
    const id = this.extractGalleryId(chapterUrlOrId);
    if (!id) throw new Error('ID Galeri NHentai tidak ditemukan');

    const detail = await this.getDetail(id);
    if (detail.captchaRequired) {
      const err = new Error('NHENTAI_CAPTCHA_REQUIRED');
      err.captchaRequired = true;
      throw err;
    }

    const rawPages = Array.isArray(detail._rawPages) ? detail._rawPages : [];
    const images = [];
    const imageFallbacks = [];

    rawPages.forEach((page, idx) => {
      const candidates = this.buildImageCandidates(page.path || '', idx);
      if (candidates.length > 0) {
        images.push(candidates[0]);
        imageFallbacks.push(candidates.slice(1));
      }
    });

    const chapterList = detail.chapters || [];
    const chIdx = chapterList.findIndex(c => String(c.url).endsWith(`/${id}`));
    const nextChapterUrl = chIdx > 0 ? chapterList[chIdx - 1].url : '';
    const prevChapterUrl = chIdx !== -1 && chIdx < chapterList.length - 1 ? chapterList[chIdx + 1].url : '';

    return {
      title: detail.title,
      number: this.extractPartNumber(detail.title, '1'),
      comicTitle: detail.title,
      comicSlug: id,
      comicUrl: `${this.baseUrl}/g/${id}/`,
      images,
      imageFallbacks,
      nextChapterUrl,
      prevChapterUrl,
      chapterList,
      noReferer: true,
      source: 'nhentai'
    };
  }

  async openVerificationWindow(targetUrl = BASE_URL) {
    const { app, BrowserWindow } = require('electron');
    if (!app.isReady()) {
      await app.whenReady();
    }

    return new Promise((resolve) => {
      const win = new BrowserWindow({
        show: true,
        width: 1020,
        height: 760,
        title: 'Verifikasi NHentai',
        autoHideMenuBar: true,
        webPreferences: {
          partition: 'persist:nhentai',
          contextIsolation: true,
          nodeIntegration: false
        }
      });

      win.loadURL(targetUrl || BASE_URL).catch(() => {});

      let finished = false;
      const done = (verified) => {
        if (finished) return;
        finished = true;
        clearInterval(pollTimer);
        if (!win.isDestroyed()) {
          try { win.close(); } catch (_) {}
        }
        resolve({ verified });
      };

      win.once('closed', () => done(true));

      const pollTimer = setInterval(async () => {
        if (win.isDestroyed()) return done(false);
        try {
          const ok = await win.webContents.executeJavaScript(`
            !document.title.includes('Just a moment') &&
            !document.body.innerText.includes('Attention Required') &&
            Boolean(document.querySelector('.gallery, #content, #thumbnail-container'))
          `);
          if (ok) done(true);
        } catch (_) {}
      }, 1500);
    });
  }
}

module.exports = new NhentaiService();
