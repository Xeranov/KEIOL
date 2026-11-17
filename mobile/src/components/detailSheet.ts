/**
 * KEIOL Mobile - Netflix-Style Detail Bottom Sheet Modal
 * Terhubung langsung ke live detail API anime, serial, film, dan komik
 */

import { animeDonghuaService } from '../services/animeDonghuaService';
import { filmSeriesService } from '../services/filmSeriesService';
import { komikService } from '../services/komikService';
import { MediaItem } from '../types';
import { showToast } from './toast';

let activeMediaItem: MediaItem | null = null;
let currentDetailTab: 'episodes' | 'about' = 'episodes';
let isFetchingDetails = false;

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

  // Listen for global open detail event
  window.addEventListener('keiol-open-detail', ((e: CustomEvent) => {
    if (e.detail) {
      openDetailSheet(e.detail);
    }
  }) as EventListener);
}

export async function openDetailSheet(item: MediaItem): Promise<void> {
  activeMediaItem = item;
  currentDetailTab = 'episodes';

  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet || !content) return;

  // Render initial sheet shell
  renderSheetContent(content, item);

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');

  requestAnimationFrame(() => {
    backdrop.style.opacity = '1';
    sheet.style.transform = 'translateY(0)';
  });

  // Fetch live full details & episode list asynchronously
  await fetchLiveDetails(item, content);
}

export function isDetailSheetOpen(): boolean {
  const sheet = document.getElementById('detail-sheet');
  return !!sheet && !sheet.classList.contains('hidden');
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

async function fetchLiveDetails(item: MediaItem, container: HTMLElement): Promise<void> {
  if (isFetchingDetails) return;
  isFetchingDetails = true;

  try {
    const slug = item.slug || item.id;
    const url = item.url || slug;

    if (item.type === 'anime' || item.type === 'donghua') {
      const details: any = await animeDonghuaService.getDetail(url);
      if (details) {
        item.synopsis = details.synopsis || item.synopsis;
        item.genres = details.genres || item.genres;
        item.status = details.status || item.status;
        item.rating = details.score || item.rating;
        const rawEpisodes = details.episodeList || details.episodes || [];
        item.episodes = rawEpisodes.map((ep: any, idx: number) => ({
          id: ep.url || ep.slug || `${item.id}-ep${idx + 1}`,
          number: idx + 1,
          title: ep.title,
          url: ep.url,
          streamUrl: '',
          duration: '24m',
          thumbnail: item.backdrop || item.poster
        }));

        renderSheetContent(container, item);
      }
    } else if (item.type === 'movie' || item.type === 'series') {
      const cleanSlug = (slug || '').replace(/^\/(?:movies?|series|watch)\//, '').replace(/\/+$/, '');
      if (item.type === 'series') {
        try {
          const [seriesDetail, episodesRes]: any = await Promise.allSettled([
            filmSeriesService.getSeriesDetail(cleanSlug),
            filmSeriesService.getSeasonEpisodes(cleanSlug, 1)
          ]);

          if (seriesDetail.status === 'fulfilled' && seriesDetail.value) {
            const sd = seriesDetail.value;
            item.synopsis = sd.overview || sd.synopsis || item.synopsis;
            if (sd.genres) {
              item.genres = Array.isArray(sd.genres) ? sd.genres.map((g: any) => (typeof g === 'string' ? g : g.name || '')) : item.genres;
            }
            if (sd.posterPath) item.poster = sd.posterPath.startsWith('http') ? sd.posterPath : `https://image.tmdb.org/t/p/w500${sd.posterPath}`;
            if (sd.backdropPath) item.backdrop = sd.backdropPath.startsWith('http') ? sd.backdropPath : `https://image.tmdb.org/t/p/w1280${sd.backdropPath}`;
          }

          const epData = episodesRes.status === 'fulfilled' ? episodesRes.value : null;
          const epList = epData ? (epData.season?.episodes || epData.episodes || epData.data || []) : [];
          if (Array.isArray(epList) && epList.length > 0) {
            item.episodes = epList.map((ep: any) => ({
              id: ep.id || ep._id || `${cleanSlug}-${ep.episodeNumber || ep.episode_number || 1}`,
              number: ep.episodeNumber || ep.episode_number || 1,
              title: ep.name || ep.title || `Episode ${ep.episodeNumber || ep.episode_number || 1}`,
              duration: ep.runtime ? `${ep.runtime}m` : (ep.duration ? `${ep.duration}m` : '45m'),
              overview: ep.overview || '',
              thumbnail: ep.stillPath
                ? (ep.stillPath.startsWith('http') ? ep.stillPath : `https://image.tmdb.org/t/p/w300${ep.stillPath}`)
                : (item.backdrop || item.poster),
              streamUrl: ''
            }));
          } else {
            // Sediakan minimal 1 playable episode agar UI tidak macet
            item.episodes = [{
              id: `${cleanSlug}-1`,
              number: 1,
              title: 'Episode 1',
              duration: '45m',
              overview: item.synopsis || 'Putar episode perdana',
              thumbnail: item.backdrop || item.poster,
              streamUrl: ''
            }];
          }
          renderSheetContent(container, item);
        } catch (seriesErr) {
          console.warn('Gagal memuat detail series live:', seriesErr);
          item.episodes = [{
            id: `${cleanSlug}-1`,
            number: 1,
            title: 'Episode 1',
            duration: '45m',
            overview: item.synopsis || 'Putar episode perdana',
            thumbnail: item.backdrop || item.poster,
            streamUrl: ''
          }];
          renderSheetContent(container, item);
        }
      } else {
        // Movie: panggil getMovieDetail untuk mendapatkan durasi akurat & sinopsis TMDB
        try {
          const movieDetail: any = await filmSeriesService.getMovieDetail(cleanSlug);
          if (movieDetail) {
            item.synopsis = movieDetail.overview || movieDetail.synopsis || item.synopsis;
            item.duration = movieDetail.runtime ? `${movieDetail.runtime}m` : (movieDetail.duration || 'Full Movie');
            if (movieDetail.genres) {
              item.genres = Array.isArray(movieDetail.genres) ? movieDetail.genres.map((g: any) => (typeof g === 'string' ? g : g.name || '')) : item.genres;
            }
            if (movieDetail.id) {
              item.id = movieDetail.id;
            }
          }
        } catch (_) {}

        item.episodes = [{
          id: item.id || cleanSlug,
          number: 1,
          title: item.title,
          duration: item.duration || 'Full Movie',
          overview: item.synopsis || (item as any).overview || '',
          thumbnail: item.backdrop || item.poster,
          streamUrl: ''
        }];
        renderSheetContent(container, item);
      }
    } else if ((item as any).source === 'comic' || item.type === ('comic' as any)) {
      const comicDetail: any = await komikService.getDetail(url);
      if (comicDetail) {
        item.synopsis = comicDetail.synopsis || item.synopsis;
        item.status = comicDetail.status || item.status;
        item.episodes = (comicDetail.chapters || []).map((ch: any) => ({
          id: ch.url || ch.slug,
          number: parseFloat(ch.number) || 1,
          title: ch.title,
          url: ch.url,
          duration: ch.releaseDate || 'Chapter',
          thumbnail: item.poster
        }));
        renderSheetContent(container, item);
      }
    }
  } catch (err) {
    console.warn('Gagal memuat detail live:', err);
  } finally {
    isFetchingDetails = false;
  }
}

function renderSheetContent(container: HTMLElement, item: MediaItem): void {
  const bannerImg = item.backdrop || item.poster || (item as any).posterUrl || '';
  const episodes = item.episodes || [];
  const isBookmarked = getBookmarkStatus(item.id);

  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-sheet-close" class="btn-sheet-close" aria-label="Tutup">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- Preview Banner / Artwork -->
    <div class="sheet-preview-banner">
      <img class="sheet-preview-img" src="${escapeHtml(bannerImg)}" alt="${escapeHtml(item.title)}" loading="lazy" />
      <div style="position: absolute; bottom: 10px; left: 14px; background: rgba(0,0,0,0.7); padding: 3px 8px; border-radius: 4px; font-size: 11px; font-weight: 700; color: #E50914;">
        ${escapeHtml(item.typeName || (item.type === 'anime' ? 'Anime' : item.type === 'donghua' ? 'Donghua' : 'Film'))}
      </div>
    </div>

    <!-- Title and Metadata Row -->
    <div class="sheet-meta-title">${escapeHtml(item.title)}</div>
    <div class="sheet-meta-row">
      ${item.rating ? `<span class="sheet-badge-score">★ ${escapeHtml(item.rating)} Skor</span>` : ''}
      ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
      <span class="billboard-meta-tag quality">${escapeHtml(item.quality || 'HD')}</span>
      <span>${escapeHtml(item.status || 'Ongoing')}</span>
      ${item.genres && item.genres.length > 0 ? `<span style="color: #999;">• ${escapeHtml(item.genres.slice(0, 2).join(', '))}</span>` : ''}
    </div>

    <!-- Main Play Action Button -->
    <button id="btn-sheet-play-now" class="action-btn primary sheet-primary-play-btn">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
      Putar Sekarang
    </button>

    <!-- Secondary Actions Row -->
    <div class="sheet-actions-row">
      <button id="btn-sheet-toggle-list" class="sheet-action-item ${isBookmarked ? 'active' : ''}">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
          ${isBookmarked ? '<polyline points="20 6 9 17 4 12"></polyline>' : '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>'}
        </svg>
        <span>${isBookmarked ? 'Tersimpan' : 'Daftar Saya'}</span>
      </button>
      <button id="btn-sheet-download" class="sheet-action-item">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        <span>Unduh</span>
      </button>
      <button id="btn-sheet-share" class="sheet-action-item">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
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
    <div class="sheet-synopsis" style="font-size: 13px; color: #CCC; line-height: 1.5; margin-bottom: 20px;">
      ${escapeHtml(item.synopsis || (item as any).overview || 'Sinopsis belum tersedia untuk judul ini.')}
    </div>

    <!-- Segmented Tab: Episodes vs Details -->
    <div class="sheet-tabs-header">
      <button id="tab-btn-episodes" class="sheet-tab-btn ${currentDetailTab === 'episodes' ? 'active' : ''}">
        ${(item as any).source === 'comic' || item.type === ('comic' as any) ? 'Daftar Chapter' : 'Episode'}
      </button>
      <button id="tab-btn-about" class="sheet-tab-btn ${currentDetailTab === 'about' ? 'active' : ''}">
        Tentang
      </button>
    </div>

    <!-- Tab Dynamic Content -->
    <div id="sheet-tab-content-area" class="sheet-tab-content-area">
      ${renderTabContentHtml(item, episodes)}
    </div>
  `;

  attachEventHandlers(container, item, episodes);
}

function renderTabContentHtml(item: MediaItem, episodes: any[]): string {
  if (currentDetailTab === 'about') {
    return `
      <div class="sheet-about-panel" style="font-size: 13px; color: #AAA; display: flex; flex-direction: column; gap: 8px; padding-top: 10px;">
        <div><strong style="color: #FFF;">Kategori:</strong> ${escapeHtml(item.typeName || item.type)}</div>
        <div><strong style="color: #FFF;">Genre:</strong> ${item.genres?.join(', ') || 'N/A'}</div>
        <div><strong style="color: #FFF;">Status Penayangan:</strong> ${escapeHtml(item.status || 'Ongoing')}</div>
        <div><strong style="color: #FFF;">Rating:</strong> ★ ${escapeHtml(item.rating || 'N/A')}</div>
        ${item.year ? `<div><strong style="color: #FFF;">Tahun Rilis:</strong> ${escapeHtml(item.year)}</div>` : ''}
      </div>
    `;
  }

  // Episodes List
  if (episodes.length === 0) {
    if (isFetchingDetails) {
      return `
        <div style="padding: 24px 0; text-align: center; color: #888;">
          <div class="skeleton" style="height: 56px; width: 100%; margin-bottom: 10px; border-radius: 8px;"></div>
          <div class="skeleton" style="height: 56px; width: 100%; margin-bottom: 10px; border-radius: 8px;"></div>
          <div style="font-size: 13px; color: #999; margin-top: 12px;">Memuat daftar episode resmi...</div>
        </div>
      `;
    }
    return `
      <div style="padding: 28px 16px; text-align: center; color: #888;">
        <div style="font-size: 14px; color: #E0E0E0; margin-bottom: 6px;">Daftar episode belum tersedia</div>
        <div style="font-size: 12px; color: #888; line-height: 1.4;">Server sedang memperbarui data tayangan ini. Silakan coba kembali nanti.</div>
      </div>
    `;
  }

  return `
    <div class="netflix-episodes-list">
      ${episodes.map((ep, idx) => {
        const epNum = ep.number || idx + 1;
        const epTitle = ep.title ? (ep.title.toLowerCase().startsWith('episode') ? ep.title : `${epNum}. ${ep.title}`) : `Episode ${epNum}`;
        const epThumb = ep.thumbnail || item.backdrop || item.poster || 'https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?w=400&auto=format&fit=crop&q=80';
        const epDuration = ep.duration || (item.type === 'movie' ? '1j 45m' : '24m');
        const epOverview = ep.overview || ep.synopsis || item.synopsis || `Tonton tayangan resmi ${epTitle} dalam resolusi Full HD.`;
        const epId = ep.id || String(idx);
        const epUrl = ep.url || ep.streamUrl || '';

        return `
          <div class="netflix-episode-card" data-ep-id="${escapeHtml(epId)}" data-ep-url="${escapeHtml(epUrl)}">
            <div class="netflix-ep-top-row">
              <div class="netflix-ep-thumb-box">
                <img class="netflix-ep-thumb" src="${escapeHtml(epThumb)}" alt="${escapeHtml(epTitle)}" loading="lazy" />
                <div class="netflix-ep-play-overlay">
                  <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
                    <polygon points="6 4 20 12 6 20 6 4"></polygon>
                  </svg>
                </div>
              </div>
              <div class="netflix-ep-meta-box">
                <div class="netflix-ep-title">${escapeHtml(epTitle)}</div>
                <div class="netflix-ep-duration">${escapeHtml(epDuration)}</div>
              </div>
              <button class="netflix-ep-download-btn icon-btn" aria-label="Simpan episode" data-ep-id="${escapeHtml(epId)}">
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                  <polyline points="7 10 12 15 17 10"></polyline>
                  <line x1="12" y1="15" x2="12" y2="3"></line>
                </svg>
              </button>
            </div>
            <div class="netflix-ep-synopsis">
              ${escapeHtml(epOverview)}
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

function attachEventHandlers(container: HTMLElement, item: MediaItem, episodes: any[]): void {
  // Close button
  container.querySelector('#btn-sheet-close')?.addEventListener('click', closeDetailSheet);

  // Primary play button
  container.querySelector('#btn-sheet-play-now')?.addEventListener('click', () => {
    closeDetailSheet();
    dispatchPlayEvent(item, episodes[0]?.id);
  });

  // Netflix Episode Card click
  container.querySelectorAll('.netflix-episode-card').forEach(card => {
    card.addEventListener('click', (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.netflix-ep-download-btn')) {
        e.stopPropagation();
        showToast('Fitur unduhan video sedang disiapkan', 'info');
        return;
      }
      const epId = card.getAttribute('data-ep-id');
      const epUrl = card.getAttribute('data-ep-url');
      closeDetailSheet();
      dispatchPlayEvent(item, epId, epUrl);
    });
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
        text: item.synopsis || '',
        url: window.location.href
      }).catch(() => {});
    } else {
      showToast('Tautan berhasil disalin ke papan klip', 'success');
    }
  });

  // Tab switching
  const tabEpisodes = container.querySelector('#tab-btn-episodes');
  const tabAbout = container.querySelector('#tab-btn-about');
  const contentArea = container.querySelector('#sheet-tab-content-area');

  tabEpisodes?.addEventListener('click', () => {
    currentDetailTab = 'episodes';
    tabEpisodes.classList.add('active');
    tabAbout?.classList.remove('active');
    if (contentArea) {
      contentArea.innerHTML = renderTabContentHtml(item, episodes);
      attachEpisodeRowListeners(contentArea, item);
    }
  });

  tabAbout?.addEventListener('click', () => {
    currentDetailTab = 'about';
    tabAbout.classList.add('active');
    tabEpisodes?.classList.remove('active');
    if (contentArea) {
      contentArea.innerHTML = renderTabContentHtml(item, episodes);
    }
  });
}

function attachEpisodeRowListeners(container: Element, item: MediaItem): void {
  container.querySelectorAll('.netflix-episode-card').forEach(card => {
    card.addEventListener('click', (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.netflix-ep-download-btn')) {
        e.stopPropagation();
        showToast('Fitur unduhan video sedang disiapkan', 'info');
        return;
      }
      const epId = card.getAttribute('data-ep-id');
      const epUrl = card.getAttribute('data-ep-url');
      closeDetailSheet();
      dispatchPlayEvent(item, epId, epUrl);
    });
  });
}

function dispatchPlayEvent(item: MediaItem, episodeId?: string | null, episodeUrl?: string | null): void {
  window.dispatchEvent(new CustomEvent('keiol-play-media', {
    detail: { media: item, episodeId, episodeUrl }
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

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}
