export type MediaType = 'anime' | 'donghua' | 'film' | 'series' | 'komik';

export interface EpisodeItem {
  id: string;
  number: number;
  title: string;
  thumbnail?: string;
  duration: string;
  overview?: string;
  videoUrl?: string;
  isCompleted?: boolean;
  progress?: number;
}

export interface MediaItem {
  id: string;
  title: string;
  originalTitle?: string;
  type: MediaType;
  posterUrl: string;
  backdropUrl?: string;
  overview: string;
  rating: string;
  year: string;
  status?: 'Ongoing' | 'Completed' | 'Tamat' | 'Rilis Baru';
  quality?: 'HD' | 'FHD' | '4K';
  genres: string[];
  episodesCount?: number;
  duration?: string;
  currentEpisode?: string;
  progress?: number; // 0 - 100 for continue watching
  episodes?: EpisodeItem[];
  isBookmarked?: boolean;
  ageRating?: string;
}

export interface CarouselSection {
  id: string;
  title: string;
  subtitle?: string;
  cardType: 'poster' | 'backdrop' | 'continue';
  seeAllAction?: string;
  items: MediaItem[];
}
