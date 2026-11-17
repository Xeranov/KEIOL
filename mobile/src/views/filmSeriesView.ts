/**
 * KEIOL Mobile - View 2: Film & Serial
 * Menghubungkan langsung ke live streaming API film dan serial TV
 */

import { filmSeriesService } from '../services/filmSeriesService';
import { historyStorage } from '../storage/historyStorage';
import { FilmSeriesCatalogItem, MediaItem } from '../types';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';

type FilmSubFilter = 'all' | 'film' | 'series' | 'kdrama' | 'trending';

const STORAGE_CACHE_KEY = 'keiol_cached_film_catalog';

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

  loadFromStorageCache();

  if (cachedTrending.length > 0 || cachedMovies.length > 0) {
    // Tampilkan data live yang sudah tercache sebelumnya
    renderFilteredContent(contentArea, currentFilter);
    fetchLiveFilmData(contentArea, false);
  } else {
    // Belum ada data, tampilkan shimmer skeleton segera
    renderLoadingSkeleton(contentArea);
    fetchLiveFilmData(contentArea, true);
  }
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

async function fetchLiveFilmData(container: HTMLElement, isInitial = false): Promise<void> {
  if (isFetching) return;
  isFetching = true;

  try {
    const [trendRes, movieRes, seriesRes] = await Promise.allSettled([
      filmSeriesService.getTrending({ page: 1, limit: 24 }),
      filmSeriesService.getMovies({ page: 1, limit: 24, sort: 'views' }),
      filmSeriesService.getSeries({ page: 1, limit: 24, sort: 'views' })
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

    // Resiliensi silang: jika salah satu kategori kosong tapi kategori lain ada, isi agar katalog tidak kosong
    if (cachedTrending.length === 0 && (cachedMovies.length > 0 || cachedSeries.length > 0)) {
      cachedTrending = [
        ...cachedMovies.slice(0, 12).map(m => ({ ...m, contentType: 'movie' as const })),
        ...cachedSeries.slice(0, 12).map(s => ({ ...s, contentType: 'tv_series' as const }))
      ];
      hasNewData = true;
    }
    if (cachedMovies.length === 0 && cachedTrending.length > 0) {
      cachedMovies = cachedTrending.filter(i => i.contentType === 'movie');
      hasNewData = true;
    }
    if (cachedSeries.length === 0 && cachedTrending.length > 0) {
      cachedSeries = cachedTrending.filter(i => i.contentType === 'tv_series' || i.type === 'series');
      hasNewData = true;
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

    if (cachedTrending.length > 0 || cachedMovies.length > 0 || cachedSeries.length > 0) {
      renderFilteredContent(container, currentFilter);
    } else {
      renderEmptyState(container);
    }
  } catch (err) {
    console.warn('Gagal memuat katalog film live:', err);
    if (cachedTrending.length > 0 || cachedMovies.length > 0 || cachedSeries.length > 0) {
      renderFilteredContent(container, currentFilter);
    } else {
      renderErrorState(container);
    }
  } finally {
    isFetching = false;
  }
}

function renderEmptyState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="empty-state" style="padding: 40px 16px; text-align: center; color: #888;">
      <div style="font-size: 16px; font-weight: 600; color: #FFF; margin-bottom: 8px;">Katalog Sedang Dimuat Ulang</div>
      <div style="font-size: 13px; color: #AAA; line-height: 1.5; margin-bottom: 20px;">
        Pastikan koneksi internet, DNS Cloudflare (1.1.1.1), atau VPN Anda dalam keadaan aktif.
      </div>
      <button class="action-btn primary" id="btn-refresh-film" style="padding: 10px 24px; border-radius: 8px; font-size: 14px; background: #E50914; color: #FFF; border: none; font-weight: 700; cursor: pointer;">
        Muat Ulang Katalog
      </button>
    </div>
  `;
  container.querySelector('#btn-refresh-film')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container, true);
  });
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="error-state" style="padding: 40px 16px; text-align: center; color: #888;">
      <div style="font-size: 16px; font-weight: 600; color: #FFF; margin-bottom: 8px;">Gagal Menghubungkan ke Server</div>
      <div style="font-size: 13px; color: #AAA; line-height: 1.5; margin-bottom: 20px;">
        Terjadi kendala saat menghubungi server streaming. Pastikan DNS Cloudflare atau VPN aktif.
      </div>
      <button class="action-btn primary" id="btn-retry-film" style="padding: 10px 24px; border-radius: 8px; font-size: 14px; background: #E50914; color: #FFF; border: none; font-weight: 700; cursor: pointer;">
        Coba Lagi
      </button>
    </div>
  `;
  container.querySelector('#btn-retry-film')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container, true);
  });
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

  // 4. Trending Row
  if (cachedTrending.length > 0) {
    renderCarouselRow(container, {
      id: 'trending-row',
      title: 'Sedang Trending Minggu Ini',
      cardType: 'poster',
      items: cachedTrending.map(i => mapCatalogToMediaItem(i))
    });
  }

  // 5. Movies Row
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

  // 6. TV Series Row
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


