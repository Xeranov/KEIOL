export type MediaType = 'anime' | 'donghua' | 'film' | 'series' | 'komik' | 'comic' | 'movie';

export interface EpisodeItem {
  id?: string;
  number?: number | string;
  episodeNumber?: string | number;
  title: string;
  thumbnail?: string;
  duration?: string;
  overview?: string;
  videoUrl?: string;
  url?: string;
  slug?: string;
  streamUrl?: string;
  isCompleted?: boolean;
  progress?: number;
}

export interface MediaItem {
  id?: string;
  title: string;
  originalTitle?: string;
  japaneseTitle?: string;
  studio?: string;
  producer?: string;
  type?: any;
  typeName?: string;
  posterUrl?: string;
  poster?: string;
  backdropUrl?: string;
  backdrop?: string;
  banner?: string;
  overview?: string;
  synopsis?: string;
  rating?: string;
  score?: string;
  year?: string | number;
  releaseDate?: string;
  status?: string;
  quality?: string;
  genres?: any[];
  episodesCount?: number;
  totalEpisodes?: string;
  duration?: string;
  currentEpisode?: string;
  latestEpisode?: string;
  episode?: string;
  progress?: number; // 0 - 100 for continue watching
  episodes?: any[];
  isBookmarked?: boolean;
  ageRating?: string;
  url?: string;
  slug?: string;
  source?: string;
  isDonghua?: boolean;
  isSeries?: boolean;
  day?: string;
  date?: string;
  batch?: any;
  webUrl?: string;
  servers?: any[];
  seasons?: any[];
  episodesBySeason?: Record<number, any[]>;
}

export interface CarouselSection {
  id: string;
  title: string;
  subtitle?: string;
  cardType: 'poster' | 'backdrop' | 'continue';
  seeAllAction?: string;
  items: MediaItem[];
}
