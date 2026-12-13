/**
 * AniSkip Integration Service for KEIOL Mobile
 * Fetches anime opening (OP) and ending (ED) skip timestamps using AniList GraphQL and AniSkip API.
 * Includes continuous episode offset mapping, resilient title parsing, and a redundant validation system.
 */

import { Capacitor } from '@capacitor/core';
import { AniSkipResult, AniSkipInterval } from '../types';
import { keiolBridge } from './keiolBridge';

export const CONTINUOUS_ANIME_OFFSETS: Record<string, Record<number, number>> = {
  'fairy tail': {
    2: 175,  // Series 2 Ep 1 = Continuous Episode 176
    3: 277   // Final Season Ep 1 = Continuous Episode 278
  },
  'gintama': {
    2: 201,  // Gintama' Ep 1 = Continuous Episode 202
    3: 252,  // Gintama' Enchousen = Continuous Episode 253
    4: 316   // Gintama. = Continuous Episode 317
  },
  'world trigger': {
    2: 73,   // Season 2 Ep 1 = Continuous Episode 74
    3: 85    // Season 3 Ep 1 = Continuous Episode 86
  }
};

class AniSkipService {
  private malIdCache: Map<string, number> = new Map();
  private skipTimesCache: Map<string, AniSkipResult> = new Map();

  public cleanHtmlEntities(str: string): string {
    if (!str) return '';
    return str
      .replace(/&#8211;|&#8212;/g, '–')
      .replace(/&amp;/g, '&')
      .replace(/&quot;/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&nbsp;/g, ' ')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');
  }

  public parseTitleAndSeason(rawTitle: string): {
    baseTitle: string;
    titleWithSeason: string;
    normalizedSeasonTitle: string;
    season: number;
  } {
    if (!rawTitle) return { baseTitle: '', titleWithSeason: '', normalizedSeasonTitle: '', season: 1 };

    let cleaned = this.cleanHtmlEntities(rawTitle);
    cleaned = cleaned.replace(/\.(mkv|mp4|avi|webm|flv|mov)$/i, '');

    let season = 1;
    const seasonMatch = cleaned.match(/(?:Season|S)\s*(\d+)/i) ||
                        cleaned.match(/(\d+)(?:st|nd|rd|th)\s+Season/i);
    if (seasonMatch) {
      season = parseInt(seasonMatch[1], 10);
    }

    cleaned = cleaned
      .replace(/\((?:Episode|Eps?\.?)\s*\d+\s*[–—\-]\s*\d+\)/gi, '')
      .replace(/\(\d+\s*[–—\-]\s*\d+\)/gi, '')
      .replace(/\((?:Episode|Eps?\.?)\s*\d+\)/gi, '')
      .replace(/\b(?:Episode|Eps?\.?|Ep\.?)\s*\d+\b/gi, '');

    cleaned = cleaned.replace(/\[[^\]]*\]/g, '');
    cleaned = cleaned
      .replace(/Subtitle\s+Indonesia/gi, '')
      .replace(/Sub\s+Indo/gi, '')
      .replace(/\b(?:BD|Batch|OVA|Movie|Special|TAMAT|Complete|End)\b/gi, '')
      .replace(/\+\s*OVA/gi, '')
      .replace(/1080p|720p|480p|x264|x265|hevc|web-dl|bdrip|bluray/gi, '')
      .replace(/[–—\-:]/g, ' ')
      .replace(/\s+/g, ' ')
      .replace(/[+\s]+$/, '')
      .trim();

    const titleWithSeason = cleaned;
    const baseTitle = titleWithSeason
      .replace(/Season\s+\d+/gi, '')
      .replace(/\bS\d+\b/gi, '')
      .replace(/\d+(?:st|nd|rd|th)\s+Season/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/[+\s]+$/, '')
      .trim();

    const normalizedSeasonTitle = season > 1 ? `${baseTitle} Season ${season}` : baseTitle;
    return { baseTitle, titleWithSeason, normalizedSeasonTitle, season };
  }

  public cleanTitle(rawTitle: string): string {
    return this.parseTitleAndSeason(rawTitle).baseTitle;
  }

  public extractEpisodeNumber(rawString: string, animeTitle = ''): number {
    if (!rawString) return 1;
    let target = this.cleanHtmlEntities(rawString);

    if (animeTitle) {
      const cleanAnime = this.parseTitleAndSeason(animeTitle).baseTitle;
      if (cleanAnime) {
        const escaped = cleanAnime.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        target = target.replace(new RegExp(escaped, 'gi'), ' ');
      }
    }

    target = target.replace(/\((?:Episode|Eps?\.?)\s*\d+\s*[–—\-]\s*\d+\)/gi, '');
    target = target.replace(/\[[^\]]*\]/g, ' ');
    target = target.replace(/\((?:1080p|720p|480p|360p|x264|x265|hevc|bdrip)[^)]*\)/gi, ' ');
    target = target.replace(/\b(?:1080p|720p|480p|360p|2160p|x264|x265|hevc|10bit|aac|flac)\b/gi, ' ');

    // 1. Explicit indicators: "Episode 05", "Eps 12", "Ep. 3"
    const explicitMatch = target.match(/(?:Episode|Eps?\.?|Ep\.?)\s*(\d{1,4})/i);
    if (explicitMatch) return parseInt(explicitMatch[1], 10);

    // 2. S01E05 format
    const seMatch = target.match(/[sS]\d+[eE](\d{1,4})/i);
    if (seMatch) return parseInt(seMatch[1], 10);

    // 3. E05 format
    const eMatch = target.match(/(?:^|[\s_–—\-])[eE](\d{1,4})(?:[\s_–—\.]|$)/i);
    if (eMatch) return parseInt(eMatch[1], 10);

    // 4. Dash separated: " - 05"
    const dashMatches = [...target.matchAll(/[-–—_]\s*(\d{1,4})(?:v\d)?(?=[\s_–—\.]|\.mkv|\.mp4|$)/gi)];
    if (dashMatches.length > 0) {
      const lastMatch = dashMatches[dashMatches.length - 1];
      const num = parseInt(lastMatch[1], 10);
      if (num >= 0 && num !== 1080 && num !== 720 && num !== 480 && num !== 360 && num !== 2160) {
        return num;
      }
    }

    // 5. Trailing digits
    const trailingMatch = target.match(/\s+(\d{1,4})\s*(?:\.[a-z0-9]+)?$/i);
    if (trailingMatch) return parseInt(trailingMatch[1], 10);

    // Fallback: search for numbers
    const genericMatches = target.match(/\b(\d{1,4})\b/g);
    if (genericMatches) {
      for (let i = genericMatches.length - 1; i >= 0; i--) {
        const val = parseInt(genericMatches[i], 10);
        if (val >= 0 && val < 2000 && val !== 1080 && val !== 720 && val !== 480 && val !== 360) {
          return val;
        }
      }
    }

    return 1;
  }

  /**
   * Redundant Validation System for Anime Skip Intervals
   */
  public validateSkipIntervals(
    intervals: { op?: AniSkipInterval | null; ed?: AniSkipInterval | null } | null,
    videoDuration: number | null = null
  ): { op: AniSkipInterval | null; ed: AniSkipInterval | null } | null {
    if (!intervals || typeof intervals !== 'object') return null;

    const validDuration = typeof videoDuration === 'number' && !isNaN(videoDuration) && videoDuration > 0
      ? videoDuration
      : null;

    let validOp: AniSkipInterval | null = null;
    let validEd: AniSkipInterval | null = null;

    if (intervals.op && typeof intervals.op.startTime === 'number' && typeof intervals.op.endTime === 'number') {
      const start = Math.max(0, intervals.op.startTime);
      const end = intervals.op.endTime;
      const duration = end - start;

      const isSensibleDuration = duration >= 20 && duration <= 185;
      const isSensibleStart = start >= 0 && start <= 720;
      const fitsVideo = !validDuration || (end <= (validDuration - 5) && duration < (validDuration * 0.6));

      if (isSensibleDuration && isSensibleStart && fitsVideo) {
        const effectiveEnd = validDuration ? Math.min(end, validDuration - 2) : end;
        validOp = {
          startTime: Math.round(start * 10) / 10,
          endTime: Math.round(effectiveEnd * 10) / 10
        };
      }
    }

    if (intervals.ed && typeof intervals.ed.startTime === 'number' && typeof intervals.ed.endTime === 'number') {
      const start = Math.max(0, intervals.ed.startTime);
      const end = intervals.ed.endTime;
      const duration = end - start;

      const isSensibleDuration = duration >= 20 && duration <= 185;
      const fitsVideo = !validDuration || (start >= (validDuration * 0.35) && start < validDuration);

      if (isSensibleDuration && fitsVideo) {
        if (!validOp || start >= validOp.endTime) {
          const effectiveEnd = validDuration ? Math.min(end, validDuration - 1) : end;
          if (effectiveEnd > start) {
            validEd = {
              startTime: Math.round(start * 10) / 10,
              endTime: Math.round(effectiveEnd * 10) / 10
            };
          }
        }
      }
    }

    if (!validOp && !validEd) return null;
    return { op: validOp, ed: validEd };
  }

  private async fetchJsonWithDohFallback(
    url: string,
    method: 'GET' | 'POST' = 'GET',
    body?: string,
    headers: Record<string, string> = {}
  ): Promise<{ ok: boolean; status: number; data: any }> {
    const timeoutMs = 7000;
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, {
        method,
        headers,
        body,
        signal: controller.signal
      });
      clearTimeout(timer);
      const data = res.ok ? await res.json().catch(() => null) : null;
      return { ok: res.ok, status: res.status, data };
    } catch (_) {
      if (Capacitor.isNativePlatform()) {
        try {
          const dohRes = await keiolBridge.dohRequest({ url, method, headers, body, timeoutMs });
          const ok = dohRes.status >= 200 && dohRes.status < 300;
          const data = ok && dohRes.data ? JSON.parse(dohRes.data) : null;
          return { ok, status: dohRes.status, data };
        } catch (_) {}
      }
      return { ok: false, status: 0, data: null };
    }
  }

  public async getMalCandidates(searchTitle: string): Promise<number[]> {
    if (!searchTitle) return [];
    const cacheKey = `cand:${searchTitle.toLowerCase().trim()}`;
    if (this.malIdCache.has(cacheKey)) {
      const cached = this.malIdCache.get(cacheKey);
      if (Array.isArray(cached)) return cached;
    }

    try {
      const query = `
        query ($search: String) {
          Page(perPage: 5) {
            media(search: $search, type: ANIME, sort: SEARCH_MATCH) {
              idMal
              format
              episodes
              title { romaji english native }
            }
          }
        }
      `;

      const res = await this.fetchJsonWithDohFallback(
        'https://graphql.anilist.co',
        'POST',
        JSON.stringify({ query, variables: { search: searchTitle } }),
        { 'Content-Type': 'application/json', 'Accept': 'application/json' }
      );
      if (!res.ok || !res.data) return [];

      const mediaList = Array.isArray(res.data?.data?.Page?.media) ? res.data.data.Page.media : [];
      const withMal = mediaList.filter((m: any) => m && m.idMal);
      const tvFirst = [
        ...withMal.filter((m: any) => m.format === 'TV' || m.format === 'ONA'),
        ...withMal.filter((m: any) => m.format !== 'TV' && m.format !== 'ONA')
      ];
      const malIds = [...new Set(tvFirst.map((m: any) => Number(m.idMal)).filter((n) => Number.isFinite(n) && n > 0))];
      if (malIds.length > 0) {
        (this.malIdCache as Map<string, any>).set(cacheKey, malIds);
        this.malIdCache.set(searchTitle.toLowerCase().trim(), malIds[0]);
      }
      return malIds;
    } catch (_) {}

    return [];
  }

  public async getMalId(searchTitle: string): Promise<number | null> {
    if (!searchTitle) return null;
    const cacheKey = searchTitle.toLowerCase().trim();
    if (this.malIdCache.has(cacheKey)) {
      const cached = this.malIdCache.get(cacheKey) as any;
      return Array.isArray(cached) ? (cached[0] || null) : cached;
    }
    const candidates = await this.getMalCandidates(searchTitle);
    return candidates[0] || null;
  }

  private async queryAniSkipEndpoint(malId: number, episodeNum: number, episodeLength = 0): Promise<any | null> {
    const len = Number.isFinite(episodeLength) && episodeLength > 0 ? Math.round(episodeLength) : 0;
    const url = `https://api.aniskip.com/v2/skip-times/${malId}/${episodeNum}?types[]=op&types[]=ed&episodeLength=${len}`;
    const res = await this.fetchJsonWithDohFallback(url, 'GET', undefined, { Accept: 'application/json' });
    if (!res.ok || !res.data || !res.data.found || !Array.isArray(res.data.results)) {
      return null;
    }
    return res.data;
  }

  public async fetchAniSkip(malId: number, episodeNum: number, episodeLength = 0): Promise<AniSkipResult> {
    try {
      let data = await this.queryAniSkipEndpoint(malId, episodeNum, episodeLength);
      if (!data && episodeLength > 0) {
        data = await this.queryAniSkipEndpoint(malId, episodeNum, 0);
      }
      if (!data) return { found: false };

      let op: AniSkipInterval | null = null;
      let ed: AniSkipInterval | null = null;

      for (const item of data.results) {
        if (item.skipType === 'op' && item.interval) {
          op = {
            startTime: Math.round(item.interval.startTime * 10) / 10,
            endTime: Math.round(item.interval.endTime * 10) / 10
          };
        } else if (item.skipType === 'ed' && item.interval) {
          ed = {
            startTime: Math.round(item.interval.startTime * 10) / 10,
            endTime: Math.round(item.interval.endTime * 10) / 10
          };
        }
      }

      const durArg = episodeLength > 0 ? episodeLength : null;
      const validated = this.validateSkipIntervals({ op, ed }, durArg);
      if (!validated) return { found: false };

      return {
        found: true,
        malId,
        episodeNum,
        op: validated.op,
        ed: validated.ed
      };
    } catch (_) {
      return { found: false };
    }
  }

  public async getSkipTimes(animeTitle: string, episodeNum = 1, episodeLength = 0): Promise<AniSkipResult> {
    if (!animeTitle) return { found: false };

    const parsed = this.parseTitleAndSeason(animeTitle);
    const { baseTitle, titleWithSeason, normalizedSeasonTitle, season } = parsed;
    if (!baseTitle) return { found: false };

    const lenBucket = Number.isFinite(episodeLength) && episodeLength > 0 ? Math.round(episodeLength) : 0;
    const cacheKey = `${animeTitle.toLowerCase().trim()}_ep_${episodeNum}_len_${lenBucket}`;
    if (this.skipTimesCache.has(cacheKey)) {
      return this.skipTimesCache.get(cacheKey)!;
    }

    const baseLower = baseTitle.toLowerCase().trim();
    let effectiveEpisodeNum = episodeNum;

    // 1. Continuous offsets
    if (CONTINUOUS_ANIME_OFFSETS[baseLower] && CONTINUOUS_ANIME_OFFSETS[baseLower][season]) {
      const offset = CONTINUOUS_ANIME_OFFSETS[baseLower][season];
      if (episodeNum <= offset) {
        effectiveEpisodeNum = episodeNum + offset;
      }
      const malIds = await this.getMalCandidates(baseTitle);
      for (const malId of malIds.slice(0, 2)) {
        const res = await this.fetchAniSkip(malId, effectiveEpisodeNum, lenBucket);
        if (res.found) {
          this.skipTimesCache.set(cacheKey, res);
          return res;
        }
      }
      const notFound = { found: false };
      this.skipTimesCache.set(cacheKey, notFound);
      return notFound;
    }

    if (season > 1) {
      // 2. Separate season in AniList
      const seasonCandidates: number[] = [];
      const seenIds = new Set<number>();
      for (const q of [normalizedSeasonTitle, titleWithSeason]) {
        if (!q) continue;
        const ids = await this.getMalCandidates(q);
        for (const id of ids) {
          if (!seenIds.has(id)) {
            seenIds.add(id);
            seasonCandidates.push(id);
          }
        }
      }
      if (seasonCandidates.length > 0) {
        for (const malId of seasonCandidates.slice(0, 3)) {
          const seasonSkip = await this.fetchAniSkip(malId, episodeNum, lenBucket);
          if (seasonSkip.found) {
            this.skipTimesCache.set(cacheKey, seasonSkip);
            return seasonSkip;
          }
        }
        const notFound = { found: false, malId: seasonCandidates[0], episodeNum };
        this.skipTimesCache.set(cacheKey, notFound);
        return notFound;
      }
    }

    // 3. Standard search variants
    const searchVariants = [titleWithSeason, baseTitle];
    const cleanRaw = this.cleanHtmlEntities(animeTitle)
      .replace(/Subtitle\s+Indonesia/gi, '')
      .replace(/Sub\s+Indo/gi, '')
      .trim();
    if (cleanRaw.includes(':')) {
      searchVariants.push(cleanRaw.split(':')[0].trim());
    }

    const triedMalIds = new Set<number>();
    for (const variant of searchVariants) {
      if (!variant) continue;
      const malIds = await this.getMalCandidates(variant);
      for (const malId of malIds.slice(0, 3)) {
        if (triedMalIds.has(malId)) continue;
        triedMalIds.add(malId);
        const result = await this.fetchAniSkip(malId, effectiveEpisodeNum, lenBucket);
        if (result.found) {
          this.skipTimesCache.set(cacheKey, result);
          return result;
        }
      }
    }

    const notFound = { found: false };
    this.skipTimesCache.set(cacheKey, notFound);
    return notFound;
  }
}

export const aniSkipService = new AniSkipService();
export default aniSkipService;
