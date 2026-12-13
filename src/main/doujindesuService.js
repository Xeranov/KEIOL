/**
 * doujindesu.xxx / doujindesu.tv / doujin.desu.xxx 18+ Comic Scraper & Bridge Service
 * Menggunakan Electron BrowserWindow session ('persist:doujindesu') untuk API SPA /api/manga & /api/chapters,
 * mendekripsi payload _enc_resp_, dengan deteksi Cloudflare jujur & jendela verifikasi interaktif jika diperlukan.
 */

const BASE_URL = 'https://doujin.desu.xxx';
const MIRROR_HOSTS = ['doujin.desu.xxx', 'doujindesu.xxx', 'doujindesu.tv'];
const APP_SECRET = 'dfdf72051dbfdc7d76889ebd31324e74';
const ENC_SALT = 'doujindesu-scrapers-cannot-read-this-super-secret-salt-2026-v2';
const ENC_EPOCH_MS = 3600000;

class DoujindesuService {
  constructor() {
    this.baseUrl = BASE_URL;
    this.activeOrigin = BASE_URL;
    this.bridgeWindow = null;
    this.bridgeInitPromise = null;
    this.homeCache = null;
    this.homeCacheAt = 0;
    this.detailCache = new Map();
    this.chapterCache = new Map();
  }

  _deriveHourKey(bucket) {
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

  decryptPayload(encHex) {
    if (!encHex || typeof encHex !== 'string') return null;
    const bucket = Math.floor(Date.now() / ENC_EPOCH_MS);
    const keys = [
      this._deriveHourKey(bucket),
      this._deriveHourKey(bucket - 1),
      this._deriveHourKey(bucket + 1)
    ];

    const bytes = [];
    for (let x = 0; x < encHex.length; x += 2) {
      const pair = encHex.substring(x, x + 2);
      if (!pair) break;
      bytes.push(parseInt(pair, 16));
    }

    for (const key of keys) {
      try {
        const chars = [];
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

  _isKnownOrigin(urlStr) {
    if (!urlStr) return false;
    try {
      const host = new URL(urlStr).hostname.toLowerCase();
      return MIRROR_HOSTS.some(h => host === h || host.endsWith('.' + h));
    } catch (_) {
      return false;
    }
  }

  resolveUrl(urlOrPath) {
    if (!urlOrPath) return '';
    const str = String(urlOrPath).trim();
    const targetOrigin = this.activeOrigin || this.baseUrl;
    if (/^https?:\/\//i.test(str)) {
      try {
        const u = new URL(str);
        if (this._isKnownOrigin(str)) {
          return `${targetOrigin}${u.pathname}${u.search}`;
        }
        return u.href;
      } catch (_) {
        return str;
      }
    }
    return `${targetOrigin}${str.startsWith('/') ? '' : '/'}${str}`;
  }

  extractSlug(slugOrUrl) {
    if (!slugOrUrl) return '';
    const clean = String(slugOrUrl).trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
    const m = clean.match(/\/manga\/([^/]+)/i);
    if (m) return m[1];
    const parts = clean.split('/').filter(Boolean);
    return parts.pop() || clean;
  }

  extractChapterId(chapterUrlOrId) {
    if (!chapterUrlOrId) return '';
    const str = String(chapterUrlOrId).trim().split('?')[0].split('#')[0].replace(/\/+$/, '');
    const m = str.match(/\/(?:chapters?|read)\/([^/]+)/i);
    if (m) return m[1];
    const parts = str.split('/').filter(Boolean);
    return parts.pop() || str;
  }

  mapListItem(item) {
    if (!item) return null;
    const slug = item.slug || String(item.id || '');
    const typeRaw = String(item.type || 'Doujinshi').trim();
    const type = typeRaw ? (typeRaw.charAt(0).toUpperCase() + typeRaw.slice(1).toLowerCase()) : 'Doujinshi';
    let latestEp = '';
    if (Array.isArray(item.chapters) && item.chapters.length > 0) {
      const valid = item.chapters.filter(c => c && c.is_honeypot !== true);
      if (valid.length > 0) {
        const maxNum = Math.max(...valid.map(c => Number(c.chapter_number) || 0));
        if (maxNum > 0) latestEp = `Ch. ${maxNum}`;
      }
    } else if (item.chapter_count || item._count?.chapters) {
      latestEp = `${item.chapter_count || item._count.chapters} Ch`;
    } else if (item.latest_chapter || item.last_chapter) {
      latestEp = `Ch. ${item.latest_chapter || item.last_chapter}`;
    }

    const origin = this.activeOrigin || this.baseUrl;
    return {
      title: item.title || slug,
      slug,
      url: `${origin}/manga/${slug}`,
      poster: item.cover_url || item.cover || item.thumbnail || '',
      latestChapter: latestEp || type,
      type,
      rating: item.rating ? `★ ${item.rating}` : '18+',
      source: 'doujindesu'
    };
  }

  async ensureBridge() {
    if (this.bridgeWindow && !this.bridgeWindow.isDestroyed()) {
      const urlOk = this.bridgeWindow.webContents.getURL();
      if (this._isKnownOrigin(urlOk)) {
        try { this.activeOrigin = new URL(urlOk).origin; } catch (_) {}
        return this.bridgeWindow;
      }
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
        try { this.bridgeWindow.destroy(); } catch (_) {}
      }

      const win = new BrowserWindow({
        show: false,
        width: 1100,
        height: 760,
        title: 'Doujindesu Verification',
        autoHideMenuBar: true,
        webPreferences: {
          partition: 'persist:doujindesu',
          contextIsolation: true,
          nodeIntegration: false,
          backgroundThrottling: false
        }
      });

      this.bridgeWindow = win;
      win.on('closed', () => {
        if (this.bridgeWindow === win) {
          this.bridgeWindow = null;
        }
      });

      await win.loadURL(this.activeOrigin || this.baseUrl);
      await new Promise(r => setTimeout(r, 900));
      const finalUrl = win.webContents.getURL();
      if (this._isKnownOrigin(finalUrl)) {
        try { this.activeOrigin = new URL(finalUrl).origin; } catch (_) {}
      }
      return win;
    })().finally(() => {
      this.bridgeInitPromise = null;
    });

    return this.bridgeInitPromise;
  }

  async bridgeFetchJson(apiPath) {
    const win = await this.ensureBridge();
    const res = await win.webContents.executeJavaScript(`(async () => {
      const title = document.title || '';
      const bodyText = document.body ? document.body.innerText.slice(0, 600) : '';
      if (title.includes('Just a moment') || title.includes('Attention Required') || bodyText.includes('Attention Required')) {
        return { captchaRequired: true, status: 403 };
      }
      try {
        const resp = await fetch(${JSON.stringify(apiPath)}, {
          credentials: 'include',
          headers: {
            'Accept': 'application/json, text/plain, */*',
            'X-App-Secret': ${JSON.stringify(APP_SECRET)},
            'x-app-secret': ${JSON.stringify(APP_SECRET)}
          }
        });
        const text = await resp.text();
        if (resp.status === 403 || text.includes('Attention Required') || text.includes('Just a moment') || text.includes('cf-turnstile')) {
          return { captchaRequired: true, status: 403 };
        }
        if (!resp.ok) {
          return { error: 'HTTP ' + resp.status, status: resp.status };
        }
        return { ok: true, data: JSON.parse(text) };
      } catch (err) {
        return { error: err.message || 'Fetch error' };
      }
    })()`);

    if (res?.captchaRequired) {
      const err = new Error('DOUJINDESU_CAPTCHA_REQUIRED');
      err.captchaRequired = true;
      err.challengeUrl = this.activeOrigin || this.baseUrl;
      throw err;
    }
    if (!res?.ok) {
      throw new Error(res?.error || 'Gagal mengambil data Doujindesu');
    }

    let payload = res.data;
    if (payload && typeof payload === 'object' && typeof payload._enc_resp_ === 'string') {
      const decrypted = this.decryptPayload(payload._enc_resp_);
      if (!decrypted) {
        throw new Error('Gagal mendekripsi payload API Doujindesu');
      }
      payload = decrypted;
    }
    return payload;
  }

  async getHome(page = 1) {
    if (page === 1 && this.homeCache && Date.now() - this.homeCacheAt < 3 * 60 * 1000) {
      return this.homeCache;
    }

    const offset = (Math.max(1, Number(page) || 1) - 1) * 24;
    try {
      const [popData, latestData] = await Promise.all([
        page === 1
          ? this.bridgeFetchJson('/api/manga?limit=12&orderBy=m.rating%20DESC').catch(e => { if (e.captchaRequired) throw e; return []; })
          : Promise.resolve([]),
        this.bridgeFetchJson(`/api/manga?limit=24&sort=latest_chapter&offset=${offset}`)
      ]);

      const popArr = Array.isArray(popData) ? popData : (popData?.data || []);
      const latestArr = Array.isArray(latestData) ? latestData : (latestData?.data || []);

      const payload = {
        popular: popArr.map(i => this.mapListItem(i)).filter(Boolean),
        latest: latestArr.map(i => this.mapListItem(i)).filter(Boolean),
        hasNext: latestArr.length >= 24,
        source: 'doujindesu'
      };

      if (page === 1 && (payload.popular.length > 0 || payload.latest.length > 0)) {
        this.homeCache = payload;
        this.homeCacheAt = Date.now();
      }
      return payload;
    } catch (err) {
      if (err.captchaRequired) {
        return {
          popular: [],
          latest: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: this.activeOrigin || this.baseUrl,
          source: 'doujindesu'
        };
      }
      throw err;
    }
  }

  async search(query, page = 1) {
    const clean = String(query || '').trim();
    if (!clean) return { items: [], hasNext: false, source: 'doujindesu' };
    const offset = (Math.max(1, Number(page) || 1) - 1) * 24;

    try {
      const list = await this.bridgeFetchJson(`/api/manga?search=${encodeURIComponent(clean)}&limit=24&offset=${offset}`);
      const arr = Array.isArray(list) ? list : (list?.data || []);
      return {
        items: arr.map(i => this.mapListItem(i)).filter(Boolean),
        hasNext: arr.length >= 24,
        source: 'doujindesu'
      };
    } catch (err) {
      if (err.captchaRequired) {
        return {
          items: [],
          hasNext: false,
          captchaRequired: true,
          challengeUrl: this.activeOrigin || this.baseUrl,
          source: 'doujindesu'
        };
      }
      throw err;
    }
  }

  async getDetail(slugOrUrl) {
    const slug = this.extractSlug(slugOrUrl);
    if (!slug) throw new Error('Slug komik Doujindesu tidak valid');

    const cached = this.detailCache.get(slug);
    if (cached && Date.now() - cached.ts < 8 * 60 * 1000) {
      return cached.data;
    }

    const origin = this.activeOrigin || this.baseUrl;
    let raw;
    try {
      raw = await this.bridgeFetchJson(`/api/manga/${encodeURIComponent(slug)}`);
    } catch (err) {
      if (err.captchaRequired) {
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
          captchaRequired: true,
          challengeUrl: `${origin}/manga/${slug}`,
          source: 'doujindesu'
        };
      }
      throw err;
    }

    const chaptersRaw = Array.isArray(raw?.chapters)
      ? raw.chapters.filter(c => c && c.is_honeypot !== true)
      : [];
    const sortedChapters = [...chaptersRaw].sort((a, b) => (Number(b.chapter_number) || 0) - (Number(a.chapter_number) || 0));

    const genres = [];
    if (typeof raw?.terms === 'string' && raw.terms) {
      raw.terms.split(',').forEach((part) => {
        const name = part.split(':')[0]?.trim();
        if (name && !genres.includes(name)) genres.push(name);
      });
    } else if (typeof raw?.term_list === 'string' && raw.term_list) {
      raw.term_list.split('|').forEach((part) => {
        const name = part.split(':')[0]?.trim();
        if (name && !genres.includes(name)) genres.push(name);
      });
    } else if (Array.isArray(raw?.genres)) {
      raw.genres.forEach(g => {
        const name = typeof g === 'string' ? g : (g?.name || '');
        if (name) genres.push(name);
      });
    }

    const detail = {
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
      chapters: sortedChapters.map((c) => {
        const chNum = c.chapter_number !== undefined && c.chapter_number !== null ? String(c.chapter_number) : '';
        return {
          title: c.title || (chNum ? `Chapter ${chNum}` : `Chapter ${c.id}`),
          number: chNum || String(c.id),
          url: `${origin}/chapters/${c.id}`,
          releaseDate: c.created_at ? String(c.created_at).slice(0, 10) : ''
        };
      }),
      source: 'doujindesu'
    };

    this.detailCache.set(slug, { ts: Date.now(), data: detail });
    return detail;
  }

  async getChapter(chapterUrlOrId) {
    const chId = this.extractChapterId(chapterUrlOrId);
    if (!chId) throw new Error('ID Chapter Doujindesu tidak ditemukan');

    const cached = this.chapterCache.get(chId);
    if (cached && Date.now() - cached.ts < 8 * 60 * 1000) {
      return cached.data;
    }

    const data = await this.bridgeFetchJson(`/api/chapters/${encodeURIComponent(chId)}`);
    const rawList = Array.isArray(data?.content_urls)
      ? data.content_urls
      : (Array.isArray(data?.images) ? data.images : []);
    const images = rawList.map(u => String(u || '').trim()).filter(u => /^https?:\/\//i.test(u));

    let nextChapterUrl = '';
    let prevChapterUrl = '';
    let comicTitle = data?.manga_title || '';
    let chapterList = [];
    const mangaSlug = data?.manga_slug || '';
    const origin = this.activeOrigin || this.baseUrl;

    if (mangaSlug) {
      try {
        const detail = await this.getDetail(mangaSlug);
        comicTitle = detail.title || comicTitle;
        chapterList = detail.chapters || [];
        const idx = chapterList.findIndex(c => String(c.url).endsWith(`/${chId}`));
        if (idx !== -1) {
          if (idx > 0) nextChapterUrl = chapterList[idx - 1].url;
          if (idx < chapterList.length - 1) prevChapterUrl = chapterList[idx + 1].url;
        }
      } catch (_) {}
    }

    const result = {
      title: data?.title || (data?.chapter_number ? `Chapter ${data.chapter_number}` : `Chapter ${chId}`),
      number: String(data?.chapter_number || chId),
      comicTitle: comicTitle || 'Doujindesu',
      comicSlug: mangaSlug,
      comicUrl: mangaSlug ? `${origin}/manga/${mangaSlug}` : '',
      images,
      nextChapterUrl,
      prevChapterUrl,
      chapterList,
      source: 'doujindesu'
    };

    this.chapterCache.set(chId, { ts: Date.now(), data: result });
    return result;
  }

  async openVerificationWindow(targetUrl = BASE_URL) {
    const win = await this.ensureBridge();
    if (!win || win.isDestroyed()) return { verified: false };

    const navTarget = this.resolveUrl(targetUrl || this.activeOrigin || BASE_URL);
    try {
      await win.loadURL(navTarget);
    } catch (_) {}

    win.show();
    win.focus();

    return new Promise((resolve) => {
      let finished = false;
      const done = (verified) => {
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
        if (win.isDestroyed()) return done(false);
        try {
          const ok = await win.webContents.executeJavaScript(`(async () => {
            const title = document.title || '';
            if (title.includes('Just a moment') || title.includes('Attention Required')) return false;
            try {
              const r = await fetch('/api/manga?limit=1', {
                credentials: 'include',
                headers: { 'X-App-Secret': ${JSON.stringify(APP_SECRET)} }
              });
              if (!r.ok) return false;
              const j = await r.json();
              return Boolean(j && (j._enc_resp_ || Array.isArray(j) || Array.isArray(j.data)));
            } catch (_) {
              return false;
            }
          })()`);
          if (ok) done(true);
        } catch (_) {}
      }, 1500);
    });
  }

  destroy() {
    this.bridgeInitPromise = null;
    if (this.bridgeWindow && !this.bridgeWindow.isDestroyed()) {
      try { this.bridgeWindow.destroy(); } catch (_) {}
    }
    this.bridgeWindow = null;
  }
}

module.exports = new DoujindesuService();
