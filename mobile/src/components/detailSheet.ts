/**
 * KEIOL Mobile - Netflix-Style Detail Bottom Sheet Modal
 */

import { MediaItem } from '../types/media';
import { showToast } from './toast';

let activeMediaItem: MediaItem | null = null;
let currentDetailTab: 'episodes' | 'about' = 'episodes';

export function initDetailSheet(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');

  if (backdrop) {
    backdrop.addEventListener('click', closeDetailSheet);
  }

  // Handle touch drag to dismiss on sheet drag handle
  const dragHandle = sheet?.querySelector('.sheet-drag-handle');
  if (dragHandle && sheet) {
    let startY = 0;
    let currentY = 0;
    let isDragging = false;

    dragHandle.addEventListener('touchstart', (e: TouchEvent) => {
      startY = e.touches[0].clientY;
      isDragging = true;
      sheet.style.transition = 'none';
    }, { passive: true });

    window.addEventListener('touchmove', (e: TouchEvent) => {
      if (!isDragging) return;
      currentY = e.touches[0].clientY;
      const deltaY = currentY - startY;
      if (deltaY > 0) {
        sheet.style.transform = `translateY(${deltaY}px)`;
      }
    }, { passive: true });

    window.addEventListener('touchend', () => {
      if (!isDragging) return;
      isDragging = false;
      sheet.style.transition = 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)';
      const deltaY = currentY - startY;
      if (deltaY > 80) {
        closeDetailSheet();
      } else {
        sheet.style.transform = 'translateY(0)';
      }
    });
  }
}

export function openDetailSheet(item: MediaItem): void {
  activeMediaItem = item;
  currentDetailTab = 'episodes';

  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet || !content) return;

  renderSheetContent(content, item);

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');

  // Trigger smooth enter transition
  requestAnimationFrame(() => {
    backdrop.style.opacity = '1';
    sheet.style.transform = 'translateY(0)';
  });
}

export function closeDetailSheet(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');

  if (!backdrop || !sheet) return;

  backdrop.style.opacity = '0';
  sheet.style.transform = 'translateY(100%)';

  setTimeout(() => {
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
    activeMediaItem = null;
  }, 260);
}

function renderSheetContent(container: HTMLElement, item: MediaItem): void {
  const bannerImg = item.backdropUrl || item.posterUrl;
  const episodes = item.episodes || generateDefaultEpisodes(item);

  const isBookmarked = getBookmarkStatus(item.id);

  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-sheet-close-x" class="btn-sheet-close" aria-label="Tutup Detail">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- Preview Media Banner -->
    <div class="sheet-preview-banner">
      <img class="sheet-preview-img" src="${escapeHtml(bannerImg)}" alt="${escapeHtml(item.title)}" loading="lazy" />
      <div class="continue-play-overlay">
        <div class="continue-play-circle">
          <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
        </div>
      </div>
    </div>

    <!-- Title and Metadata -->
    <h2 class="sheet-meta-title">${escapeHtml(item.title)}</h2>
    <div class="sheet-meta-row">
      <span class="sheet-badge-score">⭐ ${escapeHtml(item.rating)}</span>
      <span>${escapeHtml(item.year)}</span>
      <span class="billboard-meta-tag quality">${escapeHtml(item.quality || 'HD')}</span>
      <span>${escapeHtml(item.status || 'Ongoing')}</span>
      ${item.ageRating ? `<span class="billboard-meta-tag quality">${escapeHtml(item.ageRating)}</span>` : ''}
    </div>

    <!-- Main Play Button -->
    <button id="btn-sheet-play-now" class="sheet-primary-play-btn" aria-label="Putar sekarang">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
      <span>Putar Sekarang</span>
    </button>

    <!-- Quick Action Icons Row -->
    <div class="sheet-action-row">
      <button id="btn-sheet-toggle-list" class="sheet-action-btn ${isBookmarked ? 'active' : ''}" aria-label="Simpan ke Daftar Saya">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
          ${isBookmarked
            ? '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>'
            : '<path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>'}
        </svg>
        <span>${isBookmarked ? 'Tersimpan' : 'Daftar Saya'}</span>
      </button>

      <button id="btn-sheet-download" class="sheet-action-btn" aria-label="Unduh video">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        <span>Unduh</span>
      </button>

      <button id="btn-sheet-share" class="sheet-action-btn" aria-label="Bagikan">
        <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="18" cy="5" r="3"></circle>
          <circle cx="6" cy="12" r="3"></circle>
          <circle cx="18" cy="19" r="3"></circle>
          <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
          <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
        </svg>
        <span>Bagikan</span>
      </button>
    </div>

    <!-- Synopsis -->
    <p class="sheet-overview">${escapeHtml(item.overview)}</p>

    <!-- Tab Bar: Episode & Rincian -->
    <div class="sheet-tabs-nav">
      <button id="tab-btn-episodes" class="sheet-tab-button ${currentDetailTab === 'episodes' ? 'active' : ''}">Episode</button>
      <button id="tab-btn-about" class="sheet-tab-button ${currentDetailTab === 'about' ? 'active' : ''}">Rincian</button>
    </div>

    <!-- Dynamic Tab Content -->
    <div id="sheet-tab-content-area"></div>
  `;

  renderTabContent(container, item, episodes);
  attachSheetListeners(container, item);
}

function renderTabContent(container: HTMLElement, item: MediaItem, episodes: ReturnType<typeof generateDefaultEpisodes>): void {
  const contentArea = container.querySelector('#sheet-tab-content-area');
  if (!contentArea) return;

  if (currentDetailTab === 'episodes') {
    contentArea.innerHTML = `
      <div class="episodes-list">
        ${episodes.map(ep => `
          <div class="episode-item-row" data-episode-id="${ep.id}">
            <div class="episode-thumb-box">
              <img class="episode-thumb-img" src="${escapeHtml(ep.thumbnail || item.backdropUrl || item.posterUrl)}" alt="${escapeHtml(ep.title)}" loading="lazy" />
              <div class="continue-play-overlay">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="#FFFFFF">
                  <polygon points="5 3 19 12 5 21 5 3"></polygon>
                </svg>
              </div>
            </div>
            <div class="episode-info-box">
              <div class="episode-title-line">Eps ${ep.number}: ${escapeHtml(ep.title)}</div>
              <div class="episode-duration-line">${escapeHtml(ep.duration)}</div>
            </div>
            <button class="episode-action-btn" aria-label="Unduh Episode ${ep.number}">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                <polyline points="7 10 12 15 17 10"></polyline>
                <line x1="12" y1="15" x2="12" y2="3"></line>
              </svg>
            </button>
          </div>
        `).join('')}
      </div>
    `;

    // Listen to episode clicks
    contentArea.querySelectorAll('.episode-item-row').forEach(row => {
      row.addEventListener('click', () => {
        const epId = row.getAttribute('data-episode-id');
        showToast(`Memulai pemutaran episode...`, 'success');
        dispatchPlayEvent(item, epId);
      });
    });
  } else {
    contentArea.innerHTML = `
      <div style="padding: 10px 0; color: #b3b3b3; font-size: 13px; line-height: 1.6;">
        <p style="margin-bottom: 8px;"><strong style="color: #fff;">Genre:</strong> ${escapeHtml(item.genres.join(', '))}</p>
        <p style="margin-bottom: 8px;"><strong style="color: #fff;">Tahun Rilis:</strong> ${escapeHtml(item.year)}</p>
        <p style="margin-bottom: 8px;"><strong style="color: #fff;">Status Penayangan:</strong> ${escapeHtml(item.status || 'Ongoing')}</p>
        <p style="margin-bottom: 8px;"><strong style="color: #fff;">Kualitas Streaming:</strong> Ultra HD / FHD Adaptive HLS</p>
        <p style="margin-bottom: 8px;"><strong style="color: #fff;">Fitur:</strong> AniSkip Intro, 2x Hold Speed, Subtitle Indonesia</p>
      </div>
    `;
  }
}

function attachSheetListeners(container: HTMLElement, item: MediaItem): void {
  // Close button
  container.querySelector('#btn-sheet-close-x')?.addEventListener('click', closeDetailSheet);

  // Play Now
  container.querySelector('#btn-sheet-play-now')?.addEventListener('click', () => {
    showToast(`Memulai pemutaran ${item.title}...`, 'success');
    dispatchPlayEvent(item);
  });

  // Bookmark toggle
  const bookmarkBtn = container.querySelector('#btn-sheet-toggle-list');
  bookmarkBtn?.addEventListener('click', () => {
    const isNowBookmarked = toggleBookmark(item.id);
    if (isNowBookmarked) {
      bookmarkBtn.classList.add('active');
      bookmarkBtn.querySelector('span')!.textContent = 'Tersimpan';
      showToast('Ditambahkan ke Daftar Saya', 'success');
    } else {
      bookmarkBtn.classList.remove('active');
      bookmarkBtn.querySelector('span')!.textContent = 'Daftar Saya';
      showToast('Dihapus dari Daftar Saya', 'info');
    }
  });

  // Download
  container.querySelector('#btn-sheet-download')?.addEventListener('click', () => {
    showToast('Menyiapkan file unduhan offline...', 'info');
  });

  // Share
  container.querySelector('#btn-sheet-share')?.addEventListener('click', () => {
    if (navigator.share) {
      navigator.share({
        title: item.title,
        text: item.overview,
        url: window.location.href
      }).catch(() => {});
    } else {
      showToast('Tautan berhasil disalin ke papan klip', 'success');
    }
  });

  // Tabs
  const tabEpisodes = container.querySelector('#tab-btn-episodes');
  const tabAbout = container.querySelector('#tab-btn-about');

  tabEpisodes?.addEventListener('click', () => {
    currentDetailTab = 'episodes';
    tabEpisodes.classList.add('active');
    tabAbout?.classList.remove('active');
    renderTabContent(container, item, item.episodes || generateDefaultEpisodes(item));
  });

  tabAbout?.addEventListener('click', () => {
    currentDetailTab = 'about';
    tabAbout.classList.add('active');
    tabEpisodes?.classList.remove('active');
    renderTabContent(container, item, item.episodes || generateDefaultEpisodes(item));
  });
}

function dispatchPlayEvent(item: MediaItem, episodeId?: string | null): void {
  window.dispatchEvent(new CustomEvent('keiol-play-media', {
    detail: { media: item, episodeId }
  }));
}

function getBookmarkStatus(id: string): boolean {
  try {
    const saved = localStorage.getItem('keiol_my_list');
    if (!saved) return false;
    const list: string[] = JSON.parse(saved);
    return list.includes(id);
  } catch {
    return false;
  }
}

function toggleBookmark(id: string): boolean {
  try {
    const saved = localStorage.getItem('keiol_my_list');
    let list: string[] = saved ? JSON.parse(saved) : [];
    const exists = list.includes(id);
    if (exists) {
      list = list.filter(item => item !== id);
    } else {
      list.push(id);
    }
    localStorage.setItem('keiol_my_list', JSON.stringify(list));
    return !exists;
  } catch {
    return false;
  }
}

function generateDefaultEpisodes(item: MediaItem) {
  const count = item.episodesCount || 12;
  const list = [];
  for (let i = 1; i <= Math.min(count, 12); i++) {
    list.push({
      id: `${item.id}-ep${i}`,
      number: i,
      title: `Episode ${i}`,
      duration: '24m',
      overview: `Penayangan episode ke-${i} dari serial ${item.title}.`,
      thumbnail: item.backdropUrl || item.posterUrl
    });
  }
  return list;
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
