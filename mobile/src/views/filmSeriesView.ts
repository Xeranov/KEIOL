/**
 * KEIOL Mobile - View 2: Film & Serial
 */

import { mockFilmSeriesData } from '../data/mockData';
import { MediaItem } from '../types/media';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';
import { showToast } from '../components/toast';

type FilmSubFilter = 'all' | 'film' | 'series' | 'kdrama' | 'trending';

let currentFilter: FilmSubFilter = 'all';

export function renderFilmSeriesView(container: HTMLElement): void {
  container.innerHTML = '';

  // Render Sub-Filter Pills Bar
  renderFilterPillsBar(container);

  // Content Area
  const contentArea = document.createElement('div');
  contentArea.className = 'view-content-area';
  container.appendChild(contentArea);

  // Loading skeleton placeholder
  renderLoadingSkeleton(contentArea);

  setTimeout(() => {
    renderFilteredContent(contentArea, currentFilter);
  }, 180);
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
    btn.addEventListener('click', () => {
      const selected = btn.getAttribute('data-filter') as FilmSubFilter;
      if (selected && selected !== currentFilter) {
        currentFilter = selected;
        pillsBar.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const contentArea = container.querySelector('.view-content-area') as HTMLElement;
        if (contentArea) {
          renderFilteredContent(contentArea, currentFilter);
        }
      }
    });
  });

  container.appendChild(pillsBar);
}

function renderLoadingSkeleton(container: HTMLElement): void {
  container.innerHTML = `
    <div style="height: 50vh; width: 100%;" class="skeleton"></div>
  `;
  renderCarouselSkeleton(container, 'Memuat Data...', 'continue', 3);
  renderCarouselSkeleton(container, 'Memuat Data...', 'poster', 4);
}

function renderFilteredContent(container: HTMLElement, filter: FilmSubFilter): void {
  container.innerHTML = '';

  let data = mockFilmSeriesData;
  if (filter === 'film') {
    data = mockFilmSeriesData.filter(i => i.type === 'film');
  } else if (filter === 'series') {
    data = mockFilmSeriesData.filter(i => i.type === 'series');
  } else if (filter === 'kdrama') {
    data = mockFilmSeriesData.filter(i => i.genres.includes('Romansa') || i.title.includes('Queen'));
  } else if (filter === 'trending') {
    data = [...mockFilmSeriesData].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating));
  }

  if (data.length === 0) {
    renderEmptyState(container);
    return;
  }

  // 1. Hero Billboard (Featured Film)
  const featuredItem = data[0];
  renderHeroBillboard(container, featuredItem);

  // 2. Continue Watching (16:9 cards)
  const continueItems = data.filter(i => (i.progress || 0) > 0);
  if (continueItems.length > 0) {
    renderCarouselRow(container, {
      id: 'film-continue-watching',
      title: 'Lanjutkan Menonton Film & Serial',
      cardType: 'continue',
      items: continueItems
    });
  }

  // 3. Film Populer Hari Ini
  const filmsOnly = mockFilmSeriesData.filter(i => i.type === 'film');
  renderCarouselRow(container, {
    id: 'film-popular',
    title: 'Film Layar Lebar Populer Hari Ini',
    cardType: 'poster',
    seeAllAction: 'film',
    items: filmsOnly
  });

  // 4. Serial TV Paling Populer
  const seriesOnly = mockFilmSeriesData.filter(i => i.type === 'series');
  renderCarouselRow(container, {
    id: 'series-popular',
    title: 'Serial TV & K-Drama Pilihan',
    cardType: 'poster',
    items: seriesOnly
  });

  // 5. Top Box Office & Rekomendasi
  const topRated = [...mockFilmSeriesData].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating));
  renderCarouselRow(container, {
    id: 'film-top-box-office',
    title: 'Rekomendasi Terbaik Minggu Ini',
    cardType: 'poster',
    items: topRated
  });
}

function renderEmptyState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="empty-state">
      <div class="fallback-icon">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="8" y1="12" x2="16" y2="12"></line>
        </svg>
      </div>
      <div class="fallback-title">Konten Tidak Ditemukan</div>
      <div class="fallback-desc">Tidak ada film atau serial untuk kategori ini.</div>
      <button class="action-btn secondary" id="btn-retry-film">Muat Ulang</button>
    </div>
  `;

  container.querySelector('#btn-retry-film')?.addEventListener('click', () => {
    currentFilter = 'all';
    showToast('Memperbarui daftar film...', 'info');
    renderFilteredContent(container, 'all');
  });
}
