/**
 * KEIOL Mobile - Horizontal Swimlanes / Carousel Rows
 */

import { CarouselSection, MediaItem } from '../types/media';
import { openDetailSheet } from './detailSheet';
import { showToast } from './toast';

export function renderCarouselRow(
  container: HTMLElement,
  section: CarouselSection,
  onItemClick?: (item: MediaItem) => void
): HTMLElement {
  const sectionEl = document.createElement('section');
  sectionEl.className = 'carousel-section';
  sectionEl.id = `section-${section.id}`;

  const hasItems = section.items && section.items.length > 0;

  sectionEl.innerHTML = `
    <div class="carousel-header">
      <h3 class="carousel-title">${escapeHtml(section.title)}</h3>
      ${section.seeAllAction ? `
        <button class="carousel-see-all" aria-label="Lihat semua ${escapeHtml(section.title)}">
          <span>Lihat Semua</span>
        </button>
      ` : ''}
    </div>

    ${hasItems ? `
      <div class="carousel-scroll">
        ${section.items.map(item => renderCardHtml(item, section.cardType)).join('')}
      </div>
    ` : `
      <div class="empty-state" style="min-height: 120px; padding: 20px 16px;">
        <p class="fallback-desc" style="margin-bottom: 0;">Belum ada konten untuk kategori ini.</p>
      </div>
    `}
  `;

  // Attach click listeners to cards
  if (hasItems) {
    const cardElements = sectionEl.querySelectorAll('.media-card-poster, .media-card-continue');
    cardElements.forEach(cardEl => {
      const mediaId = cardEl.getAttribute('data-id');
      const foundItem = section.items.find(i => (i.id || i.slug || i.url) === mediaId);

      if (foundItem) {
        cardEl.addEventListener('click', (e: Event) => {
          // If clicked specifically on the small info icon button in continue watching card
          const target = e.target as HTMLElement;
          const infoBtn = target.closest('.btn-card-info');
          if (infoBtn) {
            e.stopPropagation();
            openDetailSheet(foundItem);
            return;
          }

          if (onItemClick) {
            onItemClick(foundItem);
          } else {
            if (section.cardType === 'continue') {
              showToast(`Melanjutkan ${foundItem.title}...`, 'success');
              window.dispatchEvent(new CustomEvent('keiol-play-media', { detail: { media: foundItem } }));
            } else {
              openDetailSheet(foundItem);
            }
          }
        });
      }
    });

    // See all button listener
    const seeAllBtn = sectionEl.querySelector('.carousel-see-all');
    seeAllBtn?.addEventListener('click', () => {
      showToast(`Menampilkan semua ${section.title}`, 'info');
    });
  }

  container.appendChild(sectionEl);
  return sectionEl;
}

export function renderCarouselSkeleton(
  container: HTMLElement,
  title: string,
  cardType: 'poster' | 'continue' = 'poster',
  count: number = 4
): HTMLElement {
  const sectionEl = document.createElement('section');
  sectionEl.className = 'carousel-section';

  const cardWidth = cardType === 'continue' ? '220px' : '126px';
  const aspectRatio = cardType === 'continue' ? '16 / 9' : '2 / 3';

  sectionEl.innerHTML = `
    <div class="carousel-header">
      <div class="skeleton skeleton-title" style="width: 140px; height: 18px;"></div>
    </div>
    <div class="carousel-scroll">
      ${Array.from({ length: count }).map(() => `
        <div style="flex-shrink: 0; width: ${cardWidth};">
          <div class="skeleton" style="width: 100%; aspect-ratio: ${aspectRatio}; border-radius: 8px; margin-bottom: 6px;"></div>
          <div class="skeleton skeleton-text" style="width: 80%; height: 12px;"></div>
          <div class="skeleton skeleton-text" style="width: 50%; height: 10px;"></div>
        </div>
      `).join('')}
    </div>
  `;

  container.appendChild(sectionEl);
  return sectionEl;
}

function renderCardHtml(item: MediaItem, cardType: 'poster' | 'backdrop' | 'continue'): string {
  if (cardType === 'continue') {
    const progressPercent = Math.min(Math.max(item.progress || 35, 5), 100);
    const thumbImg = item.backdropUrl || item.backdrop || item.poster || item.posterUrl || '';
    const cardId = item.id || item.slug || item.url || '';

    return `
      <div class="media-card-continue" data-id="${escapeHtml(cardId)}" role="button" tabindex="0" aria-label="${escapeHtml(item.title)}">
        <div class="continue-thumb-wrapper">
          <img class="continue-thumb-img" src="${escapeHtml(thumbImg)}" alt="${escapeHtml(item.title)}" loading="lazy" />
          <div class="continue-play-overlay">
            <div class="continue-play-circle">
              <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor">
                <polygon points="5 3 19 12 5 21 5 3"></polygon>
              </svg>
            </div>
          </div>
          <div class="progress-bar-bg">
            <div class="progress-bar-fill" style="width: ${progressPercent}%;"></div>
          </div>
        </div>
        <div class="continue-card-info">
          <div class="continue-text-group">
            <div class="continue-card-title">${escapeHtml(item.title)}</div>
            <div class="continue-card-sub">${escapeHtml(item.currentEpisode || 'Episode Terbaru')}</div>
          </div>
          <button class="btn-card-info" aria-label="Info ${escapeHtml(item.title)}">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
              <circle cx="12" cy="12" r="10"></circle>
              <line x1="12" y1="16" x2="12" y2="12"></line>
              <line x1="12" y1="8" x2="12.01" y2="8"></line>
            </svg>
          </button>
        </div>
      </div>
    `;
  }

  // Default Poster Card (Ratio 2:3)
  const cardId = item.id || item.slug || item.url || '';
  return `
    <div class="media-card-poster" data-id="${escapeHtml(cardId)}" role="button" tabindex="0" aria-label="${escapeHtml(item.title)}">
      <div class="poster-thumb-wrapper">
        <img class="poster-thumb-img" src="${escapeHtml(item.poster || item.posterUrl || '')}" alt="${escapeHtml(item.title)}" loading="lazy" />
        <span class="card-badge-top">★ ${escapeHtml(item.rating || '8.0')}</span>
        <span class="card-badge-quality">${escapeHtml(item.quality || 'HD')}</span>
      </div>
      <div class="poster-card-info">
        <div class="poster-card-title">${escapeHtml(item.title)}</div>
        <div class="poster-card-sub">
          <span>${escapeHtml(item.year || '2024')}</span>
          <span>${escapeHtml(item.status || item.episode || 'Ongoing')}</span>
        </div>
      </div>
    </div>
  `;
}

function escapeHtml(str: any): string {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}
