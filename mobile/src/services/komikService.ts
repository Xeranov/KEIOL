/**
 * Perpustakaan Komik & Manga Reader Service
 * Scraper, catalog parser, chapter list extractor, and webtoon reader sheet provider
 * supporting Manga, Manhwa, and Manhua.
 */

import httpClient from "./httpClient";
import comixService from "./comixService";
import doujindesuService from "./doujindesuService";
import nhentaiService from "./nhentaiService";
import { ComicItem, ComicChapter, ComicPageData } from "../types";

export type ComicSourceId =
  | "standard"
  | "bacakomik"
  | "comix"
  | "mature"
  | "komiktap"
  | "doujindesu"
  | "nhentai";

const STANDARD_COMIC_BASE = "https://bacakomik.my";
const MATURE_COMIC_BASE = "https://komiktap.info";

class KomikService {
  private standardBase = STANDARD_COMIC_BASE;
  private matureBase = MATURE_COMIC_BASE;

  private cleanText(str: string): string {
    if (!str) return "";
    return str
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&amp;/g, "&")
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/\s+/g, " ")
      .trim();
  }

  private extractSlug(url: string, base: string): string {
    if (!url) return "";
    const clean = url.replace(base, "").replace(/\/+$/, "");
    const parts = clean.split("/").filter(Boolean);
    return parts[parts.length - 1] || "";
  }

  // -------------------------------------------------------------
  // 1. Home Catalog
  // -------------------------------------------------------------

  public async getHome(
    source: ComicSourceId = "standard",
  ): Promise<{
    popular: ComicItem[];
    latest: ComicItem[];
    hasNext?: boolean;
    captchaRequired?: boolean;
    challengeUrl?: string;
    source?: string;
  }> {
    if (source === "comix") {
      return await comixService.getHome();
    }
    if (source === "doujindesu") {
      return await doujindesuService.getHome(1);
    }
    if (source === "nhentai") {
      return await nhentaiService.getHome(1);
    }
    if (source === "mature" || source === "komiktap") {
      return await this.getMatureHome();
    }
    return await this.getStandardHome();
  }

  private async getStandardHome(): Promise<{
    popular: ComicItem[];
    latest: ComicItem[];
  }> {
    const html = await httpClient.getText(`${this.standardBase}/`, {
      headers: { Referer: this.standardBase },
    });

    const popular: ComicItem[] = [];
    const latest: ComicItem[] = [];

    const parsePostItem = (block: string): ComicItem | null => {
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      if (!linkMatch) return null;

      const url = linkMatch[1];
      let title = linkMatch[2]
        ? linkMatch[2].replace(/^Komik\s+/i, "").trim()
        : "";
      const h4Match = block.match(/<h4>([^<]+)<\/h4>/i);
      if (h4Match && h4Match[1]) title = h4Match[1].trim();

      let poster = "";
      const lazySrcMatch =
        block.match(/data-lazy-src=["']([^"']+)["']/i) ||
        block.match(/data-src=["']([^"']+)["']/i) ||
        block.match(/src=["']([^"']+)["']/i);
      if (lazySrcMatch && !lazySrcMatch[1].startsWith("data:")) {
        poster = lazySrcMatch[1];
      }

      let type = "Manga";
      const typeMatch = block.match(/typeflag\s+([^"'\s>]+)/i);
      if (typeMatch && typeMatch[1]) type = typeMatch[1].trim();

      let latestChapter = "";
      let chapterUrl = "";
      const lschMatch = block.match(
        /<div class="lsch">[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
      );
      if (lschMatch) {
        chapterUrl = lschMatch[1];
        latestChapter = this.cleanText(lschMatch[2]);
      }

      let updatedAt = "";
      const dateMatch = block.match(/<span class="datech">([\s\S]*?)<\/span>/i);
      if (dateMatch) updatedAt = this.cleanText(dateMatch[1]);

      return {
        title,
        url,
        slug: this.extractSlug(url, this.standardBase),
        poster,
        type,
        latestChapter,
        chapterUrl,
        updatedAt,
        source: "standard",
      };
    };

    const hotSectionMatch = html.match(
      /<div[^>]*class=["'][^"']*(?:hot-ch|slider|bixbox)[^"']*["'][\s\S]*?<\/div>\s*<\/div>/i,
    );
    if (hotSectionMatch) {
      const hotBlocks = [
        ...hotSectionMatch[0].matchAll(
          /<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi,
        ),
      ];
      for (const m of hotBlocks) {
        const item = parsePostItem(m[1]);
        if (item && !popular.some((p) => p.url === item.url)) {
          popular.push(item);
        }
      }
    }

    const allPostBlocks = [
      ...html.matchAll(
        /<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi,
      ),
    ];
    for (const m of allPostBlocks) {
      const item = parsePostItem(m[1]);
      if (item && !latest.some((l) => l.url === item.url)) {
        latest.push(item);
      }
    }

    if (popular.length === 0 && latest.length > 0) {
      popular.push(...latest.slice(0, 10));
    }

    return {
      popular: popular.slice(0, 15),
      latest: latest.slice(0, 40),
    };
  }

  private async getMatureHome(): Promise<{
    popular: ComicItem[];
    latest: ComicItem[];
  }> {
    const html = await httpClient.getText(`${this.matureBase}/`, {
      headers: { Referer: this.matureBase },
    });

    const latest: ComicItem[] = [];

    const bsxBlocks = [
      ...html.matchAll(/<div class="bsx"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi),
    ];
    for (const m of bsxBlocks) {
      const block = m[1];
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      if (!linkMatch) continue;

      const url = linkMatch[1];
      let title = linkMatch[2] ? linkMatch[2].trim() : "";
      const ttMatch = block.match(/<div class="tt">([\s\S]*?)<\/div>/i);
      if (ttMatch) {
        const cleaned = this.cleanText(ttMatch[1]);
        if (cleaned) title = cleaned;
      }

      let poster = "";
      const imgMatch = block.match(
        /<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"'>]+)["']/i,
      );
      if (imgMatch && !imgMatch[1].startsWith("data:")) poster = imgMatch[1];

      let type = "Manhwa 18+";
      const typeMatch = block.match(/<span class="type\s+([^"'>]+)"/i);
      if (typeMatch) type = typeMatch[1].trim();

      let latestChapter = "";
      const epMatch =
        block.match(/<div class="epxs">([\s\S]*?)<\/div>/i) ||
        block.match(/<span class="epx">([\s\S]*?)<\/span>/i);
      if (epMatch) latestChapter = this.cleanText(epMatch[1]);

      const item: ComicItem = {
        title,
        url,
        slug: this.extractSlug(url, this.matureBase),
        poster,
        type,
        latestChapter,
        is18Plus: true,
        source: "mature",
      };

      if (!latest.some((l) => l.url === item.url)) {
        latest.push(item);
      }
    }

    return {
      popular: latest.slice(0, 8),
      latest: latest.slice(0, 30),
    };
  }

  // -------------------------------------------------------------
  // 2. Comic Filter List
  // -------------------------------------------------------------

  public async getList(
    options: {
      type?: string;
      genre?: string;
      status?: string;
      page?: number;
      source?: ComicSourceId;
    } = {},
  ): Promise<{ items: ComicItem[]; page: number; hasNext: boolean; captchaRequired?: boolean; challengeUrl?: string }> {
    const page = options.page || 1;
    const source = options.source || "standard";

    if (source === "comix") {
      return await comixService.getList(options.type || "", page);
    }
    if (source === "doujindesu") {
      const home = await doujindesuService.getHome(page);
      return {
        items: home.latest || [],
        page,
        hasNext: Boolean(home.hasNext),
        captchaRequired: home.captchaRequired,
        challengeUrl: home.challengeUrl,
      };
    }
    if (source === "nhentai") {
      const home = await nhentaiService.getHome(page);
      return {
        items: home.latest || [],
        page,
        hasNext: Boolean(home.hasNext),
        captchaRequired: home.captchaRequired,
        challengeUrl: home.challengeUrl,
      };
    }
    if (source === "mature" || source === "komiktap") {
      return await this.getMatureList(options);
    }

    const params = new URLSearchParams();
    if (options.type) params.set("type", options.type);
    if (options.status) params.set("status", options.status);
    if (options.genre) params.append("genre[]", options.genre);

    const queryString = params.toString() ? `?${params.toString()}` : "";
    const path =
      page > 1
        ? `/daftar-komik/page/${page}/${queryString}`
        : `/daftar-komik/${queryString}`;
    const html = await httpClient.getText(`${this.standardBase}${path}`, {
      headers: { Referer: this.standardBase },
    });

    const items: ComicItem[] = [];
    const blocks = [
      ...html.matchAll(
        /<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi,
      ),
    ];
    for (const m of blocks) {
      const block = m[1];
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      if (!linkMatch) continue;

      const url = linkMatch[1];
      let title = linkMatch[2]
        ? linkMatch[2].replace(/^Komik\s+/i, "").trim()
        : "";
      const h4Match = block.match(/<h4>([^<]+)<\/h4>/i);
      if (h4Match && h4Match[1]) title = h4Match[1].trim();

      let poster = "";
      const lazySrcMatch =
        block.match(/data-lazy-src=["']([^"']+)["']/i) ||
        block.match(/data-src=["']([^"']+)["']/i) ||
        block.match(/src=["']([^"']+)["']/i);
      if (lazySrcMatch && !lazySrcMatch[1].startsWith("data:")) {
        poster = lazySrcMatch[1];
      }

      items.push({
        title,
        url,
        slug: this.extractSlug(url, this.standardBase),
        poster,
        type: options.type || "Manga",
        source: "standard",
      });
    }

    const hasNext =
      html.includes(`page/${page + 1}/`) ||
      html.includes('class="next page-numbers"');
    return { items, page, hasNext };
  }

  // -------------------------------------------------------------
  // 3. Search
  // -------------------------------------------------------------

  public async search(
    query: string,
    page = 1,
    source: "all" | ComicSourceId = "standard",
  ): Promise<{ items: ComicItem[]; page: number; hasNext: boolean; captchaRequired?: boolean; challengeUrl?: string }> {
    if (!query || !query.trim()) return { items: [], page: 1, hasNext: false };
    const q = query.trim();

    if (source === "comix") {
      return await comixService.search(q, page);
    }
    if (source === "doujindesu") {
      const res = await doujindesuService.search(q, page);
      return { ...res, page };
    }
    if (source === "nhentai") {
      const res = await nhentaiService.search(q, page);
      return { ...res, page };
    }
    if (source === "mature" || source === "komiktap") {
      return await this.searchMature(q, page);
    }
    if (source === "standard" || source === "bacakomik") {
      return await this.searchStandard(q, page);
    }

    const [stdRes, matRes] = await Promise.allSettled([
      this.searchStandard(q, page),
      this.searchMature(q, page),
    ]);

    const sItems = stdRes.status === "fulfilled" ? stdRes.value.items : [];
    const mItems = matRes.status === "fulfilled" ? matRes.value.items : [];

    return {
      items: [...sItems, ...mItems],
      page,
      hasNext:
        (stdRes.status === "fulfilled" && stdRes.value.hasNext) ||
        (matRes.status === "fulfilled" && matRes.value.hasNext),
    };
  }

  private async searchStandard(
    query: string,
    page = 1,
  ): Promise<{ items: ComicItem[]; page: number; hasNext: boolean }> {
    const encoded = encodeURIComponent(query);
    const path = page > 1 ? `/page/${page}/?s=${encoded}` : `/?s=${encoded}`;
    const html = await httpClient.getText(`${this.standardBase}${path}`, {
      headers: { Referer: this.standardBase },
    });

    const items: ComicItem[] = [];
    const blocks = [
      ...html.matchAll(
        /<div class="animepost"[^>]*>([\s\S]*?)<\/div>\s*<\/div>\s*<\/div>/gi,
      ),
    ];
    for (const m of blocks) {
      const block = m[1];
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      if (!linkMatch) continue;

      const url = linkMatch[1];
      let title = linkMatch[2]
        ? linkMatch[2].replace(/^Komik\s+/i, "").trim()
        : "";
      const h4Match = block.match(/<h4>([^<]+)<\/h4>/i);
      if (h4Match && h4Match[1]) title = h4Match[1].trim();

      let poster = "";
      const imgMatch = block.match(
        /<img[^>]+(?:src|data-lazy-src|data-src)=["']([^"'>]+)["']/i,
      );
      if (imgMatch && !imgMatch[1].startsWith("data:")) poster = imgMatch[1];

      items.push({
        title,
        url,
        slug: this.extractSlug(url, this.standardBase),
        poster,
        type: "Manga",
        source: "standard",
      });
    }

    const hasNext =
      html.includes(`page/${page + 1}/`) ||
      html.includes('class="next page-numbers"');
    return { items, page, hasNext };
  }

  private async getMatureList(
    options: {
      type?: string;
      genre?: string;
      status?: string;
      page?: number;
    } = {},
  ): Promise<{ items: ComicItem[]; page: number; hasNext: boolean }> {
    const page = options.page || 1;
    const params = new URLSearchParams();

    if (options.type) {
      if (options.type === "popular") {
        params.set("order", "popular");
      } else if (options.type === "latest") {
        params.set("order", "update");
      } else if (options.type !== "all") {
        params.set("type", options.type);
      }
    }
    if (options.status) {
      params.set("status", options.status);
    }
    if (options.genre) {
      params.append("genre[]", options.genre);
    }

    const qs = params.toString();
    const basePath = page > 1 ? `/manga/page/${page}/` : `/manga/`;
    const fullPath = `${basePath}${qs ? "?" + qs : ""}`;

    const html = await httpClient.getText(`${this.matureBase}${fullPath}`, {
      headers: { Referer: this.matureBase },
    });

    const items: ComicItem[] = [];
    const bsxBlocks = [
      ...html.matchAll(/<div class="bsx"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi),
    ];
    for (const m of bsxBlocks) {
      const block = m[1];
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["']/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["']/i);
      if (!linkMatch) continue;

      const url = linkMatch[1];
      let title = linkMatch[2] ? linkMatch[2].trim() : "";
      const ttMatch = block.match(/<div class="tt">([\s\S]*?)<\/div>/i);
      if (ttMatch) {
        const cleaned = this.cleanText(ttMatch[1]);
        if (cleaned) title = cleaned;
      }

      let poster = "";
      const imgMatch = block.match(
        /<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"'>]+)["']/i,
      );
      if (imgMatch && !imgMatch[1].startsWith("data:")) poster = imgMatch[1];

      let type = "Manhwa 18+";
      const typeMatch = block.match(/<span class="type\s+([^"'>]+)"/i);
      if (typeMatch) type = typeMatch[1].trim();

      let latestChapter = "";
      const epMatch =
        block.match(/<div class="epxs">([\s\S]*?)<\/div>/i) ||
        block.match(/<span class="epx">([\s\S]*?)<\/span>/i);
      if (epMatch) latestChapter = this.cleanText(epMatch[1]);

      items.push({
        title,
        url,
        slug: this.extractSlug(url, this.matureBase),
        poster,
        type,
        latestChapter,
        is18Plus: true,
        source: "mature",
      });
    }

    const hasNext =
      html.includes(`page/${page + 1}/`) ||
      html.includes('class="next page-numbers"');
    return { items, page, hasNext };
  }

  private async searchMature(
    query: string,
    page = 1,
  ): Promise<{ items: ComicItem[]; page: number; hasNext: boolean }> {
    const encoded = encodeURIComponent(query);
    const path = page > 1 ? `/page/${page}/?s=${encoded}` : `/?s=${encoded}`;
    const html = await httpClient.getText(`${this.matureBase}${path}`, {
      headers: { Referer: this.matureBase },
    });

    const items: ComicItem[] = [];
    const bsxBlocks = [
      ...html.matchAll(/<div class="bsx"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi),
    ];
    for (const m of bsxBlocks) {
      const block = m[1];
      const linkMatch =
        block.match(
          /<a\s+[^>]*href=["']([^"']+)["'][^>]*title=["']([^"']+)["'][^>]*>/i,
        ) || block.match(/<a\s+[^>]*href=["']([^"']+)["'][^>]*>/i);
      if (!linkMatch) continue;

      const url = linkMatch[1];
      let title = linkMatch[2] ? linkMatch[2].trim() : "";
      const ttMatch = block.match(/<div class="tt">([\s\S]*?)<\/div>/i);
      if (ttMatch) {
        const cleaned = this.cleanText(ttMatch[1]);
        if (cleaned) title = cleaned;
      }

      let poster = "";
      const imgMatch = block.match(
        /<img[^>]+(?:data-src|data-lazy-src|src)=["']([^"'>]+)["']/i,
      );
      if (imgMatch && !imgMatch[1].startsWith("data:")) poster = imgMatch[1];

      items.push({
        title,
        url,
        slug: this.extractSlug(url, this.matureBase),
        poster,
        type: "Manhwa 18+",
        is18Plus: true,
        source: "mature",
      });
    }

    const hasNext =
      html.includes(`page/${page + 1}/`) ||
      html.includes('class="next page-numbers"');
    return { items, page, hasNext };
  }

  // -------------------------------------------------------------
  // 4. Comic Detail & Chapter List
  // -------------------------------------------------------------

  public async getDetail(
    slugOrUrl: string,
    source: ComicSourceId = "standard",
  ): Promise<ComicItem> {
    if (source === "comix" || slugOrUrl.includes("comix.ws")) {
      return await comixService.getDetail(slugOrUrl);
    }
    if (source === "doujindesu" || slugOrUrl.includes("doujindesu") || slugOrUrl.includes("doujin.desu")) {
      return await doujindesuService.getDetail(slugOrUrl);
    }
    if (source === "nhentai" || slugOrUrl.includes("nhentai")) {
      return await nhentaiService.getDetail(slugOrUrl);
    }
    if (source === "mature" || source === "komiktap" || slugOrUrl.includes("komiktap")) {
      return await this.getMatureDetail(slugOrUrl);
    }
    return await this.getStandardDetail(slugOrUrl);
  }

  private async getStandardDetail(slugOrUrl: string): Promise<ComicItem> {
    const url = slugOrUrl.startsWith("http")
      ? slugOrUrl
      : `${this.standardBase}/komik/${slugOrUrl}/`;
    const html = await httpClient.getText(url, {
      headers: { Referer: this.standardBase },
    });

    let title = "";
    const h1Match = html.match(
      /<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i,
    );
    if (h1Match) title = this.cleanText(h1Match[1]).replace(/^Komik\s+/i, "");

    let poster = "";
    const thumbMatch = html.match(
      /<div class=["']thumb["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"'>]+)["']/i,
    );
    if (thumbMatch && !thumbMatch[1].startsWith("data:")) {
      poster = thumbMatch[1];
    }

    let synopsis = "";
    const descMatch = html.match(
      /<div class=["']entry-content entry-content-single["'][^>]*>([\s\S]*?)<\/div>/i,
    );
    if (descMatch) synopsis = this.cleanText(descMatch[1]);

    let type = "Manga";
    let status = "Ongoing";
    let author = "-";
    let rating = "7.5";

    const infoMatch = html.match(
      /<div class=["']spe["'][^>]*>([\s\S]*?)<\/div>/i,
    );
    if (infoMatch) {
      const infoText = infoMatch[1];
      const typeFind =
        infoText.match(/<b>Tipe:<\/b>\s*([^<]+)/i) ||
        infoText.match(/<span><b>Jenis Komik:<\/b>\s*([^<]+)/i);
      if (typeFind) type = typeFind[1].trim();

      const statusFind = infoText.match(/<b>Status:<\/b>\s*([^<]+)/i);
      if (statusFind) status = statusFind[1].trim();

      const authorFind =
        infoText.match(/<b>Pengarang:<\/b>\s*([^<]+)/i) ||
        infoText.match(/<b>Author:<\/b>\s*([^<]+)/i);
      if (authorFind) author = authorFind[1].trim();
    }

    const ratingMatch =
      html.match(
        /<span[^>]*itemprop=["']ratingValue["'][^>]*>([^<]+)<\/span>/i,
      ) ||
      html.match(/<div class=["']rating["'][^>]*>[\s\S]*?<b>([^<]+)<\/b>/i);
    if (ratingMatch) rating = ratingMatch[1].trim();

    const genres: string[] = [];
    const genreMatches = [
      ...html.matchAll(
        /<a href=["']https:\/\/bacakomik\.my\/genres\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi,
      ),
    ];
    for (const g of genreMatches) {
      const gName = this.cleanText(g[1]);
      if (gName && !genres.includes(gName)) genres.push(gName);
    }

    const chapters: ComicChapter[] = [];
    const chapterRows = [
      ...html.matchAll(
        /<li[^>]*>[\s\S]*?<span class=["']lchx["']>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>[\s\S]*?<\/li>/gi,
      ),
    ];

    for (const row of chapterRows) {
      const chapUrl = row[1];
      const rawTitle = this.cleanText(row[2]);

      let releaseDate = "";
      const dateMatch = row[0].match(
        /<span class=["']dt["']>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i,
      );
      if (dateMatch) releaseDate = this.cleanText(dateMatch[1]);

      let num = "";
      const numMatch =
        rawTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) ||
        chapUrl.match(/chapter-(\d+(?:\.\d+)?)/i);
      if (numMatch) num = numMatch[1];

      if (chapUrl && !chapters.some((c) => c.url === chapUrl)) {
        chapters.push({
          number: num || String(chapters.length + 1),
          title: rawTitle || `Chapter ${num}`,
          url: chapUrl,
          slug: this.extractSlug(chapUrl, this.standardBase),
          releaseDate,
        });
      }
    }

    return {
      title,
      slug: this.extractSlug(url, this.standardBase),
      url,
      poster,
      synopsis,
      type,
      status,
      author,
      rating,
      genres,
      chaptersCount: chapters.length,
      chapters,
      source: "standard",
    };
  }

  private async getMatureDetail(slugOrUrl: string): Promise<ComicItem> {
    const url = slugOrUrl.startsWith("http")
      ? slugOrUrl
      : `${this.matureBase}/manga/${slugOrUrl}/`;
    const html = await httpClient.getText(url, {
      headers: { Referer: this.matureBase },
    });

    let title = "";
    const h1Match = html.match(
      /<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i,
    );
    if (h1Match) title = this.cleanText(h1Match[1]);

    let poster = "";
    const thumbMatch = html.match(
      /<div class=["']thumb["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"'>]+)["']/i,
    );
    if (thumbMatch && !thumbMatch[1].startsWith("data:"))
      poster = thumbMatch[1];

    let synopsis = "";
    const descMatch = html.match(
      /<div class=["']entry-content entry-content-single["'][^>]*>([\s\S]*?)<\/div>/i,
    );
    if (descMatch) synopsis = this.cleanText(descMatch[1]);

    const genres: string[] = [];
    const genreMatches = [
      ...html.matchAll(
        /<a href=["']https:\/\/komiktap\.info\/genres\/[^"']+["'][^>]*>([\s\S]*?)<\/a>/gi,
      ),
    ];
    for (const g of genreMatches) {
      const gName = this.cleanText(g[1]);
      if (gName && !genres.includes(gName)) genres.push(gName);
    }

    const chapters: ComicChapter[] = [];
    const chapterRows = [
      ...html.matchAll(
        /<li[^>]+data-num=["']([^"']+)["'][^>]*>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>[\s\S]*?<span class=["']chapternum["']>([\s\S]*?)<\/span>/gi,
      ),
    ];

    for (const row of chapterRows) {
      const num = row[1];
      const chapUrl = row[2];
      const rawTitle = this.cleanText(row[3]);

      let releaseDate = "";
      const dateMatch = row[0].match(
        /<span class=["']chapterdate["']>([\s\S]*?)<\/span>/i,
      );
      if (dateMatch) releaseDate = this.cleanText(dateMatch[1]);

      if (chapUrl && !chapters.some((c) => c.url === chapUrl)) {
        chapters.push({
          number: num,
          title: rawTitle || `Chapter ${num}`,
          url: chapUrl,
          slug: this.extractSlug(chapUrl, this.matureBase),
          releaseDate,
        });
      }
    }

    return {
      title,
      slug: this.extractSlug(url, this.matureBase),
      url,
      poster,
      synopsis,
      type: "Manhwa 18+",
      status: "Ongoing",
      author: "-",
      rating: "8.0",
      genres,
      chaptersCount: chapters.length,
      chapters,
      is18Plus: true,
      source: "mature",
    };
  }

  // -------------------------------------------------------------
  // 5. Chapter Images (Webtoon Reader Mode)
  // -------------------------------------------------------------

  public async getChapter(
    slugOrUrl: string,
    source: ComicSourceId = "standard",
  ): Promise<ComicPageData> {
    if (source === "comix" || slugOrUrl.includes("comix.ws")) {
      return await comixService.getChapter(slugOrUrl);
    }
    if (source === "doujindesu" || slugOrUrl.includes("doujindesu") || slugOrUrl.includes("doujin.desu")) {
      return await doujindesuService.getChapter(slugOrUrl);
    }
    if (source === "nhentai" || slugOrUrl.includes("nhentai")) {
      return await nhentaiService.getChapter(slugOrUrl);
    }
    if (source === "mature" || source === "komiktap" || slugOrUrl.includes("komiktap")) {
      return await this.getMatureChapter(slugOrUrl);
    }
    return await this.getStandardChapter(slugOrUrl);
  }

  private async getStandardChapter(slugOrUrl: string): Promise<ComicPageData> {
    const url = slugOrUrl.startsWith("http")
      ? slugOrUrl
      : `${this.standardBase}/${slugOrUrl}/`;
    const html = await httpClient.getText(url, {
      headers: { Referer: this.standardBase },
    });

    let chapterTitle = "";
    const h1Match = html.match(
      /<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i,
    );
    if (h1Match) chapterTitle = this.cleanText(h1Match[1]);

    let chapterNum = "";
    const numMatch =
      chapterTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) ||
      url.match(/chapter-(\d+(?:\.\d+)?)/i);
    if (numMatch) chapterNum = numMatch[1];

    let comicTitle = "";
    let comicUrl = "";
    const allSeriesMatch = html.match(
      /<a[^>]*href=["'](https:\/\/bacakomik\.my\/komik\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    if (allSeriesMatch) {
      comicUrl = allSeriesMatch[1];
      comicTitle = this.cleanText(allSeriesMatch[2]);
    }

    const images: string[] = [];
    const seenUrls = new Set<string>();
    let readerScope = html;
    const readerStartMatch = html.match(/<div[^>]+id=["'](?:anjay_ini_id_kh|chimg-auh|readerarea)["'][^>]*>/i);
    if (readerStartMatch && readerStartMatch.index !== undefined) {
      const tail = html.slice(readerStartMatch.index);
      const endMatch =
        tail.match(/<div[^>]+class=["'][^"']*(?:nextprev|navig|chapter-nav|chapter_nav|social|komentar|comments|baca-juga|related)[^"']*["']/i) ||
        tail.match(/<\/article>/i);
      readerScope = endMatch && endMatch.index !== undefined ? tail.slice(0, endMatch.index) : tail.slice(0, 120000);
    }

    const extractAttr = (tag: string, attrName: string): string => {
      const re = new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i");
      const match = tag.match(re);
      return match ? (match[1] || match[2] || "").replace(/&amp;/g, "&").trim() : "";
    };

    const imgTags = [...readerScope.matchAll(/<img\b[^>]*>/gi)];
    for (const tagMatch of imgTags) {
      const tag = tagMatch[0];
      const candidates = [
        extractAttr(tag, "data-lazy-src"),
        extractAttr(tag, "data-src"),
        extractAttr(tag, "data-original"),
        extractAttr(tag, "data-cfsrc"),
        extractAttr(tag, "src"),
      ];
      let src = candidates.find((c) => c && !c.startsWith("data:") && !c.includes("blank.") && !c.includes("loading.")) || "";
      if (!src) continue;
      if (src.startsWith("//")) src = "https:" + src;

      if (
        src.startsWith("data:") ||
        src.includes("Ikon-HD-Bacakomik") ||
        src.includes("logo") ||
        src.includes("banner") ||
        src.includes(".gif") ||
        src.includes("wp-content/themes") ||
        src.includes("avatar") ||
        src.includes("iklan") ||
        /resize=146,208/i.test(src)
      ) {
        continue;
      }
      if (!seenUrls.has(src)) {
        seenUrls.add(src);
        images.push(src);
      }
    }

    let nextChapterUrl = "";
    let prevChapterUrl = "";
    const nextMatch = html.match(
      /<a[^>]+href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>/i,
    );
    if (nextMatch) nextChapterUrl = nextMatch[1];
    const prevMatch = html.match(
      /<a[^>]+href=["']([^"']+)["'][^>]*rel=["']prev["'][^>]*>/i,
    );
    if (prevMatch) prevChapterUrl = prevMatch[1];

    return {
      title: chapterTitle || `Chapter ${chapterNum}`,
      number: chapterNum,
      comicTitle,
      comicUrl,
      comicSlug: comicUrl ? this.extractSlug(comicUrl, this.standardBase) : "",
      url,
      slug: this.extractSlug(url, this.standardBase),
      imagesCount: images.length,
      images,
      nextChapterUrl,
      prevChapterUrl,
      source: "standard",
    };
  }

  private async getMatureChapter(slugOrUrl: string): Promise<ComicPageData> {
    let url = slugOrUrl;
    if (!url.startsWith("http")) {
      const cleanSlug = slugOrUrl.replace(/^\/+|\/+$/g, "");
      url = `${this.matureBase}/${cleanSlug}/`;
    }

    let html = "";
    try {
      html = await httpClient.getText(url, {
        headers: { Referer: this.matureBase },
        useCookies: false,
      });
    } catch (e) {
      console.warn(
        "Direct fetch mature chapter error, trying local proxy fallback:",
        e,
      );
      if (httpClient.isNative() && !url.includes("127.0.0.1")) {
        const path = url.replace(this.matureBase, "");
        const proxyUrl = `http://127.0.0.1:9876/proxy-komiktap${path.startsWith("/") ? "" : "/"}${path}`;
        html = await httpClient.getText(proxyUrl, {
          headers: { Referer: this.matureBase },
          useCookies: false,
        });
      } else {
        throw e;
      }
    }

    let chapterTitle = "";
    const h1Match = html.match(
      /<h1[^>]*class=["']entry-title["'][^>]*>([\s\S]*?)<\/h1>/i,
    );
    if (h1Match) chapterTitle = this.cleanText(h1Match[1]);

    let chapterNum = "";
    const numMatch =
      chapterTitle.match(/Chapter\s+(\d+(?:\.\d+)?)/i) ||
      url.match(/chapter-(\d+(?:\.\d+)?)/i);
    if (numMatch) chapterNum = numMatch[1];

    let comicTitle = "";
    let comicUrl = "";
    const allSeriesMatch = html.match(
      /<div class=["']allc["']>[\s\S]*?<a\s+href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i,
    );
    if (allSeriesMatch) {
      comicUrl = allSeriesMatch[1];
      comicTitle = this.cleanText(allSeriesMatch[2]);
    }

    let images: string[] = [];
    const tsMatch = html.match(/ts_reader\.run\s*\(\s*(\{[\s\S]*?\})\s*\)/i);
    if (tsMatch && tsMatch[1]) {
      try {
        const payload = JSON.parse(tsMatch[1]);
        if (Array.isArray(payload.sources)) {
          for (const s of payload.sources) {
            if (Array.isArray(s.images) && s.images.length > 0) {
              images = s.images;
              break;
            }
          }
        } else if (Array.isArray(payload.images)) {
          images = payload.images;
        }
      } catch (err) {
        console.warn("Gagal parse JSON ts_reader Komiktap:", err);
      }
    }

    if (images.length === 0) {
      const readerStart = html.match(/<div[^>]+id=["']readerarea["'][^>]*>/i);
      const scope =
        readerStart && readerStart.index !== undefined
          ? html.slice(readerStart.index, readerStart.index + 120000).split(/<div[^>]+class=["'][^"']*nextprev/i)[0]
          : html;
      const extractAttr = (tag: string, attrName: string): string => {
        const m = tag.match(new RegExp(`\\b${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, "i"));
        return m ? (m[1] || m[2] || "").replace(/&amp;/g, "&").trim() : "";
      };
      const imgTags = [...scope.matchAll(/<img\b[^>]*>/gi)];
      for (const tm of imgTags) {
        const tag = tm[0];
        let src =
          [
            extractAttr(tag, "data-lazy-src"),
            extractAttr(tag, "data-src"),
            extractAttr(tag, "data-original"),
            extractAttr(tag, "src"),
          ].find((c) => c && !c.startsWith("data:")) || "";
        if (src.startsWith("//")) src = "https:" + src;
        if (src && !src.includes("logo") && !src.includes("banner") && !images.includes(src)) {
          images.push(src);
        }
      }
    }

    // Fallback: jika gambar masih kosong dan native, coba ambil via local media server
    if (
      images.length === 0 &&
      httpClient.isNative() &&
      !url.includes("127.0.0.1")
    ) {
      try {
        const path = url.replace(this.matureBase, "");
        const proxyUrl = `http://127.0.0.1:9876/proxy-komiktap${path.startsWith("/") ? "" : "/"}${path}`;
        const proxyHtml = await httpClient.getText(proxyUrl, {
          headers: { Referer: this.matureBase },
          useCookies: false,
        });
        const tsMatch2 = proxyHtml.match(
          /ts_reader\.run\s*\(\s*(\{[\s\S]*?\})\s*\)/i,
        );
        if (tsMatch2 && tsMatch2[1]) {
          const payload = JSON.parse(tsMatch2[1]);
          if (Array.isArray(payload.sources)) {
            for (const s of payload.sources) {
              if (Array.isArray(s.images) && s.images.length > 0) {
                images = s.images;
                break;
              }
            }
          } else if (Array.isArray(payload.images)) {
            images = payload.images;
          }
        }
      } catch (_) {}
    }

    let nextChapterUrl = "";
    let prevChapterUrl = "";
    const nextMatch = html.match(
      /<a[^>]+href=["']([^"']+)["'][^>]*rel=["']next["'][^>]*>/i,
    );
    if (nextMatch) nextChapterUrl = nextMatch[1];
    const prevMatch = html.match(
      /<a[^>]+href=["']([^"']+)["'][^>]*rel=["']prev["'][^>]*>/i,
    );
    if (prevMatch) prevChapterUrl = prevMatch[1];

    return {
      title: chapterTitle || `Chapter ${chapterNum}`,
      number: chapterNum,
      comicTitle,
      comicUrl,
      comicSlug: comicUrl ? this.extractSlug(comicUrl, this.matureBase) : "",
      url,
      slug: this.extractSlug(url, this.matureBase),
      imagesCount: images.length,
      images,
      nextChapterUrl,
      prevChapterUrl,
      is18Plus: true,
      source: "mature",
    };
  }
}

export const komikService = new KomikService();
export default komikService;
