/**
 * BacaKomik Scraper & Parser Service
 * Mengambil dan mem-parsing data komik (Manga, Manhwa, Manhua),
 * chapter list, dan webtoon image reader dari bacakomik.my
 */

const { smartFetch } = require('./dohResolver');

const BASE_URL = 'https://bacakomik.my';

const DEFAULT_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
  'Accept-Language': 'id,en-US;q=0.9,en;q=0.8',
  'Referer': BASE_URL
};

class BacaKomikService {
  constructor() {
    this.baseUrl = BASE_URL;
  }

  /**
   * Helper request HTTP dengan timeout aman & fallback DoH 1.1.1.1
   */
  async fetchHtml(url) {
    const fullUrl = url.startsWith('http') ? url : `${this.baseUrl}${url.startsWith('/') ? '' : '/'}${url}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 18000);

    try {
      const res = await smartFetch(fullUrl, {
        headers: DEFAULT_HEADERS,
        signal: controller.signal,
        timeoutMs: 18000
      });

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: Gagal memuat data dari BacaKomik (${fullUrl})`);
      }

      return await res.text();
    } finally {
      clearTimeout(timeout);
    }
  }

  /**
   * Ekstrak slug bersih dari URL
   */
  extractSlug(url) {
    if (!url) return '';
    const clean = url.replace(this.baseUrl, '').replace(/\/+$/, '');
    const parts = clean.split('/').filter(Boolean);
    return parts[parts.length - 1] || '';
  }

  /**
   * Bersihkan teks dari tag HTML dan whitespace berlebih
   */
  cleanText(str) {
    if (!str) return '';
    return str.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /**
   * Parsing item animepost dari HTML
   */
  parsePostItem(block) {
    const linkMatch = block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i) ||
                      block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
    if (!linkMatch) return null;

    const url = linkMatch[1];
    let title = linkMatch[2] ? linkMatch[2].replace(/^Komik\s+/i, '').trim() : '';

    const h4Match = block.match(/<h4>([^<]+)<\/h4>/i);
    if (h4Match && h4Match[1]) {
      title = h4Match[1].trim();
    }

    // Ekstrak poster image
    let poster = '';
    const lazySrcMatch = block.match(/data-lazy-src=["']([^"']+)["']/i) ||
                         block.match(/data-src=["']([^"']+)["']/i) ||
                         block.match(/src=["']([^"']+)["']/i);
    if (lazySrcMatch && !lazySrcMatch[1].startsWith('data:')) {
      poster = lazySrcMatch[1];
    } else {
      const noscriptMatch = block.match(/<noscript>[\s\S]*?src=["']([^"']+)["'][\s\S]*?<\/noscript>/i);
      if (noscriptMatch) poster = noscriptMatch[1];
    }

    // Ekstrak tipe komik (Manga, Manhwa, Manhua)
    let type = 'Manga';
    const typeMatch = block.match(/typeflag\s+([^"'\s>]+)/i);
    if (typeMatch && typeMatch[1]) {
      type = typeMatch[1].trim();
    }

    // Ekstrak chapter terakhir & tanggal
    let latestChapter = '';
    let chapterUrl = '';
    const lschMatch = block.match(/<div class="lsch">[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (lschMatch) {
      chapterUrl = lschMatch[1];
      latestChapter = this.cleanText(lschMatch[2]);
    }

    let updatedAt = '';
    const dateMatch = block.match(/<span class="datech">([\s\S]*?)<\/span>/i);
    if (dateMatch) {
      updatedAt = this.cleanText(dateMatch[1]);
    }

    return {
      title,
      url,
      slug: this.extractSlug(url),
      poster,
      type,
      latestChapter,
      chapterUrl,
      updatedAt,
      source: 'bacakomik'
    };
  }

  /**
   * Mengambil Katalog Beranda (Populer & Update Terbaru)
   */
  async getHome() {
    const html = await this.fetchHtml('/');

    const popular = [];
    const latest = [];

    // 1. Ekstrak Populer / Hot Manga (biasanya di bagian slider atau hot-ch / bixbox atas)
    const hotSectionMatch = html.match(/<div[^>]*class=["'][^"']*(?:hot-ch|slider|bixbox)[^"']*["'][\s\S]*?<\/div>\s*<\/div>/i);
    if (hotSectionMatch) {
      const hotBlocks = [...hotSectionMatch[0].matchAll(/<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi)];
      for (const m of hotBlocks) {
        const item = this.parsePostItem(m[1]);
        if (item && !popular.some(p => p.url === item.url)) {
          popular.push(item);
        }
      }
    }

    // 2. Ekstrak Seluruh Item Terbaru dari Homepage
    const allPostBlocks = [...html.matchAll(/<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi)];
    for (const m of allPostBlocks) {
      const item = this.parsePostItem(m[1]);
      if (item && !latest.some(l => l.url === item.url)) {
        latest.push(item);
      }
    }

    // Jika popular kosong dari selector hot, ambil 10 item teratas sebagai highlight
    if (popular.length === 0 && latest.length > 0) {
      popular.push(...latest.slice(0, 10));
    }

    return {
      popular: popular.slice(0, 15),
      latest: latest.slice(0, 40)
    };
  }

  /**
   * Mengambil Daftar Komik dengan Filter (Type, Genre, Page)
   */
  async getList({ type = '', genre = '', status = '', page = 1 } = {}) {
    const params = new URLSearchParams();
    if (type) params.set('type', type);
    if (status) params.set('status', status);
    if (genre) params.append('genre[]', genre);

    const queryString = params.toString() ? `?${params.toString()}` : '';
    const path = page > 1 ? `/daftar-komik/page/${page}/${queryString}` : `/daftar-komik/${queryString}`;

    const html = await this.fetchHtml(path);
    const items = [];

    const blocks = [...html.matchAll(/<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi)];
    for (const m of blocks) {
      const item = this.parsePostItem(m[1]);
      if (item) items.push(item);
    }

    // Cek tombol Next / Pagination
    const hasNext = html.includes(`page/${page + 1}/`) || html.includes('class="next page-numbers"');

    return {
      items,
      page,
      hasNext
    };
  }

  /**
   * Pencarian Komik
   */
  async search(query, page = 1) {
    if (!query || !query.trim()) return { items: [], page: 1, hasNext: false };

    const encoded = encodeURIComponent(query.trim());
    const path = page > 1 ? `/page/${page}/?s=${encoded}` : `/?s=${encoded}`;

    const html = await this.fetchHtml(path);
    const items = [];

    const blocks = [...html.matchAll(/<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi)];
    for (const m of blocks) {
      const item = this.parsePostItem(m[1]);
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
   * Mengambil Detail Komik dan Seluruh Daftar Chapter
   */
  async getDetail(slugOrUrl) {
    const url = slugOrUrl.startsWith('http') ? slugOrUrl : `/komik/${slugOrUrl}/`;
    const html = await this.fetchHtml(url);

    // 1. Title
    let title = '';
    const h1Match = html.match(/<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) {
      title = this.cleanText(h1Match[1]).replace(/^Komik\s+/i, '');
    }

    // 2. Poster
    let poster = '';
    const thumbMatch = html.match(/<div class=["']thumb["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"'>]+)["']/i);
    if (thumbMatch && !thumbMatch[1].startsWith('data:')) {
      poster = thumbMatch[1];
    } else {
      const lazyThumb = html.match(/<div class=["']thumb["'][^>]*>[\s\S]*?data-lazy-src=["']([^"'>]+)["']/i);
      if (lazyThumb) poster = lazyThumb[1];
    }

    // 3. Sinopsis
    let synopsis = '';
    const descMatch = html.match(/<div class=["']entry-content entry-content-single["'][^>]*>([\s\S]*?)<\/div>/i);
    if (descMatch) {
      synopsis = this.cleanText(descMatch[1]);
    }

    // 4. Metadata: Type, Status, Author, Rating
    let type = 'Manga';
    let status = 'Ongoing';
    let author = '-';
    let rating = '7.5';

    const infoMatch = html.match(/<div class=["']spe["'][^>]*>([\s\S]*?)<\/div>/i);
    if (infoMatch) {
      const infoText = infoMatch[1];
      const typeFind = infoText.match(/<b>Tipe:<\/b>\s*([^<]+)/i) || infoText.match(/<span><b>Jenis Komik:<\/b>\s*([^<]+)/i);
      if (typeFind) type = typeFind[1].trim();

      const statusFind = infoText.match(/<b>Status:<\/b>\s*([^<]+)/i);
      if (statusFind) status = statusFind[1].trim();

      const authorFind = infoText.match(/<b>Pengarang:<\/b>\s*([^<]+)/i) || infoText.match(/<b>Author:<\/b>\s*([^<]+)/i);
      if (authorFind) author = authorFind[1].trim();
    }

    const ratingMatch = html.match(/<span[^>]*itemprop=["']ratingValue["'][^>]*>([^<]+)<\/span>/i) ||
                        html.match(/<div class=["']rating["'][^>]*>[\s\S]*?<b>([^<]+)<\/b>/i);
    if (ratingMatch) rating = ratingMatch[1].trim();

    // 5. Genres
    const genres = [];
    const genreMatches = [...html.matchAll(/<a href=["']https:\/\/bacakomik\.my\/genres\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi)];
    for (const g of genreMatches) {
      const gName = this.cleanText(g[1]);
      if (gName && !genres.includes(gName)) {
        genres.push(gName);
      }
    }

    // 6. Daftar Chapter Lengkap
    // Di bacakomik.my:
    // <span class="lchx"><a href="https://bacakomik.my/ticket-hero-chapter-354/">Chapter <chapter> 354 </chapter></a></span>
    // <span class="dt"><a href="...">4 hari yang lalu</a></span>
    const chapters = [];
    const chapterRows = [...html.matchAll(/<li[^>]*>[\s\S]*?<span class=["']lchx["']>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/li>/gi)];

    for (const row of chapterRows) {
      const chapUrl = row[1];
      const rawTitle = this.cleanText(row[2]);

      // Ambil tanggal jika ada
      let releaseDate = '';
      const dateMatch = row[0].match(/<span class=["']dt["']>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i);
      if (dateMatch) {
        releaseDate = this.cleanText(dateMatch[1]);
      }

      // Ekstrak angka nomor chapter
      let num = '';
      const numMatch = rawTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) || chapUrl.match(/chapter-(\d+(?:\.\d+)?)/i);
      if (numMatch) {
        num = numMatch[1];
      }

      if (chapUrl && !chapters.some(c => c.url === chapUrl)) {
        chapters.push({
          number: num || String(chapters.length + 1),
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
      type,
      status,
      author,
      rating,
      genres,
      chaptersCount: chapters.length,
      chapters,
      source: 'bacakomik'
    };
  }

  /**
   * Mengambil Seluruh Gambar Halaman Chapter Komik (Webtoon Reader Mode)
   */
  async getChapter(slugOrUrl) {
    const url = slugOrUrl.startsWith('http') ? slugOrUrl : `/${slugOrUrl}/`;
    const html = await this.fetchHtml(url);

    // 1. Judul Chapter & Judul Komik
    let chapterTitle = '';
    const h1Match = html.match(/<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i);
    if (h1Match) {
      chapterTitle = this.cleanText(h1Match[1]);
    }

    // Ekstrak nomor chapter
    let chapterNum = '';
    const numMatch = chapterTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) || url.match(/chapter-(\d+(?:\.\d+)?)/i);
    if (numMatch) {
      chapterNum = numMatch[1];
    }

    // Ekstrak parent comic slug & title jika ada link kembali
    let comicTitle = '';
    let comicUrl = '';
    const allSeriesMatch = html.match(/<a[^>]*href=["'](https:\/\/bacakomik\.my\/komik\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (allSeriesMatch) {
      comicUrl = allSeriesMatch[1];
      comicTitle = this.cleanText(allSeriesMatch[2]);
    }

    // 2. Ekstrak Gambar Pembaca Komik
    // Scope ke kontainer reader utama agar gambar thumbnail sidebar/rekomendasi tidak ikut terbawa,
    // lalu prioritaskan data-lazy-src / data-src / data-original sebelum src (mengatasi placeholder SVG)
    const images = [];
    const seenUrls = new Set();

    let readerScope = html;
    const readerStartMatch = html.match(/<div[^>]+id=["'](?:anjay_ini_id_kh|chimg-auh|readerarea)["'][^>]*>/i);
    if (readerStartMatch) {
      const startIdx = readerStartMatch.index;
      const tail = html.slice(startIdx);
      const endMatch = tail.match(/<div[^>]+class=["'][^"']*(?:nextprev|navig|chapter-nav|chapter_nav|social|komentar|comments|baca-juga|related)[^"']*["']/i) ||
                       tail.match(/<\/article>/i);
      readerScope = endMatch ? tail.slice(0, endMatch.index) : tail.slice(0, 120000);
    }

    const imgTags = [...readerScope.matchAll(/<img\b[^>]*>/gi)];
    const extractAttr = (tag, attrName) => {
      const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i');
      const match = tag.match(re);
      return match ? (match[1] || match[2] || '').replace(/&amp;/g, '&').trim() : '';
    };

    for (const tagMatch of imgTags) {
      const tag = tagMatch[0];
      const candidates = [
        extractAttr(tag, 'data-lazy-src'),
        extractAttr(tag, 'data-src'),
        extractAttr(tag, 'data-original'),
        extractAttr(tag, 'data-cfsrc'),
        extractAttr(tag, 'src')
      ];

      let src = candidates.find(c => c && !c.startsWith('data:') && !c.includes('blank.') && !c.includes('loading.')) || '';
      if (!src) continue;
      if (src.startsWith('//')) src = 'https:' + src;

      // Filter gambar yang bukan komik (banner iklan, logo bacakomik, tracker gif, thumbnail wp resize, dll)
      if (
        src.startsWith('data:') ||
        src.includes('Ikon-HD-Bacakomik') ||
        src.includes('logo') ||
        src.includes('banner') ||
        src.includes('.gif') ||
        src.includes('wp-content/themes') ||
        src.includes('avatar') ||
        src.includes('iklan') ||
        /resize=146,208/i.test(src)
      ) {
        continue;
      }

      // Pastikan gambar unik
      if (!seenUrls.has(src)) {
        seenUrls.add(src);
        images.push(src);
      }
    }

    // 3. Ekstrak Navigasi Next & Prev Chapter
    let nextChapterUrl = '';
    let prevChapterUrl = '';

    const nextMatch = html.match(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>/i) ||
                      html.match(/<a[^>]+class=["'][^"']*nextchap[^"']*["'][^>]*href=["']([^"']+)["']/i);
    if (nextMatch) nextChapterUrl = nextMatch[1];

    const prevMatch = html.match(/<a[^>]+href=["']([^"']+)["'][^>]*rel=["']prev["'][^>]*>/i) ||
                      html.match(/<a[^>]+class=["'][^"']*prevchap[^"']*["'][^>]*href=["']([^"']+)["']/i);
    if (prevMatch) prevChapterUrl = prevMatch[1];

    // Ekstrak dropdown pilihan chapter jika tersedia
    const selectOptions = [];
    const selectMatches = [...html.matchAll(/<option[^>]+value=["']([^"']+)["'][^>]*>([\s\S]*?)<\/option>/gi)];
    for (const opt of selectMatches) {
      const optVal = opt[1];
      const optText = this.cleanText(opt[2]);
      if (optVal && optVal.includes('chapter')) {
        selectOptions.push({ url: optVal, title: optText });
      }
    }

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
      chapterList: selectOptions,
      source: 'bacakomik'
    };
  }
}

module.exports = new BacaKomikService();
