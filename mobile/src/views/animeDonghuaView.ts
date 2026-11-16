/**
 * KEIOL Mobile - View 1: Anime & Donghua
 * Menghubungkan langsung ke sumber live streaming anime dan donghua
 */

import { animeDonghuaService } from '../services/animeDonghuaService';
import { historyStorage } from '../storage/historyStorage';
import { MediaItem } from '../types';
import { renderHeroBillboard } from '../components/heroBillboard';
import { renderCarouselRow, renderCarouselSkeleton } from '../components/carouselRow';
import { showToast } from '../components/toast';

type AnimeSubFilter = 'all' | 'anime' | 'donghua' | 'schedule';

let currentFilter: AnimeSubFilter = 'all';

// In-memory cache for fast tab-switching
let cachedAnimeList: MediaItem[] = [];
let cachedDonghuaList: MediaItem[] = [];
let cachedScheduleData: any[] = [];
let isFetching = false;

export async function renderAnimeDonghuaView(container: HTMLElement): Promise<void> {
  container.innerHTML = '';

  // Render Sub-Filter Pills Bar
  renderFilterPillsBar(container);

  // Content Area
  const contentArea = document.createElement('div');
  contentArea.className = 'view-content-area';
  container.appendChild(contentArea);

  // If data already cached, render immediately
  if (cachedAnimeList.length > 0 || cachedDonghuaList.length > 0) {
    renderFilteredContent(contentArea, currentFilter);
  } else {
    // Show Loading Skeleton
    renderLoadingSkeleton(contentArea);
    await fetchLiveAnimeData(contentArea);
  }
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
    btn.addEventListener('click', async () => {
      const selected = btn.getAttribute('data-filter') as AnimeSubFilter;
      if (selected && selected !== currentFilter) {
        currentFilter = selected;
        pillsBar.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        const contentArea = container.querySelector('.view-content-area') as HTMLElement;
        if (contentArea) {
          if (cachedAnimeList.length === 0 && cachedDonghuaList.length === 0) {
            renderLoadingSkeleton(contentArea);
            await fetchLiveAnimeData(contentArea);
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
  renderCarouselSkeleton(container, 'Lanjutkan Menonton', 'continue', 3);
  renderCarouselSkeleton(container, 'Sedang Tayang (Ongoing)', 'poster', 4);
}

async function fetchLiveAnimeData(container: HTMLElement): Promise<void> {
  if (isFetching) return;
  isFetching = true;

  try {
    // Fetch live ongoing anime and donghua concurrently from real sources
    const [animeRes, donghuaRes] = await Promise.allSettled([
      animeDonghuaService.getOngoingAnime(1),
      animeDonghuaService.getOngoingDonghua(1)
    ]);

    if (animeRes.status === 'fulfilled' && animeRes.value.animeList) {
      cachedAnimeList = animeRes.value.animeList;
    }
    if (donghuaRes.status === 'fulfilled' && donghuaRes.value.animeList) {
      cachedDonghuaList = donghuaRes.value.animeList;
    }

    renderFilteredContent(container, currentFilter);
  } catch (err: any) {
    console.warn('Gagal memuat data live anime/donghua:', err);
    renderErrorState(container);
  } finally {
    isFetching = false;
  }
}

function renderFilteredContent(container: HTMLElement, filter: AnimeSubFilter): void {
  container.innerHTML = '';

  if (filter === 'schedule') {
    renderScheduleContent(container);
    return;
  }

  let items: MediaItem[] = [];
  if (filter === 'anime') {
    items = [...cachedAnimeList];
  } else if (filter === 'donghua') {
    items = [...cachedDonghuaList];
  } else {
    // Interleave or combine both sources
    items = [...cachedAnimeList, ...cachedDonghuaList];
  }

  if (items.length === 0) {
    renderEmptyState(container);
    return;
  }

  // 1. Hero Billboard (Featured item from live data)
  const featuredItem = items[0];
  renderHeroBillboard(container, featuredItem);

  // 2. Continue Watching from real storage
  const historyItems = historyStorage.getAll();
  const continueItems = historyItems
    .filter(h => (h.type === 'anime' || h.type === 'donghua') && (h.currentTime || 0) > 0)
    .map(h => ({
      id: h.id,
      title: h.title,
      url: h.episodeUrl || h.url || '',
      slug: h.id,
      poster: h.poster || '',
      type: h.type || 'anime',
      status: 'Ongoing',
      rating: '8.5',
      progress: Math.min(100, Math.round(((h.currentTime || 0) / (h.duration || 1)) * 100)),
      lastEpisode: h.episodeTitle || 'Episode 1',
      genres: ['Lanjutkan Menonton']
    } as any));

  if (continueItems.length > 0) {
    renderCarouselRow(container, {
      id: 'continue-watching',
      title: 'Lanjutkan Menonton',
      cardType: 'continue',
      items: continueItems
    });
  }

  // 3. Ongoing Live Stream Row (Anime / Donghua)
  if (filter === 'all' || filter === 'anime') {
    if (cachedAnimeList.length > 0) {
      renderCarouselRow(container, {
        id: 'ongoing-anime',
        title: 'Anime Sedang Tayang (Ongoing)',
        cardType: 'poster',
        seeAllAction: 'ongoing',
        items: cachedAnimeList
      });
    }
  }

  // 4. Donghua Populer Live Row
  if (filter === 'all' || filter === 'donghua') {
    if (cachedDonghuaList.length > 0) {
      renderCarouselRow(container, {
        id: 'ongoing-donghua',
        title: 'Donghua Terbaru & Sedang Rilis',
        cardType: 'poster',
        items: cachedDonghuaList
      });
    }
  }

  // 5. Rekomendasi Teratas (Top Releases)
  const topReleases = items.slice(1, 15);
  if (topReleases.length > 0) {
    renderCarouselRow(container, {
      id: 'top-releases',
      title: 'Rekomendasi Terpopuler',
      cardType: 'poster',
      items: topReleases
    });
  }
}

async function renderScheduleContent(container: HTMLElement): Promise<void> {
  container.innerHTML = `
    <div style="padding: 16px max(24px, calc(var(--safe-left) + 24px));">
      <h2 style="font-size: 20px; font-weight: 800; margin-bottom: 6px; color: #FFFFFF;">Jadwal Rilis Mingguan</h2>
      <p style="font-size: 13px; color: #B3B3B3; margin-bottom: 20px;">Jadwal rilis episode terbaru anime dan donghua setiap hari</p>
      <div id="schedule-loading" class="skeleton" style="height: 200px; width: 100%; border-radius: 12px;"></div>
    </div>
  `;

  try {
    if (cachedScheduleData.length === 0) {
      cachedScheduleData = await animeDonghuaService.getSchedule();
    }

    const loader = container.querySelector('#schedule-loading');
    if (loader) loader.remove();

    const scheduleListWrap = document.createElement('div');
    scheduleListWrap.style.cssText = 'padding: 0 max(24px, calc(var(--safe-left) + 24px)) 24px max(24px, calc(var(--safe-right) + 24px)); display: flex; flex-direction: column; gap: 18px;';

    if (!cachedScheduleData || cachedScheduleData.length === 0) {
      scheduleListWrap.innerHTML = `
        <div class="empty-state">
          <div class="fallback-title">Jadwal Belum Tersedia</div>
          <div class="fallback-desc">Data jadwal rilis mingguan sedang diperbarui oleh server.</div>
        </div>
      `;
      container.appendChild(scheduleListWrap);
      return;
    }

    scheduleListWrap.innerHTML = cachedScheduleData.map(dayItem => `
      <div style="background: #1c1c1c; border-radius: 12px; border: 1px solid rgba(255,255,255,0.08); overflow: hidden;">
        <div style="background: #252525; padding: 12px 16px; font-weight: 700; font-size: 15px; color: #E50914; display: flex; justify-content: space-between;">
          <span>${dayItem.day}</span>
          <span style="font-size: 12px; color: #808080; font-weight: 400;">${dayItem.animeList.length} Judul</span>
        </div>
        <div style="padding: 10px 16px; display: flex; flex-direction: column; gap: 8px;">
          ${dayItem.animeList.slice(0, 8).map((anime: any) => `
            <div class="schedule-anime-item" data-url="${anime.url || ''}" style="display: flex; justify-content: space-between; align-items: center; padding: 8px 0; border-bottom: 1px solid rgba(255,255,255,0.04); cursor: pointer;">
              <span style="color: #FFFFFF; font-size: 13.5px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 80%;">${anime.title}</span>
              <span style="color: #808080; font-size: 11px;">Lihat &rsaquo;</span>
            </div>
          `).join('')}
        </div>
      </div>
    `).join('');

    scheduleListWrap.querySelectorAll('.schedule-anime-item').forEach(el => {
      el.addEventListener('click', () => {
        const url = el.getAttribute('data-url');
        if (url) {
          window.dispatchEvent(new CustomEvent('keiol-open-detail', {
            detail: { url, slug: url.split('/').filter(Boolean).pop() }
          }));
        }
      });
    });

    container.appendChild(scheduleListWrap);
  } catch (err) {
    console.warn('Gagal memuat jadwal anime:', err);
    renderErrorState(container);
  }
}

function renderEmptyState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="empty-state">
      <div class="fallback-title">Belum Ada Konten</div>
      <div class="fallback-desc">Konten pada kategori ini sedang disiapkan oleh server.</div>
      <button class="action-btn primary" id="btn-refresh-anime">Muat Ulang</button>
    </div>
  `;
  container.querySelector('#btn-refresh-anime')?.addEventListener('click', () => {
    fetchLiveAnimeData(container);
  });
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="error-state">
      <div class="fallback-title">Gagal Terhubung ke Server</div>
      <div class="fallback-desc">Pastikan perangkat Anda terhubung ke internet untuk memuat katalog terbaru.</div>
      <button class="action-btn primary" id="btn-retry-anime">Coba Lagi</button>
    </div>
  `;
  container.querySelector('#btn-retry-anime')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    fetchLiveAnimeData(container);
  });
}
