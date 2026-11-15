/**
 * KEIOL Mobile - Top Bar and Search Overlay Component
 */

import { mockAnimeDonghuaData, mockFilmSeriesData } from '../data/mockData';
import { MediaItem } from '../types/media';
import { openDetailSheet } from './detailSheet';

export function initTopBar(): void {
  const topBar = document.getElementById('top-bar');
  const searchToggleBtn = document.getElementById('btn-search-toggle');
  const searchOverlay = document.getElementById('search-overlay');
  const searchCloseBtn = document.getElementById('btn-close-search');
  const searchInput = document.getElementById('global-search-input') as HTMLInputElement | null;
  const searchResults = document.getElementById('search-results');

  // Dynamic background styling on page scroll
  window.addEventListener('scroll', () => {
    if (window.scrollY > 40) {
      topBar?.classList.add('scrolled');
    } else {
      topBar?.classList.remove('scrolled');
    }
  }, { passive: true });

  // Open Search
  searchToggleBtn?.addEventListener('click', () => {
    if (!searchOverlay) return;
    searchOverlay.classList.remove('hidden');
    searchInput?.focus();
    renderSearchResults('', searchResults);
  });

  // Close Search
  searchCloseBtn?.addEventListener('click', () => {
    closeSearchOverlay();
  });

  // Debounced search input handler
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  searchInput?.addEventListener('input', () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const query = (searchInput.value || '').trim().toLowerCase();
      renderSearchResults(query, searchResults);
    }, 200);
  });
}

export function updateTopBarTitle(title: string): void {
  const titleEl = document.getElementById('tab-title');
  if (titleEl) {
    titleEl.textContent = title;
  }
}

function closeSearchOverlay(): void {
  const searchOverlay = document.getElementById('search-overlay');
  const searchInput = document.getElementById('global-search-input') as HTMLInputElement | null;
  if (searchOverlay) {
    searchOverlay.classList.add('hidden');
  }
  if (searchInput) {
    searchInput.value = '';
  }
}

function renderSearchResults(query: string, container: HTMLElement | null): void {
  if (!container) return;

  const allItems: MediaItem[] = [...mockAnimeDonghuaData, ...mockFilmSeriesData];

  if (!query) {
    // Show quick suggestions or trending
    container.innerHTML = `
      <div style="padding: 10px 4px 6px 4px; font-size: 12px; font-weight: 700; color: #888; text-transform: uppercase;">
        Pencarian Populer
      </div>
      ${allItems.slice(0, 5).map(item => renderSearchResultItemHtml(item)).join('')}
    `;
    attachSearchResultListeners(container, allItems);
    return;
  }

  const filtered = allItems.filter(item =>
    item.title.toLowerCase().includes(query) ||
    (item.originalTitle && item.originalTitle.toLowerCase().includes(query)) ||
    item.genres.some(g => g.toLowerCase().includes(query))
  );

  if (filtered.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <div class="fallback-icon">
          <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="11" cy="11" r="8"></circle>
            <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
          </svg>
        </div>
        <div class="fallback-title">Tidak ada hasil</div>
        <div class="fallback-desc">Kata kunci "${escapeHtml(query)}" tidak ditemukan. Coba gunakan judul lain.</div>
      </div>
    `;
    return;
  }

  container.innerHTML = filtered.map(item => renderSearchResultItemHtml(item)).join('');
  attachSearchResultListeners(container, allItems);
}

function renderSearchResultItemHtml(item: MediaItem): string {
  return `
    <div class="search-result-item" data-id="${escapeHtml(item.id)}" role="button" tabindex="0">
      <img class="search-result-thumb" src="${escapeHtml(item.posterUrl)}" alt="${escapeHtml(item.title)}" loading="lazy" />
      <div class="search-result-info">
        <div class="search-result-title">${escapeHtml(item.title)}</div>
        <div class="search-result-meta">
          <span style="color: #FFD700; font-weight: 700;">★ ${escapeHtml(item.rating)}</span>
          <span>${escapeHtml(item.year)}</span>
          <span class="billboard-meta-tag quality" style="font-size: 9px;">${escapeHtml(item.quality || 'HD')}</span>
          <span>${escapeHtml(item.genres[0] || '')}</span>
        </div>
      </div>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#7A7A7A" stroke-width="2">
        <polyline points="9 18 15 12 9 6"></polyline>
      </svg>
    </div>
  `;
}

function attachSearchResultListeners(container: HTMLElement, allItems: MediaItem[]): void {
  const resultRows = container.querySelectorAll('.search-result-item');
  resultRows.forEach(row => {
    row.addEventListener('click', () => {
      const id = row.getAttribute('data-id');
      const item = allItems.find(i => i.id === id);
      if (item) {
        closeSearchOverlay();
        openDetailSheet(item);
      }
    });
  });
}

function escapeHtml(str: string): string {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
