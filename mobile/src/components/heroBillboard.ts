/**
 * KEIOL Mobile - Netflix-Style Hero Billboard Component
 */

import { MediaItem } from '../types/media';
import { openDetailSheet } from './detailSheet';
import { showToast } from './toast';

export function renderHeroBillboard(
  container: HTMLElement,
  item: MediaItem,
  onPlay?: (item: MediaItem) => void
): void {
  const billboardEl = document.createElement('section');
  billboardEl.className = 'hero-billboard';

  const backdropSrc = item.backdrop || item.backdropUrl || item.poster || item.posterUrl || '';
  const isBookmarked = checkIsBookmarked(item.id || item.slug || '');
  const genresList = Array.isArray(item.genres)
    ? item.genres.map(g => (typeof g === 'string' ? g : g.name || '')).filter(Boolean)
    : [];

  billboardEl.innerHTML = `
    <img class="billboard-backdrop" src="${escapeHtml(backdropSrc)}" alt="${escapeHtml(item.title)}" loading="eager" />
    <div class="billboard-gradient-bottom"></div>

    <div class="billboard-content">
      <div class="billboard-badge">
        <svg viewBox="0 0 24 24" width="12" height="12" fill="currentColor">
          <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon>
        </svg>
        <span>Populer Minggu Ini</span>
      </div>

      <h1 class="billboard-title">${escapeHtml(item.title)}</h1>

      <div class="billboard-meta">
        ${item.rating ? `<span class="billboard-meta-tag rating">★ ${escapeHtml(item.rating)}</span>` : ''}
        ${item.year ? `<span class="billboard-meta-tag">${escapeHtml(item.year)}</span>` : ''}
        <span class="billboard-meta-tag quality">${escapeHtml(item.quality || 'HD')}</span>
        ${genresList.length > 0 ? `<span class="billboard-meta-tag">${escapeHtml(genresList.slice(0, 2).join(' • '))}</span>` : ''}
      </div>

      <div class="billboard-actions">
        <button id="btn-billboard-list" class="btn-billboard-action" aria-label="Daftar Saya">
          <svg id="billboard-list-icon" viewBox="0 0 24 24" width="22" height="22" fill="${isBookmarked ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2">
            ${isBookmarked
              ? '<polyline points="20 6 9 17 4 12"></polyline>'
              : '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>'}
          </svg>
          <span id="billboard-list-label">${isBookmarked ? 'Tersimpan' : 'Daftar Saya'}</span>
        </button>

        <button id="btn-billboard-play" class="btn-billboard-play" aria-label="Putar sekarang">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
            <polygon points="5 3 19 12 5 21 5 3"></polygon>
          </svg>
          <span>Putar</span>
        </button>

        <button id="btn-billboard-info" class="btn-billboard-action" aria-label="Info selengkapnya">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="16" x2="12" y2="12"></line>
            <line x1="12" y1="8" x2="12.01" y2="8"></line>
          </svg>
          <span>Info</span>
        </button>
      </div>
    </div>
  `;

  // Attach event handlers
  const playBtn = billboardEl.querySelector('#btn-billboard-play');
  playBtn?.addEventListener('click', () => {
    if (onPlay) {
      onPlay(item);
    } else {
      showToast(`Memutar ${item.title}...`, 'success');
      window.dispatchEvent(new CustomEvent('keiol-play-media', { detail: { media: item } }));
    }
  });

  const infoBtn = billboardEl.querySelector('#btn-billboard-info');
  infoBtn?.addEventListener('click', () => {
    openDetailSheet(item);
  });

  const listBtn = billboardEl.querySelector('#btn-billboard-list');
  listBtn?.addEventListener('click', () => {
    const listIcon = billboardEl.querySelector('#billboard-list-icon');
    const listLabel = billboardEl.querySelector('#billboard-list-label');

    const nextState = toggleBookmark(item.id);
    if (nextState) {
      if (listIcon) {
        listIcon.innerHTML = '<polyline points="20 6 9 17 4 12"></polyline>';
      }
      if (listLabel) listLabel.textContent = 'Tersimpan';
      showToast('Ditambahkan ke Daftar Saya', 'success');
    } else {
      if (listIcon) {
        listIcon.innerHTML = '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>';
      }
      if (listLabel) listLabel.textContent = 'Daftar Saya';
      showToast('Dihapus dari Daftar Saya', 'info');
    }
  });

  container.appendChild(billboardEl);
}

function checkIsBookmarked(id: string): boolean {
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

function escapeHtml(str: any): string {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}
