/**
 * KEIOL Mobile - View 2: Film & Serial
 * Menghubungkan langsung ke live streaming API film dan serial TV
 */

import { filmSeriesService } from '../services/filmSeriesService';
import { historyStorage } from '../storage/historyStorage';
import { FilmSeriesCatalogItem, MediaItem } from '../types';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';
import { showToast } from '../components/toast';

type FilmSubFilter = 'all' | 'film' | 'series' | 'kdrama' | 'trending';

const STORAGE_CACHE_KEY = 'keiol_cached_film_catalog';

// Initial curated fallback catalogue ensuring immediate instant load and zero empty state
const FALLBACK_TRENDING: FilmSeriesCatalogItem[] = [
  {
    id: 'deadpool-wolverine-2024',
    title: 'Deadpool & Wolverine',
    slug: 'deadpool-wolverine-2024',
    posterPath: '/8cdWjvZQUExUUTzyp4t6EDMubfO.jpg',
    backdropPath: '/yDHYTfA3R0jFYba16jBB1jv8v2C.jpg',
    contentType: 'movie',
    rating: '8.0',
    year: '2024',
    quality: '1080p',
    overview: 'Wolverine yang tengah memulihkan diri dari cedera bertemu dengan Deadpool yang cerewet untuk mengalahkan musuh bersama.',
    genres: ['Action', 'Comedy', 'Sci-Fi']
  },
  {
    id: 'dune-part-two-2024',
    title: 'Dune: Part Two',
    slug: 'dune-part-two-2024',
    posterPath: '/1pdfLvkbY9ohJlCjQH2CZjjYVvJ.jpg',
    backdropPath: '/xOMo8BRK7PfcJv9JCnx7s520Wio.jpg',
    contentType: 'movie',
    rating: '8.5',
    year: '2024',
    quality: '1080p',
    overview: 'Paul Atreides bersatu dengan Chani dan Fremen sembari membalas dendam terhadap para konspirator yang menghancurkan keluarganya.',
    genres: ['Sci-Fi', 'Adventure']
  },
  {
    id: 'inside-out-2-2024',
    title: 'Inside Out 2',
    slug: 'inside-out-2-2024',
    posterPath: '/vpnVM9B6NMmQpWeZvzLvDESb2QY.jpg',
    backdropPath: '/stKGOmWZtiZ16r59LLFBEflDefb.jpg',
    contentType: 'movie',
    rating: '7.8',
    year: '2024',
    quality: '1080p',
    overview: 'Memasuki usia remaja, Headquarters mengalami renovasi mendadak untuk menyambut emosi baru: Anxiety!',
    genres: ['Animation', 'Family', 'Comedy']
  },
  {
    id: 'shogun-2024',
    title: 'Shōgun',
    slug: 'shogun-2024',
    posterPath: '/7O4iVfOMQmdCSxhOg1WnzG1AgYT.jpg',
    backdropPath: '/5AIP10FfB1P20T4147B1g06g4kF.jpg',
    contentType: 'tv_series',
    rating: '8.8',
    year: '2024',
    quality: '1080p',
    overview: 'Kisah intrik politik di Jepang feodal abad ke-17 di mana Lord Toranaga berjuang mempertahankan kekuasaannya.',
    genres: ['Drama', 'War', 'History']
  },
  {
    id: 'fallout-2024',
    title: 'Fallout',
    slug: 'fallout-2024',
    posterPath: '/AnsiksoivddI3kdKGUgnW1YDC4m.jpg',
    backdropPath: '/mo07fT2eKk0h1g6ZJ3wTfJ8oXhS.jpg',
    contentType: 'tv_series',
    rating: '8.4',
    year: '2024',
    quality: '1080p',
    overview: 'Dua ratus tahun pasca kiamat nuklir, para penghuni bunker mewah terpaksa kembali ke permukaan Bumi yang penuh misteri.',
    genres: ['Action', 'Sci-Fi', 'Adventure']
  },
  {
    id: 'loki-2021',
    title: 'Loki',
    slug: 'loki-2021',
    posterPath: '/voHUmluzjP99vq9Cik1vEjuk0LE.jpg',
    backdropPath: '/45Spq3vI84v7gS7m47x4p35P0m1.jpg',
    contentType: 'tv_series',
    rating: '8.2',
    year: '2021',
    quality: '1080p',
    overview: 'Loki, sang God of Mischief, keluar dari bayang-bayang saudaranya untuk memulai petualangan baru di TVA.',
    genres: ['Action', 'Fantasy', 'Sci-Fi']
  }
];

let currentFilter: FilmSubFilter = 'all';

let cachedTrending: FilmSeriesCatalogItem[] = [];
let cachedMovies: FilmSeriesCatalogItem[] = [];
let cachedSeries: FilmSeriesCatalogItem[] = [];
let isFetching = false;

function loadFromStorageCache(): void {
  try {
    const raw = localStorage.getItem(STORAGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.trending) && parsed.trending.length > 0) cachedTrending = parsed.trending;
      if (Array.isArray(parsed.movies) && parsed.movies.length > 0) cachedMovies = parsed.movies;
      if (Array.isArray(parsed.series) && parsed.series.length > 0) cachedSeries = parsed.series;
    }
  } catch (_) {}

  if (cachedTrending.length === 0) {
    cachedTrending = [...FALLBACK_TRENDING];
    cachedMovies = FALLBACK_TRENDING.filter(i => i.contentType === 'movie');
    cachedSeries = FALLBACK_TRENDING.filter(i => i.contentType === 'tv_series');
  }
}

loadFromStorageCache();

function extractItems(val: any): FilmSeriesCatalogItem[] {
  if (!val) return [];
  if (Array.isArray(val)) return val;
  if (Array.isArray(val.data)) return val.data;
  if (Array.isArray(val.results)) return val.results;
  if (Array.isArray(val.items)) return val.items;
  return [];
}

export async function renderFilmSeriesView(container: HTMLElement): Promise<void> {
  container.innerHTML = '';

  const contentArea = document.createElement('div');
  contentArea.className = 'view-content-area';
  container.appendChild(contentArea);

  if (cachedTrending.length === 0) {
    loadFromStorageCache();
  }

  // Tampilkan katalog segera tanpa menunggu jaringan (Zero Blank Screen)
  renderFilteredContent(contentArea, currentFilter);

  // Perbarui dengan live catalog secara background
  fetchLiveFilmData(contentArea);
}

function renderFilterPillsBar(container: HTMLElement): void {
  const pillsBar = document.createElement('div');
  pillsBar.className = 'filter-pills-bar';

  const filterOptions: { id: FilmSubFilter; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'film', label: 'Film Layar Lebar' },
    { id: 'series', label: 'Serial TV' },
    { id: 'kdrama', label: 'K-Drama' },
    { id: 'trending', label: 'Trending' }
  ];

  pillsBar.innerHTML = filterOptions.map(opt => `
    <button class="filter-pill ${opt.id === currentFilter ? 'active' : ''}" data-filter="${opt.id}">
      ${opt.label}
    </button>
  `).join('');

  pillsBar.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', async () => {
      const selected = btn.getAttribute('data-filter') as FilmSubFilter;
      if (selected && selected !== currentFilter) {
        currentFilter = selected;
        renderFilteredContent(container, currentFilter);
      }
    });
  });

  container.appendChild(pillsBar);
}

function renderLoadingSkeleton(container: HTMLElement): void {
  container.innerHTML = `
    <div style="height: 54vh; width: 100%; border-radius: 0 0 16px 16px;" class="skeleton"></div>
  `;
  renderCarouselSkeleton(container, 'Sedang Populer & Trending', 'poster', 4);
  renderCarouselSkeleton(container, 'Film Layar Lebar Terbaru', 'poster', 4);
}

async function fetchLiveFilmData(container: HTMLElement): Promise<void> {
  if (isFetching) return;
  isFetching = true;

  try {
    const [trendRes, movieRes, seriesRes] = await Promise.allSettled([
      filmSeriesService.getTrending({ page: 1, limit: 20 }),
      filmSeriesService.getMovies({ page: 1, limit: 20, sort: 'views' }),
      filmSeriesService.getSeries({ page: 1, limit: 20, sort: 'views' })
    ]);

    let hasNewData = false;
    if (trendRes.status === 'fulfilled') {
      const items = extractItems(trendRes.value);
      if (items.length > 0) {
        cachedTrending = items;
        hasNewData = true;
      }
    }
    if (movieRes.status === 'fulfilled') {
      const items = extractItems(movieRes.value);
      if (items.length > 0) {
        cachedMovies = items;
        hasNewData = true;
      }
    }
    if (seriesRes.status === 'fulfilled') {
      const items = extractItems(seriesRes.value);
      if (items.length > 0) {
        cachedSeries = items;
        hasNewData = true;
      }
    }

    if (hasNewData) {
      try {
        localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify({
          trending: cachedTrending,
          movies: cachedMovies,
          series: cachedSeries
        }));
      } catch (_) {}
    }

    renderFilteredContent(container, currentFilter);
  } catch (err) {
    console.warn('Gagal memuat katalog film live:', err);
    if (cachedTrending.length === 0 && cachedMovies.length === 0) {
      loadFromStorageCache();
    }
    renderFilteredContent(container, currentFilter);
  } finally {
    isFetching = false;
  }
}

function mapCatalogToMediaItem(item: FilmSeriesCatalogItem, defaultType: 'movie' | 'series' = 'movie'): MediaItem {
  const isMovie = item.contentType === 'movie' || item.type === 'movie' || (!item.contentType && defaultType === 'movie');

  let poster = item.poster || item.thumbnail || '';
  if (!poster && item.posterPath) {
    poster = item.posterPath.startsWith('http')
      ? item.posterPath
      : `https://image.tmdb.org/t/p/w500${item.posterPath}`;
  }

  let backdrop = item.backdrop || '';
  if (!backdrop && item.backdropPath) {
    backdrop = item.backdropPath.startsWith('http')
      ? item.backdropPath
      : `https://image.tmdb.org/t/p/w1280${item.backdropPath}`;
  } else if (!backdrop) {
    backdrop = poster;
  }

  const rawRating = item.rating || item.voteAverage;
  const ratingStr = rawRating ? String(rawRating) : '8.2';

  const rawYear = item.year || (item.releaseDate ? String(item.releaseDate).slice(0, 4) : '2024');

  return {
    id: item._id || item.id || item.slug,
    title: item.title,
    url: isMovie ? `/movie/${item.slug}` : `/series/${item.slug}`,
    slug: item.slug,
    poster,
    backdrop,
    type: isMovie ? 'movie' : 'series',
    typeName: isMovie ? 'Film' : 'Serial TV',
    status: item.status || 'Rilis',
    rating: ratingStr,
    year: String(rawYear),
    quality: item.quality || 'HD',
    synopsis: item.overview || item.synopsis || '',
    genres: Array.isArray(item.genres)
      ? item.genres.map(g => (typeof g === 'string' ? g : g.name || ''))
      : [],
    source: 'film'
  };
}

function renderFilteredContent(container: HTMLElement, filter: FilmSubFilter): void {
  container.innerHTML = '';

  let list: FilmSeriesCatalogItem[] = [];
  if (filter === 'trending') {
    list = [...cachedTrending];
  } else if (filter === 'film') {
    list = [...cachedMovies];
  } else if (filter === 'series') {
    list = [...cachedSeries];
  } else if (filter === 'kdrama') {
    list = [...cachedSeries].filter(s =>
      (s.country && s.country.toLowerCase().includes('korea')) ||
      (s.genres && s.genres.some((g: any) => (typeof g === 'string' ? g : g.name || '').toLowerCase().includes('drama')))
    );
  } else {
    // All
    list = cachedTrending.length > 0 ? cachedTrending : [...cachedMovies, ...cachedSeries];
  }

  if (list.length === 0) {
    list = [...FALLBACK_TRENDING];
  }

  if (list.length === 0) {
    renderEmptyState(container);
    return;
  }

  const mediaItems = list.map(item => mapCatalogToMediaItem(item));

  // 1. Hero Billboard
  const featured = mediaItems[0];
  renderHeroBillboard(container, featured);

  // 2. Sub-Filter Pills Bar langsung di bawah banner film
  renderFilterPillsBar(container);

  // 3. Continue Watching (Film/Series from history)
  const historyItems = historyStorage.getAll();
  const continueItems = historyItems
    .filter(h => (h.type === 'movie' || h.type === 'series') && (h.currentTime || 0) > 0)
    .map(h => ({
      id: h.id,
      title: h.title,
      url: h.url || '',
      slug: h.id,
      poster: h.poster || '',
      type: h.type || 'movie',
      status: 'Tersimpan',
      rating: '8.4',
      progress: Math.min(100, Math.round(((h.currentTime || 0) / (h.duration || 1)) * 100)),
      lastEpisode: h.episodeTitle || 'Film Lengkap',
      genres: ['Lanjutkan Menonton']
    } as any));

  if (continueItems.length > 0) {
    renderCarouselRow(container, {
      id: 'continue-watching-film',
      title: 'Lanjutkan Menonton',
      cardType: 'continue',
      items: continueItems
    });
  }

  // 3. Trending Row
  if (cachedTrending.length > 0) {
    renderCarouselRow(container, {
      id: 'trending-row',
      title: 'Sedang Trending Minggu Ini',
      cardType: 'poster',
      items: cachedTrending.map(i => mapCatalogToMediaItem(i))
    });
  }

  // 4. Movies Row
  if (filter === 'all' || filter === 'film') {
    if (cachedMovies.length > 0) {
      renderCarouselRow(container, {
        id: 'movies-row',
        title: 'Film Layar Lebar Terpopuler',
        cardType: 'poster',
        items: cachedMovies.map(i => mapCatalogToMediaItem(i, 'movie'))
      });
    }
  }

  // 5. TV Series Row
  if (filter === 'all' || filter === 'series') {
    if (cachedSeries.length > 0) {
      renderCarouselRow(container, {
        id: 'series-row',
        title: 'Serial TV Paling Banyak Ditonton',
        cardType: 'poster',
        items: cachedSeries.map(i => mapCatalogToMediaItem(i, 'series'))
      });
    }
  }
}

function renderEmptyState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="empty-state">
      <div class="fallback-title">Koleksi Sedang Disiapkan</div>
      <div class="fallback-desc">Server sedang memperbarui data film dan serial TV terbaru.</div>
      <button class="action-btn primary" id="btn-refresh-film">Muat Ulang</button>
    </div>
  `;
  container.querySelector('#btn-refresh-film')?.addEventListener('click', () => {
    fetchLiveFilmData(container);
  });
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="error-state">
      <div class="fallback-title">Gagal Memuat Film</div>
      <div class="fallback-desc">Terjadi kendala saat menghubungkan ke server film. Silakan periksa koneksi internet Anda.</div>
      <button class="action-btn primary" id="btn-retry-film">Coba Lagi</button>
    </div>
  `;
  container.querySelector('#btn-retry-film')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container);
  });
}
