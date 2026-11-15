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

let currentFilter: FilmSubFilter = 'all';

let cachedTrending: FilmSeriesCatalogItem[] = [];
let cachedMovies: FilmSeriesCatalogItem[] = [];
let cachedSeries: FilmSeriesCatalogItem[] = [];
let isFetching = false;

export async function renderFilmSeriesView(container: HTMLElement): Promise<void> {
  container.innerHTML = '';

  // Render Sub-Filter Pills Bar
  renderFilterPillsBar(container);

  // Content Area
  const contentArea = document.createElement('div');
  contentArea.className = 'view-content-area';
  container.appendChild(contentArea);

  if (cachedTrending.length > 0 || cachedMovies.length > 0) {
    renderFilteredContent(contentArea, currentFilter);
  } else {
    renderLoadingSkeleton(contentArea);
    await fetchLiveFilmData(contentArea);
  }
}

function renderFilterPillsBar(container: HTMLElement): void {
  const pillsBar = document.createElement('div');
  pillsBar.className = 'filter-pills-bar';
  pillsBar.style.marginTop = 'calc(var(--top-bar-height) + var(--safe-top) + 12px)';
  pillsBar.style.marginBottom = '14px';
  pillsBar.style.padding = '4px max(20px, calc(var(--safe-left) + 20px))';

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
        pillsBar.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const contentArea = container.querySelector('.view-content-area') as HTMLElement;
        if (contentArea) {
          if (cachedTrending.length === 0 && cachedMovies.length === 0) {
            renderLoadingSkeleton(contentArea);
            await fetchLiveFilmData(contentArea);
          } else {
            renderFilteredContent(contentArea, currentFilter);
          }
        }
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

    if (trendRes.status === 'fulfilled' && trendRes.value.data) {
      cachedTrending = trendRes.value.data;
    }
    if (movieRes.status === 'fulfilled' && movieRes.value.data) {
      cachedMovies = movieRes.value.data;
    }
    if (seriesRes.status === 'fulfilled' && seriesRes.value.data) {
      cachedSeries = seriesRes.value.data;
    }

    renderFilteredContent(container, currentFilter);
  } catch (err) {
    console.warn('Gagal memuat katalog film live:', err);
    renderErrorState(container);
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
    renderEmptyState(container);
    return;
  }

  const mediaItems = list.map(item => mapCatalogToMediaItem(item));

  // 1. Hero Billboard
  const featured = mediaItems[0];
  renderHeroBillboard(container, featured);

  // 2. Continue Watching (Film/Series from history)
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
