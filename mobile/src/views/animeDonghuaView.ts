/**
 * KEIOL Mobile - View 1: Anime & Donghua
 */

import { mockAnimeDonghuaData } from '../data/mockData';
import { MediaItem } from '../types/media';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';
import { showToast } from '../components/toast';

type AnimeSubFilter = 'all' | 'anime' | 'donghua' | 'schedule';

let currentFilter: AnimeSubFilter = 'all';

export function renderAnimeDonghuaView(container: HTMLElement): void {
  container.innerHTML = '';

  // Render Sub-Filter Pills Bar
  renderFilterPillsBar(container);

  // Content Area
  const contentArea = document.createElement('div');
  contentArea.className = 'view-content-area';
  container.appendChild(contentArea);

  // Render with Initial Skeleton Loading State
  renderLoadingSkeleton(contentArea);

  // Simulate smooth data preparation
  setTimeout(() => {
    renderFilteredContent(contentArea, currentFilter);
  }, 180);
}

function renderFilterPillsBar(container: HTMLElement): void {
  const pillsBar = document.createElement('div');
  pillsBar.className = 'filter-pills-bar';

  const filterOptions: { id: AnimeSubFilter; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'anime', label: 'Anime' },
    { id: 'donghua', label: 'Donghua' },
    { id: 'schedule', label: 'Jadwal Rilis' }
  ];

  pillsBar.innerHTML = filterOptions.map(opt => `
    <button class="filter-pill ${opt.id === currentFilter ? 'active' : ''}" data-filter="${opt.id}">
      ${opt.label}
    </button>
  `).join('');

  pillsBar.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const selected = btn.getAttribute('data-filter') as AnimeSubFilter;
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

function renderFilteredContent(container: HTMLElement, filter: AnimeSubFilter): void {
  container.innerHTML = '';

  if (filter === 'schedule') {
    renderScheduleContent(container);
    return;
  }

  let data = mockAnimeDonghuaData;
  if (filter === 'anime') {
    data = mockAnimeDonghuaData.filter(i => i.type === 'anime');
  } else if (filter === 'donghua') {
    data = mockAnimeDonghuaData.filter(i => i.type === 'donghua');
  }

  if (data.length === 0) {
    renderEmptyState(container);
    return;
  }

  // 1. Hero Billboard
  const featuredItem = data[0];
  renderHeroBillboard(container, featuredItem);

  // 2. Continue Watching (16:9 cards)
  const continueItems = data.filter(i => (i.progress || 0) > 0);
  if (continueItems.length > 0) {
    renderCarouselRow(container, {
      id: 'continue-watching',
      title: 'Lanjutkan Menonton',
      cardType: 'continue',
      items: continueItems
    });
  }

  // 3. Ongoing Swimlane
  const ongoingItems = data.filter(i => i.status === 'Ongoing');
  renderCarouselRow(container, {
    id: 'ongoing-stream',
    title: filter === 'donghua' ? 'Donghua Sedang Tayang' : 'Anime Sedang Tayang (Ongoing)',
    cardType: 'poster',
    seeAllAction: 'ongoing',
    items: ongoingItems
  });

  // 4. Donghua Populer (if not filtered solely to anime)
  if (filter !== 'anime') {
    const donghuaItems = mockAnimeDonghuaData.filter(i => i.type === 'donghua');
    renderCarouselRow(container, {
      id: 'donghua-popular',
      title: 'Donghua Kultivasi Populer',
      cardType: 'poster',
      items: donghuaItems
    });
  }

  // 5. Top Rating
  const topRated = [...data].sort((a, b) => parseFloat(b.rating) - parseFloat(a.rating));
  renderCarouselRow(container, {
    id: 'top-rated',
    title: 'Top Rating Minggu Ini',
    cardType: 'poster',
    items: topRated
  });

  // 6. Genre: Aksi & Fantasi
  const actionItems = data.filter(i => i.genres.includes('Aksi') || i.genres.includes('Fantasi'));
  if (actionItems.length > 0) {
    renderCarouselRow(container, {
      id: 'action-fantasy',
      title: 'Pilihan Genre: Aksi & Petualangan',
      cardType: 'poster',
      items: actionItems
    });
  }
}

function renderScheduleContent(container: HTMLElement): void {
  const scheduleDays = [
    { day: 'Senin', items: ['Battle Through the Heavens', 'Soul Land 2'] },
    { day: 'Selasa', items: ['Renegade Immortal: Xian Ni'] },
    { day: 'Rabu', items: ['Solo Leveling: Arise'] },
    { day: 'Kamis', items: ['Frieren: Beyond Journey\'s End'] },
    { day: 'Jumat', items: ['Jujutsu Kaisen Season 2'] },
    { day: 'Sabtu', items: ['SPY x FAMILY Season 2'] },
    { day: 'Minggu', items: ['Shrouding the Heavens: Zhe Tian'] }
  ];

  const scheduleWrapper = document.createElement('div');
  scheduleWrapper.style.padding = '16px';

  scheduleWrapper.innerHTML = `
    <h3 style="font-size: 18px; font-weight: 700; margin-bottom: 12px; color: #FFFFFF;">
      Jadwal Rilis Episode Baru
    </h3>
    <div style="display: flex; flex-direction: column; gap: 10px;">
      ${scheduleDays.map(s => `
        <div style="background: #202020; border-radius: 8px; padding: 12px 16px; border: 1px solid rgba(255,255,255,0.08);">
          <div style="color: #E50914; font-weight: 700; font-size: 14px; margin-bottom: 4px;">${s.day}</div>
          <div style="color: #CCCCCC; font-size: 13px;">${s.items.join(', ')}</div>
        </div>
      `).join('')}
    </div>
  `;

  container.appendChild(scheduleWrapper);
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
      <div class="fallback-desc">Tidak ada judul untuk kategori yang dipilih saat ini.</div>
      <button class="action-btn secondary" id="btn-retry-anime">Muat Ulang</button>
    </div>
  `;

  container.querySelector('#btn-retry-anime')?.addEventListener('click', () => {
    currentFilter = 'all';
    showToast('Memperbarui daftar anime...', 'info');
    renderFilteredContent(container, 'all');
  });
}
