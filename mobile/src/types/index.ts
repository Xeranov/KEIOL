/**
 * KEIOL Mobile - Core Type Definitions
 * Unified interfaces for Media Streaming, Comic Reader,
 * Offline Downloads, Watch History, and Skip Timers.
 */

import type { MediaItem as BaseMediaItem, EpisodeItem, CarouselSection } from './media';

export type MediaType = 'anime' | 'donghua' | 'film' | 'series' | 'comic';

export interface Genre {
  name: string;
  slug: string;
  value?: string;
}

export interface MediaItem extends BaseMediaItem {}
export type { EpisodeItem, CarouselSection };

export interface Episode {
  id?: string;
  index?: string | number;
  episodeNumber?: string | number;
  title: string;
  url: string;
  slug: string;
  date?: string;
  releaseDate?: string;
  source?: string;
}

export interface BatchDownload {
  title: string;
  url: string;
  slug: string;
  batchOptions?: DownloadOption[];
}

export interface QualityOption {
  quality: string;
  label: string;
  streamUrl: string;
  isDefault?: boolean;
  isMkv?: boolean;
  streamType?: 'direct' | 'hls' | 'iframe';
}

export interface DownloadMirror {
  host: string;
  url: string;
}

export interface DownloadOption {
  quality: string;
  size?: string;
  mirrors: DownloadMirror[];
}

export interface SubtitleTrack {
  label: string;
  srclang: string;
  src: string;
  path?: string;
  lang?: string;
  isDefault?: boolean;
}

export interface StreamSource {
  title?: string;
  url?: string;
  streamUrl: string | null;
  embedUrl?: string | null;
  streamType: 'direct' | 'hls' | 'iframe' | null;
  availableQualities: QualityOption[];
  currentQuality?: string;
  chosenServer?: string;
  availableServers?: Array<{ name: string; embedUrl: string; type: string }>;
  downloadOptions: DownloadOption[];
  subtitles?: SubtitleTrack[];
  durationSec?: number;
  navigation?: {
    prev: string | null;
    next: string | null;
    allEpisodes: string | null;
  };
  source?: string;
}

export interface ComicItem {
  id?: string;
  title: string;
  url: string;
  slug: string;
  poster: string;
  type: string;
  latestChapter?: string;
  chapterUrl?: string;
  updatedAt?: string;
  synopsis?: string;
  status?: string;
  author?: string;
  rating?: string;
  genres?: Array<{ name: string; slug?: string }> | string[];
  chaptersCount?: number;
  chapters?: ComicChapter[];
  is18Plus?: boolean;
  source: string;
}

export interface ComicChapter {
  number: string;
  title: string;
  url: string;
  slug: string;
  releaseDate?: string;
}

export interface ComicPageData {
  title: string;
  number: string;
  comicTitle: string;
  comicUrl: string;
  comicSlug: string;
  url: string;
  slug: string;
  imagesCount: number;
  images: string[];
  nextChapterUrl: string;
  prevChapterUrl: string;
  chapterList?: Array<{ url: string; title: string }>;
  is18Plus?: boolean;
  source: string;
}

export interface WatchHistoryItem {
  id: string;
  mediaId: string;
  mediaType: MediaType;
  title: string;
  poster: string;
  episodeTitle?: string;
  episodeNumber?: string | number;
  episodeUrl?: string;
  timestamp: number;
  duration: number;
  progressPercent: number;
  lastWatchedAt: number;
  completed: boolean;
  source?: string;
}

export type DownloadStatus = 'pending' | 'downloading' | 'completed' | 'failed' | 'paused';

export interface DownloadItem {
  id: string;
  mediaId: string;
  title: string;
  subTitle: string;
  poster: string;
  localPath: string;
  remoteUrl: string;
  status: DownloadStatus;
  progress: number;
  totalBytes: number;
  downloadedBytes: number;
  createdAt: number;
  mediaType: 'video' | 'comic';
  fileType?: string;
  pages?: string[];
}

export interface FilterOptions {
  genres: Array<{ name: string; slug: string; value?: string }>;
  countries?: Array<{ name: string; code: string }>;
  years?: Array<string | number>;
  qualities?: string[];
  types?: Array<{ name: string; value: string }>;
  sortOptions?: Array<{ label: string; value: string }>;
}

export interface AniSkipInterval {
  startTime: number;
  endTime: number;
}

export interface AniSkipResult {
  found: boolean;
  malId?: number;
  episodeNum?: number;
  op?: AniSkipInterval | null;
  ed?: AniSkipInterval | null;
}

export interface ScheduleDay {
  day: string;
  dayEn?: string;
  animeList: MediaItem[];
}

export interface AlphabetGroup {
  letter: string;
  items: MediaItem[];
}

export interface FilmSeriesCatalogItem {
  id?: string;
  _id?: string;
  title: string;
  slug: string;
  posterPath?: string;
  poster?: string;
  thumbnail?: string;
  backdropPath?: string;
  backdrop?: string;
  banner?: string;
  rating?: number | string;
  voteAverage?: number;
  releaseDate?: string;
  year?: number | string;
  quality?: string;
  overview?: string;
  synopsis?: string;
  genres?: string[] | any[];
  contentType?: 'movie' | 'tv_series' | string;
  type?: string;
  status?: string;
  country?: string;
  totalSeasons?: number;
}

export interface FilmSeriesDetail extends FilmSeriesCatalogItem {
  duration?: number;
  status?: string;
  directors?: string[];
  cast?: string[];
  seasons?: Array<{
    id: string;
    seasonNumber: number;
    name: string;
    episodeCount: number;
  }>;
}

export interface StreamSessionData {
  contentType: 'movie' | 'tv_series' | string;
  contentId: string;
  gateToken: string;
  unlockAt: number;
  serverNow: number;
  waitMs: number;
  maxHeight: number;
  countdownSec: number;
  startedAt: number;
}

export interface RedeemStreamResult {
  code: string;
  streamUrl: string;
  subtitles: SubtitleTrack[];
  durationSec: number;
  title: string;
  maxHeight: number;
  qualityLadder: number[];
  videoId: string;
}
