/**
 * KEIOL Mobile - View 2: Film & Serial
 * Dual-Source Streaming: LK21 (Primary) + Idlix (Backup)
 * Includes Genre Filter Sync, Per-User Idlix Login/Profile, K-Drama filter fix, and Continue Watching.
 */

import { filmSeriesService } from '../services/filmSeriesService';
import { lk21Service, LK21_GENRES } from '../services/lk21Service';
import { historyStorage } from '../storage/historyStorage';
import { FilmSeriesCatalogItem, MediaItem } from '../types';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';
import { showToast } from '../components/toast';

type FilmSourceMode = 'lk21' | 'idlix';
type FilmSubFilter = 'all' | 'film' | 'series' | 'kdrama' | 'trending';

const STORAGE_CACHE_KEY_LK21 = 'keiol_cached_lk21_catalog_v1';
const STORAGE_CACHE_KEY_IDLIX = 'keiol_cached_film_catalog';
const SOURCE_PREF_KEY = 'keiol_film_source_pref';

let activeSource: FilmSourceMode = (() => {
  try {
    const saved = localStorage.getItem(SOURCE_PREF_KEY);
    return saved === 'idlix' ? 'idlix' : 'lk21';
  } catch {
    return 'lk21';
  }
})();

let currentFilter: FilmSubFilter = 'all';
let selectedGenre = '';

let cachedTrending: FilmSeriesCatalogItem[] = [];
let cachedMovies: FilmSeriesCatalogItem[] = [];
let cachedSeries: FilmSeriesCatalogItem[] = [];
let cachedKoreaSeries: FilmSeriesCatalogItem[] = [];
let cachedGenreResults: FilmSeriesCatalogItem[] = [];
let idlixGenres: Array<{ name: string; slug: string }> = [];
let currentIdlixUser: any = null;
let isFetching = false;

function getCacheKey(): string {
  return activeSource === 'lk21' ? STORAGE_CACHE_KEY_LK21 : STORAGE_CACHE_KEY_IDLIX;
}

function loadFromStorageCache(): void {
  cachedTrending = [];
  cachedMovies = [];
  cachedSeries = [];
  cachedKoreaSeries = [];
  try {
    const raw = localStorage.getItem(getCacheKey());
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.trending)) cachedTrending = parsed.trending;
      if (Array.isArray(parsed.movies)) cachedMovies = parsed.movies;
      if (Array.isArray(parsed.series)) cachedSeries = parsed.series;
      if (Array.isArray(parsed.koreaSeries)) cachedKoreaSeries = parsed.koreaSeries;
    }
  } catch (_) {}
}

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

  if (activeSource === 'idlix') {
    filmSeriesService.getCurrentUser().then((u) => {
      currentIdlixUser = u;
      updateAccountBannerInPlace(contentArea);
    }).catch(() => {});
  }

  if (cachedTrending.length > 0 || cachedMovies.length > 0 || cachedSeries.length > 0) {
    renderFilteredContent(contentArea, currentFilter);
    fetchLiveFilmData(contentArea, false);
  } else {
    renderLoadingSkeleton(contentArea);
    fetchLiveFilmData(contentArea, true);
  }
}

function renderSourceAndAccountHeader(container: HTMLElement): void {
  const bar = document.createElement('div');
  bar.style.cssText = `
    padding: calc(var(--top-bar-height) + var(--safe-top) + 12px) max(20px, calc(var(--safe-left) + 20px)) 6px max(20px, calc(var(--safe-right) + 20px));
    display: flex;
    flex-direction: column;
    gap: 10px;
  `;

  const genresList = activeSource === 'lk21'
    ? LK21_GENRES
    : idlixGenres.length > 0
      ? idlixGenres
      : LK21_GENRES;

  bar.innerHTML = `
    <div style="display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;">
      <!-- Dual-Source Switcher (PC v2.3.0 Parity) -->
      <div style="display: inline-flex; background: #1e1e1e; border: 1px solid rgba(255,255,255,0.12); border-radius: 10px; padding: 3px; gap: 4px;">
        <button
          class="film-source-switch-btn"
          data-source="lk21"
          style="
            min-height: 44px;
            padding: 0 14px;
            border-radius: 8px;
            border: none;
            font-size: 12.5px;
            font-weight: 700;
            cursor: pointer;
            background: ${activeSource === 'lk21' ? 'var(--accent-red, #E50914)' : 'transparent'};
            color: ${activeSource === 'lk21' ? '#FFFFFF' : '#B3B3B3'};
            display: inline-flex;
            align-items: center;
            gap: 6px;
          "
        >
          <span>Sumber Utama</span>
          <span style="font-size: 10px; padding: 2px 5px; border-radius: 4px; background: rgba(0,0,0,0.35);">1080p</span>
        </button>
        <button
          class="film-source-switch-btn"
          data-source="idlix"
          style="
            min-height: 44px;
            padding: 0 14px;
            border-radius: 8px;
            border: none;
            font-size: 12.5px;
            font-weight: 700;
            cursor: pointer;
            background: ${activeSource === 'idlix' ? 'var(--accent-red, #E50914)' : 'transparent'};
            color: ${activeSource === 'idlix' ? '#FFFFFF' : '#B3B3B3'};
            display: inline-flex;
            align-items: center;
            gap: 6px;
          "
        >
          <span>Backup</span>
        </button>
      </div>

      <!-- Genre Filter Dropdown (Synced Across Sources) -->
      <select
        id="film-genre-select"
        aria-label="Filter genre film"
        style="
          min-height: 44px;
          background: #1e1e1e;
          border: 1px solid rgba(255,255,255,0.14);
          border-radius: 8px;
          color: #FFFFFF;
          padding: 0 12px;
          font-size: 12.5px;
          font-weight: 600;
          max-width: 170px;
        "
      >
        <option value="">Semua Genre</option>
        ${genresList.map((g) => `
          <option value="${escapeHtml(g.slug)}" ${selectedGenre === g.slug ? 'selected' : ''}>
            ${escapeHtml(g.name)}
          </option>
        `).join('')}
      </select>
    </div>

    ${activeSource === 'idlix' ? `
      <div id="idlix-account-bar" style="
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        background: #1a1a1a;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 10px;
        padding: 10px 14px;
      ">
        <div style="min-width: 0;">
          <div style="font-size: 12.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${currentIdlixUser ? `Akun: ${escapeHtml(currentIdlixUser.username || currentIdlixUser.email)}` : 'Mode Tamu (720p)'}
          </div>
          <div style="font-size: 11px; color: #B3B3B3;">
            ${currentIdlixUser ? 'Sesi pribadi aktif hingga 1080p' : 'Masuk akun pribadi untuk streaming 1080p'}
          </div>
        </div>
        <div style="display: flex; gap: 6px; flex-shrink: 0;">
          ${currentIdlixUser ? `
            <button id="btn-film-logout" class="action-btn secondary" style="min-height: 44px; padding: 0 12px; font-size: 12px;">Keluar</button>
          ` : `
            <button id="btn-film-login" class="action-btn primary" style="min-height: 44px; padding: 0 14px; font-size: 12px;">Masuk</button>
          `}
        </div>
      </div>
    ` : ''}
  `;

  bar.querySelectorAll('.film-source-switch-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextSrc = btn.getAttribute('data-source') as FilmSourceMode;
      if (nextSrc && nextSrc !== activeSource) {
        activeSource = nextSrc;
        try {
          localStorage.setItem(SOURCE_PREF_KEY, nextSrc);
        } catch (_) {}
        cachedGenreResults = [];
        loadFromStorageCache();
        if (activeSource === 'idlix') {
          filmSeriesService.getCurrentUser().then((u) => {
            currentIdlixUser = u;
            updateAccountBannerInPlace(container);
          }).catch(() => {});
        }
        renderLoadingSkeleton(container);
        fetchLiveFilmData(container, true);
      }
    });
  });

  const genreSelect = bar.querySelector('#film-genre-select') as HTMLSelectElement | null;
  genreSelect?.addEventListener('change', async () => {
    selectedGenre = genreSelect.value;
    if (!selectedGenre) {
      cachedGenreResults = [];
      renderFilteredContent(container, currentFilter);
      return;
    }
    renderLoadingSkeleton(container);
    await fetchByGenre(container, selectedGenre);
  });

  bar.querySelector('#btn-film-login')?.addEventListener('click', () => {
    openIdlixLoginModal(() => {
      updateAccountBannerInPlace(container);
      fetchLiveFilmData(container, true);
    });
  });

  bar.querySelector('#btn-film-logout')?.addEventListener('click', async () => {
    await filmSeriesService.logout();
    currentIdlixUser = null;
    showToast('Berhasil keluar dari akun', 'info');
    renderFilteredContent(container, currentFilter);
  });

  container.appendChild(bar);
}

function updateAccountBannerInPlace(container: HTMLElement): void {
  const bar = container.querySelector('#idlix-account-bar');
  if (bar) {
    renderFilteredContent(container, currentFilter);
  }
}

export function openIdlixLoginModal(onSuccess?: () => void): void {
  document.getElementById('idlix-login-modal-overlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'idlix-login-modal-overlay';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.85);
    z-index: 1200;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  `;

  overlay.innerHTML = `
    <div style="
      width: 100%;
      max-width: 380px;
      background: #1b1b1b;
      border: 1px solid rgba(255,255,255,0.14);
      border-radius: 14px;
      padding: 22px;
      color: #FFFFFF;
    ">
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;">
        <h3 style="font-size: 16px; font-weight: 800;">Masuk Akun Film &amp; Series</h3>
        <button id="btn-close-login-modal" class="icon-btn" aria-label="Tutup" style="min-width: 44px; min-height: 44px;">✕</button>
      </div>
      <p style="font-size: 12.5px; color: #B3B3B3; margin-bottom: 14px; line-height: 1.45;">
        Masuk dengan akun pribadi Anda untuk akses kualitas penuh hingga 1080p dan sesi terisolasi di perangkat ini.
      </p>
      <div id="login-modal-err" style="display: none; background: rgba(229,9,20,0.15); border: 1px solid rgba(229,9,20,0.5); color: #ff8a8a; font-size: 12px; padding: 8px 10px; border-radius: 8px; margin-bottom: 12px;"></div>
      <form id="film-login-form" style="display: flex; flex-direction: column; gap: 12px;">
        <input id="film-login-id" type="text" placeholder="Username atau Email" required style="min-height: 44px; padding: 0 12px; background: #262626; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; color: #FFF; font-size: 14px;" />
        <input id="film-login-pw" type="password" placeholder="Kata Sandi" required style="min-height: 44px; padding: 0 12px; background: #262626; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px; color: #FFF; font-size: 14px;" />
        <button type="submit" id="btn-submit-film-login" class="action-btn primary" style="min-height: 44px; font-weight: 700;">Masuk Sekarang</button>
      </form>
      <button id="btn-open-register-web" class="action-btn secondary" style="width: 100%; min-height: 44px; margin-top: 10px; font-size: 12.5px;">
        Buat Akun Baru di Web
      </button>
    </div>
  `;

  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  overlay.querySelector('#btn-close-login-modal')?.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  overlay.querySelector('#btn-open-register-web')?.addEventListener('click', () => {
    window.open('https://z3.idlixku.com/', '_blank', 'noopener');
  });

  const form = overlay.querySelector('#film-login-form') as HTMLFormElement;
  form?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const idInput = (overlay.querySelector('#film-login-id') as HTMLInputElement).value.trim();
    const pwInput = (overlay.querySelector('#film-login-pw') as HTMLInputElement).value;
    const errEl = overlay.querySelector('#login-modal-err') as HTMLElement;
    const submitBtn = overlay.querySelector('#btn-submit-film-login') as HTMLButtonElement;

    errEl.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Memproses...';
    try {
      const res = await filmSeriesService.login(idInput, pwInput, false);
      currentIdlixUser = res.user;
      showToast(`Selamat datang, ${res.user?.username || idInput}!`, 'success');
      close();
      onSuccess?.();
    } catch (err: any) {
      errEl.textContent = err?.message || 'Login gagal. Periksa kembali kredensial Anda.';
      errEl.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Masuk Sekarang';
    }
  });
}

function renderFilterPillsBar(container: HTMLElement): void {
  const pillsBar = document.createElement('div');
  pillsBar.className = 'filter-pills-bar';

  const filterOptions: { id: FilmSubFilter; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'film', label: 'Film Layar Lebar' },
    { id: 'series', label: 'Serial TV' },
    { id: 'kdrama', label: 'K-Drama' },
    { id: 'trending', label: 'Trending' },
  ];

  pillsBar.innerHTML = filterOptions
    .map(
      (opt) => `
    <button class="filter-pill ${opt.id === currentFilter ? 'active' : ''}" data-filter="${opt.id}">
      ${opt.label}
    </button>
  `,
    )
    .join('');

  pillsBar.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const selected = btn.getAttribute('data-filter') as FilmSubFilter;
      if (selected && selected !== currentFilter) {
        currentFilter = selected;
        selectedGenre = '';
        cachedGenreResults = [];
        renderFilteredContent(container, currentFilter);
      }
    });
  });

  container.appendChild(pillsBar);
}

function renderLoadingSkeleton(container: HTMLElement): void {
  container.innerHTML = `
    <div style="height: 50vh; width: 100%; border-radius: 0 0 16px 16px;" class="skeleton"></div>
  `;
  renderCarouselSkeleton(container, 'Sedang Populer & Trending', 'poster', 4);
  renderCarouselSkeleton(container, 'Film Layar Lebar Terbaru', 'poster', 4);
}

async function fetchByGenre(container: HTMLElement, genreSlug: string): Promise<void> {
  try {
    if (activeSource === 'lk21') {
      const [mRes, sRes] = await Promise.allSettled([
        lk21Service.getMovies({ page: 1, genre: genreSlug }),
        lk21Service.getSeries({ page: 1, genre: genreSlug }),
      ]);
      const mItems = mRes.status === 'fulfilled' ? extractItems(mRes.value) : [];
      const sItems = sRes.status === 'fulfilled' ? extractItems(sRes.value) : [];
      cachedGenreResults = [...mItems, ...sItems];
    } else {
      const [mRes, sRes] = await Promise.allSettled([
        filmSeriesService.getMovies({ page: 1, limit: 24, genre: genreSlug }),
        filmSeriesService.getSeries({ page: 1, limit: 24, genre: genreSlug }),
      ]);
      const mItems = mRes.status === 'fulfilled' ? extractItems(mRes.value).map((i) => ({ ...i, contentType: 'movie' })) : [];
      const sItems = sRes.status === 'fulfilled' ? extractItems(sRes.value).map((i) => ({ ...i, contentType: 'tv_series' })) : [];
      cachedGenreResults = [...mItems, ...sItems];
    }
    renderFilteredContent(container, currentFilter);
  } catch (err) {
    console.warn('Gagal memfilter genre:', err);
    renderErrorState(container);
  }
}

async function fetchLiveFilmData(container: HTMLElement, _isInitial = false): Promise<void> {
  if (isFetching) return;
  isFetching = true;

  try {
    if (activeSource === 'lk21') {
      const home = await lk21Service.getHome();
      cachedTrending = home.trending.length > 0 ? home.trending : home.featured;
      cachedMovies = home.movies;
      cachedSeries = home.series;
      cachedKoreaSeries = home.koreaSeries;
    } else {
      const [trendRes, movieRes, seriesRes, filtersRes] = await Promise.allSettled([
        filmSeriesService.getTrending({ page: 1, limit: 24 }),
        filmSeriesService.getMovies({ page: 1, limit: 24, sort: 'views' }),
        filmSeriesService.getSeries({ page: 1, limit: 24, sort: 'views' }),
        filmSeriesService.getFilterOptions('movies'),
      ]);

      if (trendRes.status === 'fulfilled') cachedTrending = extractItems(trendRes.value);
      if (movieRes.status === 'fulfilled') cachedMovies = extractItems(movieRes.value);
      if (seriesRes.status === 'fulfilled') cachedSeries = extractItems(seriesRes.value);
      if (filtersRes.status === 'fulfilled' && Array.isArray(filtersRes.value?.genres)) {
        idlixGenres = filtersRes.value.genres;
      }

      if (cachedTrending.length === 0 && (cachedMovies.length > 0 || cachedSeries.length > 0)) {
        cachedTrending = [
          ...cachedMovies.slice(0, 12).map((m) => ({ ...m, contentType: 'movie' as const })),
          ...cachedSeries.slice(0, 12).map((s) => ({ ...s, contentType: 'tv_series' as const })),
        ];
      }
    }

    try {
      localStorage.setItem(
        getCacheKey(),
        JSON.stringify({
          trending: cachedTrending,
          movies: cachedMovies,
          series: cachedSeries,
          koreaSeries: cachedKoreaSeries,
        }),
      );
    } catch (_) {}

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
  container.innerHTML = '';
  renderSourceAndAccountHeader(container);
  const box = document.createElement('div');
  box.className = 'empty-state';
  box.style.cssText = 'padding: 40px 16px; text-align: center; color: #888;';
  box.innerHTML = `
    <div style="font-size: 16px; font-weight: 600; color: #FFF; margin-bottom: 8px;">Tidak Ada Konten Ditemukan</div>
    <div style="font-size: 13px; color: #B3B3B3; line-height: 1.5; margin-bottom: 20px;">
      Coba ganti filter atau beralih antara Sumber Utama dan Backup.
    </div>
    <button class="action-btn primary" id="btn-refresh-film" style="min-height: 44px; padding: 0 24px;">Muat Ulang</button>
  `;
  box.querySelector('#btn-refresh-film')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container, true);
  });
  container.appendChild(box);
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = '';
  renderSourceAndAccountHeader(container);
  const box = document.createElement('div');
  box.className = 'error-state';
  box.style.cssText = 'padding: 40px 16px; text-align: center; color: #888;';
  const altSource = activeSource === 'lk21' ? 'Backup' : 'Sumber Utama';
  box.innerHTML = `
    <div style="font-size: 16px; font-weight: 600; color: #FFF; margin-bottom: 8px;">Gagal Menghubungkan ke Server</div>
    <div style="font-size: 13px; color: #B3B3B3; line-height: 1.5; margin-bottom: 20px;">
      Koneksi ke sumber ${activeSource === 'lk21' ? 'Utama' : 'Backup'} sedang terkendala. Anda dapat mencoba ulang atau beralih ke ${altSource}.
    </div>
    <div style="display: flex; gap: 10px; justify-content: center; flex-wrap: wrap;">
      <button class="action-btn primary" id="btn-retry-film" style="min-height: 44px; padding: 0 20px;">Coba Lagi</button>
      <button class="action-btn secondary" id="btn-switch-alt-source" style="min-height: 44px; padding: 0 20px;">Gunakan ${altSource}</button>
    </div>
  `;
  box.querySelector('#btn-retry-film')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container, true);
  });
  box.querySelector('#btn-switch-alt-source')?.addEventListener('click', () => {
    activeSource = activeSource === 'lk21' ? 'idlix' : 'lk21';
    try {
      localStorage.setItem(SOURCE_PREF_KEY, activeSource);
    } catch (_) {}
    loadFromStorageCache();
    renderLoadingSkeleton(container);
    fetchLiveFilmData(container, true);
  });
  container.appendChild(box);
}

function mapCatalogToMediaItem(
  item: FilmSeriesCatalogItem,
  defaultType: 'movie' | 'series' = 'movie',
): MediaItem {
  const isSeries =
    item.contentType === 'tv_series' ||
    item.type === 'series' ||
    item.isSeries === true ||
    (!item.contentType && defaultType === 'series');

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
  const rawYear = item.year || (item.releaseDate ? String(item.releaseDate).slice(0, 4) : '');

  return {
    id: item._id || item.id || item.slug,
    title: item.title,
    url: isSeries ? `/series/${item.slug}` : `/movie/${item.slug}`,
    slug: item.slug,
    poster,
    backdrop,
    type: isSeries ? 'series' : 'movie',
    typeName: isSeries ? 'Serial TV' : 'Film',
    status: item.status || 'Rilis',
    rating: ratingStr,
    year: String(rawYear),
    quality: item.quality || 'HD',
    synopsis: item.overview || item.synopsis || '',
    genres: Array.isArray(item.genres)
      ? item.genres.map((g) => (typeof g === 'string' ? g : g.name || '')).filter(Boolean)
      : [],
    source: item.source || (activeSource === 'lk21' ? 'lk21' : 'film'),
  };
}

function renderFilteredContent(container: HTMLElement, filter: FilmSubFilter): void {
  container.innerHTML = '';

  const kdramaItems =
    cachedKoreaSeries.length > 0
      ? cachedKoreaSeries
      : [...cachedSeries].filter(
          (s) =>
            (s.country && s.country.toLowerCase().includes('korea')) ||
            (s.genres &&
              s.genres.some((g: any) =>
                (typeof g === 'string' ? g : g.name || '').toLowerCase().includes('drama'),
              )),
        );

  let list: FilmSeriesCatalogItem[] = [];
  if (selectedGenre && cachedGenreResults.length > 0) {
    list = [...cachedGenreResults];
  } else if (filter === 'trending') {
    list = [...cachedTrending];
  } else if (filter === 'film') {
    list = [...cachedMovies];
  } else if (filter === 'series') {
    list = [...cachedSeries];
  } else if (filter === 'kdrama') {
    list = kdramaItems;
  } else {
    list = cachedTrending.length > 0 ? cachedTrending : [...cachedMovies, ...cachedSeries];
  }

  if (list.length === 0) {
    renderEmptyState(container);
    return;
  }

  const mediaItems = list.map((item) =>
    mapCatalogToMediaItem(item, filter === 'series' || filter === 'kdrama' ? 'series' : 'movie'),
  );

  // 1. Hero Billboard
  renderHeroBillboard(container, mediaItems[0]);

  // 2. Source Switcher + Genre Select + Account Bar
  renderSourceAndAccountHeader(container);

  // 3. Filter Pills Bar
  renderFilterPillsBar(container);

  // 4. Genre filtered grid if active
  if (selectedGenre && cachedGenreResults.length > 0) {
    renderCarouselRow(container, {
      id: 'genre-filtered-row',
      title: `Genre: ${selectedGenre.toUpperCase()}`,
      cardType: 'poster',
      items: mediaItems,
    });
    return;
  }

  // 5. Continue Watching (Film/Series from history)
  const historyItems = historyStorage.getAll();
  const continueItems = historyItems
    .filter((h) => (h.type === 'movie' || h.type === 'series' || h.source === 'lk21' || h.source === 'film') && (h.currentTime || 0) > 0 && !h.completed)
    .map(
      (h) =>
        ({
          id: h.animeSlug || h.id,
          slug: h.animeSlug || h.id,
          title: h.animeTitle || h.title || 'Film',
          url: h.episodeUrl || h.url || '',
          poster: h.poster || '',
          backdropUrl: h.poster || '',
          type: h.type || 'movie',
          status: 'Tersimpan',
          rating: '8.4',
          progress: Math.min(100, Math.round(((h.currentTime || 0) / (h.duration || 1)) * 100)),
          currentEpisode: h.episodeTitle || 'Film Lengkap',
          source: h.source || activeSource,
        }) as any,
    );

  if (continueItems.length > 0) {
    renderCarouselRow(container, {
      id: 'continue-watching-film',
      title: 'Lanjutkan Menonton',
      cardType: 'continue',
      items: continueItems,
    });
  }

  if (filter === 'kdrama') {
    renderCarouselRow(container, {
      id: 'kdrama-row',
      title: 'Serial Korea & Drama Pilihan',
      cardType: 'poster',
      items: kdramaItems.map((i) => mapCatalogToMediaItem(i, 'series')),
    });
    return;
  }

  if ((filter === 'all' || filter === 'trending') && cachedTrending.length > 0) {
    renderCarouselRow(container, {
      id: 'trending-row',
      title: 'Sedang Trending Minggu Ini',
      cardType: 'poster',
      items: cachedTrending.map((i) => mapCatalogToMediaItem(i)),
    });
  }

  if ((filter === 'all' || filter === 'film') && cachedMovies.length > 0) {
    renderCarouselRow(container, {
      id: 'movies-row',
      title: 'Film Layar Lebar Terpopuler',
      cardType: 'poster',
      items: cachedMovies.map((i) => mapCatalogToMediaItem(i, 'movie')),
    });
  }

  if ((filter === 'all' || filter === 'series') && cachedSeries.length > 0) {
    renderCarouselRow(container, {
      id: 'series-row',
      title: 'Serial TV Paling Banyak Ditonton',
      cardType: 'poster',
      items: cachedSeries.map((i) => mapCatalogToMediaItem(i, 'series')),
    });
  }

  if (filter === 'all' && kdramaItems.length > 0) {
    renderCarouselRow(container, {
      id: 'kdrama-home-row',
      title: 'Drama Korea Terbaru',
      cardType: 'poster',
      items: kdramaItems.map((i) => mapCatalogToMediaItem(i, 'series')),
    });
  }
}

function escapeHtml(str: any): string {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}
