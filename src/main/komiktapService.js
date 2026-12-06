/**
 * Komiktap Scraper & Parser Service (18+ Manhwa / Comic Source)
 * Mengambil dan mem-parsing data komik dewasa, chapter list,
 * dan webtoon images dari komiktap.info
 */

const { dohFetch } = require('./dohResolver');

const BASE_URL = 'https://komiktap.info';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
  'Referer': BASE_URL
};

class KomiktapService {
  constructor() {
    this.baseUrl = BASE_URL;
    this.useDoh = true;
  }

  async fetchHtml(url) {
    const fullUrl = url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);

    try {
      let res = null;
      if (this.useDoh) {
        try {
          res = await dohFetch(fullUrl, {
            headers: DEFAULT_HEADERS,
            signal: controller.signal,
            timeoutMs: 18000
          });
        } catch (dohErr) {
          // Fallback ke fetch standar jika resolver 1.1.1.1 gagal sementara
          res = await fetch(fullUrl, {
            headers: DEFAULT_HEADERS,
            signal: controller.signal
          });
        }
      } else {
        res = await fetch(fullUrl, {
          headers: DEFAULT_HEADERS,
          signal: controller.signal
        });
      }

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: Gagal memuat data dari Komiktap (${fullUrl})`);
      }

      return await res.text();
    } finally {
      clearTimeout(timeout);
    }
  }

  extractSlug(url) {
    if (!url) return '';
    const clean = url.replace(this.baseUrl, '').replace(/\/+$/, '');
    const parts = clean.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }

  cleanText(str) {
    if (!str) return '';
    return str.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Parse item .bsx dari tema mangareader
   */
  parseBsxItem(block) {
    const linkMatch = block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i) ||
                      block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
    if (!linkMatch) return null;

    const url = linkMatch[1];
    let title = linkMatch[2] ? linkMatch[2].trim() : '';

    const ttMatch = block.match(/<div class="tt">([\s\S]*?)<\/div>/i);
    if (ttMatch) {
      const cleaned = this.cleanText(ttMatch[1]);
      if (cleaned) title = cleaned;
    }

    // Ekstrak poster
    let poster = '';
    const imgMatch = block.match(/<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"'>]+)["']/i);
    if (imgMatch && !imgMatch[1].startsWith('data:')) {
      poster = imgMatch[1];
    }

    // Ekstrak type
    let type = 'Manhwa';
    const typeMatch = block.match(/<span class="type\s+([^"'>]+)"/i);
    if (typeMatch) {
      type = typeMatch[1].trim();
    }

    // Ekstrak latest chapter
    let latestChapter = '';
    let chapterUrl = '';
    const epMatch = block.match(/<div class="epxs">([\s\S]*?)<\/div>/i) ||
                    block.match(/<span class="epx">([\s\S]*?)<\/span>/i);
    if (epMatch) {
      latestChapter = this.cleanText(epMatch[1]);
    }

    return {
      title,
      url,
      slug: this.extractSlug(url),
      poster,
      type,
      latestChapter,
      chapterUrl,
      is18Plus: true,
      source: 'komiktap'
    };
  }

  /**
   * Mengambil Beranda Komiktap
   */
  async getHome() {
    const html = await this.fetchHtml('/');

    const popular = [];
    const latest = [];

    // Parse semua blok .bsx
    const bsxBlocks = [...html.matchAll(/<div class="bsx"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi)];
    for (const m of bsxBlocks) {
      const item = this.parseBsxItem(m[1]);
      if (item && !latest.some(l => l.url === item.url)) {
        latest.push(item);
      }
    }

    // Ambil 6 item pertama sebagai highlight/popular
    popular.push(...latest.slice(0, 8));

    return {
      popular,
      latest: latest.slice(0, 30)
    };
  }

  /**
   * Pencarian Komik Dewasa di Komiktap
   */
  async search(query, page = 1) {
    if (!query || !query.trim()) return { items: [], page: 1, hasNext: false };

    const encoded = encodeURIComponent(query.trim());
    const path = page > 1 ? `/page/${page}/?s=${encoded}` : `/?s=${encoded}`;

    const html = await this.fetchHtml(path);
    const items = [];

    const bsxBlocks = [...html.matchAll(/<div class="bsx"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi)];
    for (const m of bsxBlocks) {
      const item = this.parseBsxItem(m[1]);
      if (item && !items.some(i => i.url === item.url)) {
        items.push(item);
      }
    }

    const hasNext = html.includes(`page/${page + 1}/`) || html.includes('class="next page-numbers"');

    return {
      query,
      items,
      page,
      hasNext
    };
  }

  /**
   * Mengambil Detail Komik Komiktap
   */
  async getDetail(slugOrUrl) {
    const url = slugOrUrl.startsWith('http') ? slugOrUrl : `/manga/${slugOrUrl}/`;
    const html = await this.fetchHtml(url);

    // Title
    let title = '';
    const h1Match = html.match(/<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) title = this.cleanText(h1Match[1]);

    // Poster
    let poster = '';
    const thumbMatch = html.match(/<div class=["']thumb["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"'>]+)["']/i);
    if (thumbMatch && !thumbMatch[1].startsWith('data:')) {
      poster = thumbMatch[1];
    }

    // Sinopsis
    let synopsis = '';
    const descMatch = html.match(/<div class=["']entry-content entry-content-single["'][^>]*>([\s\S]*?)<\/div>/i);
    if (descMatch) synopsis = this.cleanText(descMatch[1]);

    // Genres
    const genres = [];
    const genreMatches = [...html.matchAll(/<a href=["']https:\/\/komiktap\.info\/genres\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)];
    for (const g of genreMatches) {
      const gName = this.cleanText(g[1]);
      if (gName && !genres.includes(gName)) {
        genres.push(gName);
      }
    }

    // Chapters
    const chapters = [];
    const chapterRows = [...html.matchAll(/<li[^>]+data-num=["']([^"']+)["'][^>]*>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>[\s\S]*?<span class=["']chapternum["']>([\s\S]*?)<\/span>/gi)];

    for (const row of chapterRows) {
      const num = row[1];
      const chapUrl = row[2];
      const rawTitle = this.cleanText(row[3]);

      let releaseDate = '';
      const dateMatch = row[0].match(/<span class=["']chapterdate["']>([\s\S]*?)<\/span>/i);
      if (dateMatch) releaseDate = this.cleanText(dateMatch[1]);

      if (chapUrl && !chapters.some(c => c.url === chapUrl)) {
        chapters.push({
          number: num,
          title: rawTitle || `Chapter ${num}`,
          url: chapUrl,
          slug: this.extractSlug(chapUrl),
          releaseDate
        });
      }
    }

    return {
      title,
      slug: this.extractSlug(url),
      url: url.startsWith('http') ? url : `${this.baseUrl}${url}`,
      poster,
      synopsis,
      type: 'Manhwa 18+',
      status: 'Ongoing',
      author: '-',
      rating: '8.0',
      genres,
      chaptersCount: chapters.length,
      chapters,
      is18Plus: true,
      source: 'komiktap'
    };
  }

  /**
   * Mengambil Gambar Pembaca Chapter Komiktap
   */
  async getChapter(slugOrUrl) {
    const url = slugOrUrl.startsWith('http') ? slugOrUrl : `/${slugOrUrl}/`;
    const html = await this.fetchHtml(url);

    // Title
    let chapterTitle = '';
    const h1Match = html.match(/<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) chapterTitle = this.cleanText(h1Match[1]);

    let chapterNum = '';
    const numMatch = chapterTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) || url.match(/chapter-(\d+(?:\.\d+)?)/i);
    if (numMatch) chapterNum = numMatch[1];

    // Ekstrak parent comic
    let comicTitle = '';
    let comicUrl = '';
    const allSeriesMatch = html.match(/<div class=["']allc["']>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (allSeriesMatch) {
      comicUrl = allSeriesMatch[1];
      comicTitle = this.cleanText(allSeriesMatch[2]);
    }

    // 1. Coba ekstrak gambar dari ts_reader.run JSON
    let images = [];
    const tsMatch = html.match(/ts_reader\.run\((\{[\s\S]*?\})\);/i);
    if (tsMatch && tsMatch[1]) {
      try {
        const payload = JSON.parse(tsMatch[1]);
        if (payload.sources && payload.sources.length > 0 && Array.isArray(payload.sources[0].images)) {
          images = payload.sources[0].images;
        }
      } catch (e) {
        console.warn('Gagal parse JSON ts_reader Komiktap:', e.message);
      }
    }

    // 2. Fallback jika ts_reader tidak tersedia: parse img dari readerarea dengan prioritas data-lazy-src / data-src
    if (images.length === 0) {
      const readerStart = html.match(/<div[^>]+id=["']readerarea["'][^>]*>/i);
      const scope = readerStart
        ? html.slice(readerStart.index, readerStart.index + 120000).split(/<div[^>]+class=["'][^"']*nextprev/i)[0]
        : html;
      const imgTags = [...scope.matchAll(/<img\b[^>]*>/gi)];
      const extractAttr = (tag, attr) => {
        const m = tag.match(new RegExp(`\\b${attr}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i'));
        return m ? (m[1] || m[2] || '').replace(/&amp;/g, '&').trim() : '';
      };
      for (const tm of imgTags) {
        const tag = tm[0];
        let src = [
          extractAttr(tag, 'data-lazy-src'),
          extractAttr(tag, 'data-src'),
          extractAttr(tag, 'data-original'),
          extractAttr(tag, 'src')
        ].find(c => c && !c.startsWith('data:')) || '';
        if (src.startsWith('//')) src = 'https:' + src;
        if (src && !src.includes('logo') && !src.includes('banner') && !images.includes(src)) {
          images.push(src);
        }
      }
    }

    // 3. Next & Prev Navigation
    let nextChapterUrl = '';
    let prevChapterUrl = '';
    const nextMatch = html.match(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>/i) ||
                      html.match(/<div class=["']nextprev["']>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*class=["']next["']/i);
    if (nextMatch) nextChapterUrl = nextMatch[1];

    const prevMatch = html.match(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["']prev["'][^>]*>/i) ||
                      html.match(/<div class=["']nextprev["']>[\s\S]*?<a[^>]+href=["']([^"']+)["'][^>]*class=["']prev["']/i);
    if (prevMatch) prevChapterUrl = prevMatch[1];

    return {
      title: chapterTitle || `Chapter ${chapterNum}`,
      number: chapterNum,
      comicTitle,
      comicUrl,
      comicSlug: comicUrl ? this.extractSlug(comicUrl) : '',
      url: url.startsWith('http') ? url : `${this.baseUrl}${url}`,
      slug: this.extractSlug(url),
      imagesCount: images.length,
      images,
      nextChapterUrl,
      prevChapterUrl,
      is18Plus: true,
      source: 'komiktap'
    };
  }
}

module.exports = new KomiktapService();
