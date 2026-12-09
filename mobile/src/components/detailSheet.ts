/**
 * KEIOL Mobile - Netflix-Style Detail Bottom Sheet Modal
 * Connects to live detail APIs for Anime, Donghua, LK21, Idlix, and Comics
 * with Season Selector, Server Selector, Web Fallback, Bookmarks, and Real Offline Downloads.
 */

import { animeDonghuaService } from '../services/animeDonghuaService';
import { filmSeriesService } from '../services/filmSeriesService';
import { lk21Service } from '../services/lk21Service';
import { komikService } from '../services/komikService';
import { downloadManager } from '../services/downloadManager';
import { bookmarksStorage } from '../storage/bookmarksStorage';
import { getSavedDefaultFilmServer, saveDefaultFilmServer } from '../storage/themeManager';
import { MediaItem } from '../types';
import { showToast } from './toast';

let activeMediaItem: MediaItem | null = null;
let currentDetailTab: 'episodes' | 'about' = 'episodes';
let selectedSeasonNum = 1;
let selectedServerName = getSavedDefaultFilmServer();
let activeDetailRequestId = 0;
let isFetchingDetails = false;
let closeDetailTimer: ReturnType<typeof setTimeout> | null = null;

export function initDetailSheet(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');

  if (backdrop) {
    backdrop.addEventListener('click', closeDetailSheet);
  }

  const dragHandle = sheet?.querySelector('.sheet-drag-handle');
  if (dragHandle && sheet) {
    let startY = 0;
    let currentY = 0;
    let isDragging = false;

    dragHandle.addEventListener(
      'touchstart',
      (e: TouchEvent) => {
        startY = e.touches[0].clientY;
        isDragging = true;
        sheet.style.transition = 'none';
      },
      { passive: true },
    );

    window.addEventListener(
      'touchmove',
      (e: TouchEvent) => {
        if (!isDragging) return;
        currentY = e.touches[0].clientY;
        const deltaY = currentY - startY;
        if (deltaY > 0) {
          sheet.style.transform = `translateY(${deltaY}px)`;
        }
      },
      { passive: true },
    );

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

  window.addEventListener('keiol-open-detail', ((e: CustomEvent) => {
    if (e.detail) {
      openDetailSheet(e.detail);
    }
  }) as EventListener);
}

export async function openDetailSheet(item: MediaItem): Promise<void> {
  if (closeDetailTimer !== null) {
    clearTimeout(closeDetailTimer);
    closeDetailTimer = null;
  }

  const reqId = ++activeDetailRequestId;
  const shouldFetchLive =
    item.type === 'anime' ||
    item.type === 'donghua' ||
    item.source === 'lk21' ||
    item.type === 'movie' ||
    item.type === 'series' ||
    (item as any).source === 'comic' ||
    item.type === ('comic' as any);

  const workingItem: MediaItem = {
    ...item,
    episodes: shouldFetchLive ? [] : (item.episodes ? item.episodes.map((ep) => ({ ...ep })) : []),
    servers: item.servers ? [...item.servers] : [],
  };

  activeMediaItem = workingItem;
  currentDetailTab = 'episodes';
  selectedSeasonNum = 1;
  const preferredSrv = getSavedDefaultFilmServer();
  selectedServerName =
    workingItem.servers?.find((s: any) => s.name === preferredSrv)?.name ||
    workingItem.servers?.find((s: any) => s.name === 'cast')?.name ||
    workingItem.servers?.[0]?.name ||
    preferredSrv;

  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet || !content) return;

  sheet.dataset.owner = 'detail';
  sheet.dataset.openToken = `detail-${reqId}`;
  isFetchingDetails = shouldFetchLive;
  content.innerHTML = '';
  sheet.scrollTop = 0;
  content.scrollTop = 0;

  renderSheetContent(content, workingItem, shouldFetchLive);

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');

  requestAnimationFrame(() => {
    if (reqId !== activeDetailRequestId) return;
    backdrop.style.opacity = '1';
    sheet.style.transform = 'translateY(0)';
  });

  await fetchLiveDetails(workingItem, content, reqId);
}

export function isDetailSheetOpen(): boolean {
  const sheet = document.getElementById('detail-sheet');
  return !!sheet && !sheet.classList.contains('hidden');
}

export function closeDetailSheet(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet) return;

  activeDetailRequestId++;
  isFetchingDetails = false;
  window.dispatchEvent(new CustomEvent('keiol-detail-closed'));

  if (closeDetailTimer !== null) {
    clearTimeout(closeDetailTimer);
    closeDetailTimer = null;
  }

  const closingToken = sheet.dataset.openToken || '';
  backdrop.style.opacity = '0';
  sheet.style.transform = 'translateY(100%)';

  closeDetailTimer = setTimeout(() => {
    closeDetailTimer = null;
    if ((sheet.dataset.openToken || '') !== closingToken) return;
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
    if (content) content.innerHTML = '';
    activeMediaItem = null;
  }, 260);
}

async function fetchLiveDetails(item: MediaItem, container: HTMLElement, requestId: number): Promise<void> {
  if (requestId !== activeDetailRequestId) return;

  try {
    const slug = item.slug || item.id || '';
    const url = item.url || slug;

    if (item.type === 'anime' || item.type === 'donghua') {
      const details: any = await animeDonghuaService.getDetail(url);
      if (requestId !== activeDetailRequestId) return;
      if (details) {
        item.synopsis = details.synopsis || item.synopsis;
        item.genres = details.genres || item.genres;
        item.status = details.status || item.status;
        item.rating = details.score || item.rating;
        item.webUrl = details.url || item.url;
        const rawEpisodes = details.episodeList || details.episodes || [];
        item.episodes = rawEpisodes.map((ep: any, idx: number) => ({
          id: ep.url || ep.slug || `${item.id}-ep${idx + 1}`,
          number: idx + 1,
          title: ep.title,
          url: ep.url,
          streamUrl: '',
          duration: '24m',
          thumbnail: item.backdrop || item.poster,
        }));
        isFetchingDetails = false;
        renderSheetContent(container, item, false);
      }
    } else if (item.source === 'lk21') {
      const cleanSlug = lk21Service.cleanSlug(slug || url);
      const det = await lk21Service.getDetail(
        cleanSlug,
        item.type === 'series' ? 'tv_series' : 'movie',
      );
      if (requestId !== activeDetailRequestId) return;
      if (det) {
        item.id = det.slug || cleanSlug;
        item.slug = det.slug || cleanSlug;
        item.title = det.title || item.title;
        item.synopsis = det.overview || det.synopsis || item.synopsis;
        item.poster = det.poster || item.poster;
        item.backdrop = det.backdropPath || det.poster || item.backdrop;
        item.quality = det.quality || item.quality;
        item.year = det.year || item.year;
        item.rating = det.voteAverage ? String(det.voteAverage) : item.rating;
        item.genres = Array.isArray(det.genres)
          ? det.genres.map((g: any) => (typeof g === 'string' ? g : g.name || '')).filter(Boolean)
          : item.genres;
        item.servers = det.servers || [];
        item.seasons = det.seasons || [];
        item.episodesBySeason = det.episodesBySeason || {};
        item.webUrl = det.webUrl;
        if (item.servers && item.servers.length > 0) {
          const preferredSrv = getSavedDefaultFilmServer();
          selectedServerName =
            item.servers.find((s: any) => s.name === preferredSrv)?.name ||
            item.servers.find((s: any) => s.name === 'cast')?.name ||
            item.servers[0].name;
        }

        if (det.isSeries && det.seasons && det.seasons.length > 0) {
          item.type = 'series';
          item.typeName = 'Serial TV';
          const firstSeason = det.seasons[0].seasonNumber;
          selectedSeasonNum = firstSeason;
          const seasonEps = det.episodesBySeason?.[firstSeason] || [];
          item.episodes = seasonEps.map((ep: any, idx: number) => ({
            id: ep.slug || ep.id,
            slug: ep.slug || ep.id,
            url: ep.url || '',
            number: ep.episodeNumber || idx + 1,
            title: ep.name || ep.title || `Episode ${ep.episodeNumber || idx + 1}`,
            duration: det.runtimeText || '45m',
            overview: item.synopsis || '',
            thumbnail: item.backdrop || item.poster,
            streamUrl: '',
          }));
        } else {
          item.episodes = [
            {
              id: cleanSlug,
              slug: cleanSlug,
              number: 1,
              title: item.title,
              duration: det.runtimeText || 'Full Movie',
              overview: item.synopsis || '',
              thumbnail: item.backdrop || item.poster,
              streamUrl: '',
            },
          ];
        }
        renderSheetContent(container, item, false);
      }
    } else if (item.type === 'movie' || item.type === 'series') {
      const cleanSlug = (slug || '').replace(/^\/(?:movies?|series|watch)\//, '').replace(/\/+$/, '');
      if (item.type === 'series') {
        try {
          const [seriesDetail, episodesRes]: any = await Promise.allSettled([
            filmSeriesService.getSeriesDetail(cleanSlug),
            filmSeriesService.getSeasonEpisodes(cleanSlug, 1),
          ]);
          if (requestId !== activeDetailRequestId) return;

          if (seriesDetail.status === 'fulfilled' && seriesDetail.value) {
            const sd = seriesDetail.value;
            item.synopsis = sd.overview || sd.synopsis || item.synopsis;
            item.webUrl = sd.webUrl;
            item.seasons = sd.seasons || [];
            if (sd.genres) {
              item.genres = Array.isArray(sd.genres)
                ? sd.genres.map((g: any) => (typeof g === 'string' ? g : g.name || ''))
                : item.genres;
            }
            if (sd.posterPath)
              item.poster = sd.posterPath.startsWith('http')
                ? sd.posterPath
                : `https://image.tmdb.org/t/p/w500${sd.posterPath}`;
            if (sd.backdropPath)
              item.backdrop = sd.backdropPath.startsWith('http')
                ? sd.backdropPath
                : `https://image.tmdb.org/t/p/w1280${sd.backdropPath}`;
          }

          const epData = episodesRes.status === 'fulfilled' ? episodesRes.value : null;
          const epList = epData
            ? epData.season?.episodes || epData.episodes || epData.data || []
            : [];
          if (Array.isArray(epList) && epList.length > 0) {
            item.episodes = epList.map((ep: any) => ({
              id: ep.id || ep._id || `${cleanSlug}-${ep.episodeNumber || ep.episode_number || 1}`,
              number: ep.episodeNumber || ep.episode_number || 1,
              title:
                ep.name || ep.title || `Episode ${ep.episodeNumber || ep.episode_number || 1}`,
              duration: ep.runtime
                ? `${ep.runtime}m`
                : ep.duration
                  ? `${ep.duration}m`
                  : '45m',
              overview: ep.overview || '',
              thumbnail: ep.stillPath
                ? ep.stillPath.startsWith('http')
                  ? ep.stillPath
                  : `https://image.tmdb.org/t/p/w300${ep.stillPath}`
                : item.backdrop || item.poster,
              streamUrl: '',
            }));
          } else {
            item.episodes = [
              {
                id: `${cleanSlug}-1`,
                number: 1,
                title: 'Episode 1',
                duration: '45m',
                overview: item.synopsis || 'Putar episode perdana',
                thumbnail: item.backdrop || item.poster,
                streamUrl: '',
              },
            ];
          }
          renderSheetContent(container, item, false);
        } catch (seriesErr) {
          if (requestId !== activeDetailRequestId) return;
          console.warn('Gagal memuat detail series live:', seriesErr);
          item.episodes = [
            {
              id: `${cleanSlug}-1`,
              number: 1,
              title: 'Episode 1',
              duration: '45m',
              overview: item.synopsis || 'Putar episode perdana',
              thumbnail: item.backdrop || item.poster,
              streamUrl: '',
            },
          ];
          isFetchingDetails = false;
          renderSheetContent(container, item, false);
        }
      } else {
        try {
          const movieDetail: any = await filmSeriesService.getMovieDetail(cleanSlug);
          if (requestId !== activeDetailRequestId) return;
          if (movieDetail) {
            item.synopsis = movieDetail.overview || movieDetail.synopsis || item.synopsis;
            item.duration = movieDetail.runtime
              ? `${movieDetail.runtime}m`
              : movieDetail.duration || 'Full Movie';
            item.webUrl = movieDetail.webUrl;
            if (movieDetail.genres) {
              item.genres = Array.isArray(movieDetail.genres)
                ? movieDetail.genres.map((g: any) => (typeof g === 'string' ? g : g.name || ''))
                : item.genres;
            }
            if (movieDetail.id) item.id = movieDetail.id;
          }
        } catch (_) {}
        if (requestId !== activeDetailRequestId) return;

        item.episodes = [
          {
            id: item.id || cleanSlug,
            number: 1,
            title: item.title,
            duration: item.duration || 'Full Movie',
            overview: item.synopsis || (item as any).overview || '',
            thumbnail: item.backdrop || item.poster,
            streamUrl: '',
          },
        ];
        isFetchingDetails = false;
        renderSheetContent(container, item, false);
      }
    } else if ((item as any).source === 'comic' || item.type === ('comic' as any)) {
      const comicDetail: any = await komikService.getDetail(url, (item as any).comicSource || 'standard');
      if (requestId !== activeDetailRequestId) return;
      if (comicDetail) {
        item.synopsis = comicDetail.synopsis || item.synopsis;
        item.status = comicDetail.status || item.status;
        item.episodes = (comicDetail.chapters || []).map((ch: any) => ({
          id: ch.url || ch.slug,
          number: parseFloat(ch.number) || 1,
          title: ch.title,
          url: ch.url,
          duration: ch.releaseDate || 'Chapter',
          thumbnail: item.poster,
        }));
        isFetchingDetails = false;
        renderSheetContent(container, item, false);
      }
    }
  } catch (err) {
    if (requestId !== activeDetailRequestId) return;
    console.warn('Gagal memuat detail live:', err);
    isFetchingDetails = false;
    renderSheetContent(container, item, false);
  } finally {
    if (requestId === activeDetailRequestId) {
      isFetchingDetails = false;
    }
  }
}

function renderSheetContent(container: HTMLElement, item: MediaItem, _isLoadingLive: boolean = false): void {
  if (!_isLoadingLive && isFetchingDetails) {
    // Only kept false when live response finishes; loading state handled via isFetchingDetails
  }
  const bannerImg = item.backdrop || item.poster || (item as any).posterUrl || '';
  const episodes = item.episodes || [];
  const itemKey = item.id || item.slug || item.title || '';
  const isBookmarked = bookmarksStorage.isBookmarked(itemKey);
  const servers = Array.isArray(item.servers) ? item.servers : [];
  const seasons = Array.isArray(item.seasons) ? item.seasons : [];

  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-sheet-close" class="btn-sheet-close" aria-label="Tutup">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <div class="sheet-preview-banner">
      <img class="sheet-preview-img" src="${escapeHtml(bannerImg)}" alt="${escapeHtml(item.title)}" loading="lazy" />
      <div style="position: absolute; bottom: 10px; left: 14px; background: rgba(0,0,0,0.78); padding: 4px 10px; border-radius: 4px; font-size: 11px; font-weight: 700; color: var(--accent-red, #E50914);">
        ${escapeHtml(item.typeName || (item.type === 'anime' ? 'Anime' : item.type === 'donghua' ? 'Donghua' : 'Film'))}
        ${item.source === 'lk21' ? ' • Utama' : item.source === 'film' || item.source === 'idlix' ? ' • Backup' : ''}
      </div>
    </div>

    <div class="sheet-meta-title">${escapeHtml(item.title)}</div>
    <div class="sheet-meta-row">
      ${item.rating ? `<span class="sheet-badge-score">★ ${escapeHtml(item.rating)} Skor</span>` : ''}
      ${item.year ? `<span>${escapeHtml(item.year)}</span>` : ''}
      <span class="billboard-meta-tag quality">${escapeHtml(item.quality || 'HD')}</span>
      <span>${escapeHtml(item.status || 'Ongoing')}</span>
      ${item.genres && item.genres.length > 0 ? `<span style="color: #B3B3B3;">• ${escapeHtml(item.genres.slice(0, 2).join(', '))}</span>` : ''}
    </div>

    ${servers.length > 0 ? `
      <div style="margin-bottom: 12px;">
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px;">
          <div style="font-size: 11.5px; color: #B3B3B3; font-weight: 600;">
            Server Pemutar <span style="color: #8E8E8E;">(Default: ${escapeHtml(getSavedDefaultFilmServer().toUpperCase())})</span>:
          </div>
          ${item.source === 'lk21' ? `
            <button
              id="btn-set-default-film-server"
              type="button"
              style="
                min-height: 44px;
                padding: 0 10px;
                border-radius: 8px;
                border: 1px solid rgba(255,255,255,0.16);
                background: ${selectedServerName === getSavedDefaultFilmServer() ? 'rgba(46, 204, 113, 0.16)' : '#232323'};
                color: ${selectedServerName === getSavedDefaultFilmServer() ? '#2ECC71' : '#FFFFFF'};
                font-size: 11.5px;
                font-weight: 700;
                cursor: pointer;
              "
            >${selectedServerName === getSavedDefaultFilmServer() ? '✓ Server Default' : 'Jadikan Default'}</button>
          ` : ''}
        </div>
        <div id="detail-server-pills" style="display: flex; gap: 6px; flex-wrap: wrap;">
          ${servers.map((srv: any) => `
            <button
              class="filter-pill detail-server-pill ${srv.name === selectedServerName ? 'active' : ''}"
              data-server="${escapeHtml(srv.name)}"
              style="min-height: 44px; padding: 4px 12px; font-size: 12px;"
            >
              ${escapeHtml(srv.label || srv.name.toUpperCase())}
            </button>
          `).join('')}
        </div>
      </div>
    ` : ''}

    <button id="btn-sheet-play-now" class="action-btn primary sheet-primary-play-btn">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor">
        <polygon points="5 3 19 12 5 21 5 3"></polygon>
      </svg>
      Putar Sekarang
    </button>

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
      ${item.webUrl ? `
        <button id="btn-sheet-open-web" class="sheet-action-item">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
            <polyline points="15 3 21 3 21 9"></polyline>
            <line x1="10" y1="14" x2="21" y2="3"></line>
          </svg>
          <span>Buka di Web</span>
        </button>
      ` : ''}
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

    <div class="sheet-synopsis" style="font-size: 13px; color: #CCC; line-height: 1.5; margin-bottom: 16px;">
      ${escapeHtml(item.synopsis || (item as any).overview || 'Sinopsis belum tersedia untuk judul ini.')}
    </div>

    ${seasons.length > 1 ? `
      <div style="margin-bottom: 14px; display: flex; align-items: center; gap: 10px;">
        <label for="detail-season-select" style="font-size: 12.5px; font-weight: 700; color: #FFF;">Musim:</label>
        <select id="detail-season-select" style="background: #252525; color: #FFF; border: 1px solid rgba(255,255,255,0.18); border-radius: 6px; padding: 6px 12px; min-height: 44px; font-size: 13px;">
          ${seasons.map((s: any) => `
            <option value="${s.seasonNumber}" ${s.seasonNumber === selectedSeasonNum ? 'selected' : ''}>
              ${escapeHtml(s.name || `Season ${s.seasonNumber}`)} (${s.episodeCount || '?'} Eps)
            </option>
          `).join('')}
        </select>
      </div>
    ` : ''}

    <div class="sheet-tabs-header">
      <button id="tab-btn-episodes" class="sheet-tab-btn ${currentDetailTab === 'episodes' ? 'active' : ''}">
        ${(item as any).source === 'comic' || item.type === ('comic' as any) ? 'Daftar Chapter' : 'Episode'}
      </button>
      <button id="tab-btn-about" class="sheet-tab-btn ${currentDetailTab === 'about' ? 'active' : ''}">
        Tentang
      </button>
    </div>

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
        <div><strong style="color: #FFF;">Genre:</strong> ${escapeHtml(item.genres?.join(', ') || 'N/A')}</div>
        <div><strong style="color: #FFF;">Status Penayangan:</strong> ${escapeHtml(item.status || 'Ongoing')}</div>
        <div><strong style="color: #FFF;">Rating:</strong> ★ ${escapeHtml(item.rating || 'N/A')}</div>
        ${item.year ? `<div><strong style="color: #FFF;">Tahun Rilis:</strong> ${escapeHtml(item.year)}</div>` : ''}
      </div>
    `;
  }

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
        <div style="font-size: 12px; color: #888; line-height: 1.4;">Server sedang memperbarui data tayangan ini.</div>
      </div>
    `;
  }

  return `
    <div class="netflix-episodes-list">
      ${episodes
        .map((ep, idx) => {
          const epNum = ep.number || idx + 1;
          const epTitle = ep.title
            ? ep.title.toLowerCase().startsWith('episode')
              ? ep.title
              : `${epNum}. ${ep.title}`
            : `Episode ${epNum}`;
          const epThumb = ep.thumbnail || item.backdrop || item.poster || '';
          const epDuration = ep.duration || (item.type === 'movie' ? 'Full Movie' : '24m');
          const epOverview =
            ep.overview || ep.synopsis || item.synopsis || `Putar ${epTitle}.`;
          const epId = ep.id || ep.slug || String(idx);
          const epUrl = ep.url || ep.streamUrl || '';
          const isSaved = downloadManager.isDownloaded(item.slug || item.id || '', epTitle);

          return `
          <div class="netflix-episode-card" data-ep-id="${escapeHtml(epId)}" data-ep-url="${escapeHtml(epUrl)}" data-ep-index="${idx}">
            <div class="netflix-ep-top-row">
              <div class="netflix-ep-thumb-box">
                ${epThumb ? `<img class="netflix-ep-thumb" src="${escapeHtml(epThumb)}" alt="${escapeHtml(epTitle)}" loading="lazy" />` : ''}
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
              <button class="netflix-ep-download-btn icon-btn" aria-label="Unduh ${escapeHtml(epTitle)}" data-ep-index="${idx}" style="min-width: 44px; min-height: 44px; color: ${isSaved ? '#2ECC71' : '#FFFFFF'};">
                ${isSaved
                  ? '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg>'
                  : '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg>'}
              </button>
            </div>
            <div class="netflix-ep-synopsis">
              ${escapeHtml(epOverview)}
            </div>
          </div>
        `;
        })
        .join('')}
    </div>
  `;
}

async function triggerRealEpisodeDownload(item: MediaItem, ep: any): Promise<void> {
  if (!ep) return;
  showToast(`Menyiapkan unduhan: ${ep.title || item.title}...`, 'info');
  try {
    let streamUrl = ep.streamUrl || '';
    let referer = '';
    let origin = '';

    if (!streamUrl) {
      if (item.source === 'lk21') {
        const targetSlug = item.type === 'series' ? ep.slug || ep.id : item.slug || item.id || '';
        const res = await lk21Service.resolveStream(targetSlug, {
          contentType: item.type === 'series' ? 'episode' : 'movie',
          preferredServer: selectedServerName || getSavedDefaultFilmServer(),
        });
        if (!res.streamUrl || res.isIframe) {
          throw new Error('Server saat ini berupa embed. Pilih server P2P/direct untuk mengunduh.');
        }
        streamUrl = res.streamUrl;
        referer = res.referer || '';
        origin = res.origin || '';
      } else if (item.source === 'film' || item.source === 'idlix' || item.type === 'movie' || item.type === 'series') {
        const isMovie = item.type === 'movie';
        const contentType = isMovie ? 'movie' : 'episode';
        const contentId = isMovie ? item.id || item.slug || '' : ep.id || '';
        const res = await filmSeriesService.getStreamDirect(contentType, contentId);
        streamUrl = res.streamUrl;
        referer = 'https://z3.idlixku.com/';
        origin = 'https://z3.idlixku.com';
      } else {
        const epTarget = ep.url || ep.id;
        const src = await animeDonghuaService.getEpisodeStream(
          epTarget,
          item.source === 'donghua' ? 'donghua' : 'anime',
        );
        if (!src.streamUrl || src.streamType === 'iframe') {
          throw new Error('Server episode ini berupa iframe embed, pilih server lain atau putar streaming.');
        }
        streamUrl = src.streamUrl;
      }
    }

    await downloadManager.downloadVideo(
      item,
      {
        id: ep.id,
        slug: ep.slug || ep.id || String(ep.number || 1),
        episodeNumber: ep.number,
        title: ep.title || `Episode ${ep.number || 1}`,
        url: ep.url || '',
      },
      streamUrl,
      undefined,
      { referer, origin },
    );
    showToast(`Mengunduh: ${ep.title || item.title} (cek Tab Profil → Unduhan)`, 'success');
  } catch (err: any) {
    showToast(err?.message || 'Gagal memulai unduhan video', 'error');
  }
}

function attachEventHandlers(container: HTMLElement, item: MediaItem, episodes: any[]): void {
  container.querySelector('#btn-sheet-close')?.addEventListener('click', closeDetailSheet);

  const updateDefaultBtnState = () => {
    const defBtn = container.querySelector('#btn-set-default-film-server') as HTMLButtonElement | null;
    if (!defBtn) return;
    const isDef = selectedServerName === getSavedDefaultFilmServer();
    defBtn.textContent = isDef ? '✓ Server Default' : 'Jadikan Default';
    defBtn.style.background = isDef ? 'rgba(46, 204, 113, 0.16)' : '#232323';
    defBtn.style.color = isDef ? '#2ECC71' : '#FFFFFF';
  };

  container.querySelectorAll('.detail-server-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const srv = btn.getAttribute('data-server');
      if (srv) {
        selectedServerName = srv;
        container.querySelectorAll('.detail-server-pill').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        updateDefaultBtnState();
      }
    });
  });

  container.querySelector('#btn-set-default-film-server')?.addEventListener('click', () => {
    const saved = saveDefaultFilmServer(selectedServerName || 'cast');
    showToast(`Server default Film diatur ke ${saved.toUpperCase()}`, 'success');
    renderSheetContent(container, item, false);
  });

  const seasonSelect = container.querySelector('#detail-season-select') as HTMLSelectElement | null;
  seasonSelect?.addEventListener('change', async () => {
    const nextSeason = parseInt(seasonSelect.value, 10) || 1;
    selectedSeasonNum = nextSeason;
    if (item.source === 'lk21' && item.episodesBySeason?.[nextSeason]) {
      item.episodes = item.episodesBySeason[nextSeason].map((ep: any, idx: number) => ({
        id: ep.slug || ep.id,
        slug: ep.slug || ep.id,
        url: ep.url || '',
        number: ep.episodeNumber || idx + 1,
        title: ep.name || ep.title || `Episode ${ep.episodeNumber || idx + 1}`,
        duration: item.duration || '45m',
        overview: item.synopsis || '',
        thumbnail: item.backdrop || item.poster,
        streamUrl: '',
      }));
      renderSheetContent(container, item);
    } else {
      try {
        const cleanSlug = (item.slug || item.id || '').replace(/^\/(?:movies?|series|watch)\//, '');
        const epData = await filmSeriesService.getSeasonEpisodes(cleanSlug, nextSeason);
        const epList = epData?.season?.episodes || epData?.episodes || [];
        item.episodes = epList.map((ep: any) => ({
          id: ep.id || ep._id,
          number: ep.episodeNumber || ep.episode_number || 1,
          title: ep.name || ep.title || `Episode ${ep.episodeNumber || 1}`,
          duration: ep.runtime ? `${ep.runtime}m` : '45m',
          overview: ep.overview || '',
          thumbnail: ep.stillPath
            ? ep.stillPath.startsWith('http')
              ? ep.stillPath
              : `https://image.tmdb.org/t/p/w300${ep.stillPath}`
            : item.backdrop || item.poster,
          streamUrl: '',
        }));
        renderSheetContent(container, item);
      } catch (_) {
        showToast('Gagal memuat episode musim ini', 'error');
      }
    }
  });

  container.querySelector('#btn-sheet-play-now')?.addEventListener('click', () => {
    closeDetailSheet();
    dispatchPlayEvent(item, episodes[0]?.id, episodes[0]?.url);
  });

  attachEpisodeRowListeners(container, item);

  const bookmarkBtn = container.querySelector('#btn-sheet-toggle-list');
  bookmarkBtn?.addEventListener('click', () => {
    const isNowBookmarked = bookmarksStorage.toggle({
      id: item.id || item.slug || item.title,
      slug: item.slug || item.id || '',
      title: item.title,
      poster: item.poster || (item as any).posterUrl || '',
      type: String(item.type || 'movie'),
      url: item.url || '',
      source: item.source || 'lk21',
      rating: item.rating,
      year: item.year,
      quality: item.quality,
    });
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

  container.querySelector('#btn-sheet-download')?.addEventListener('click', () => {
    const targetEp = episodes[0] || {
      id: item.id || item.slug,
      slug: item.slug || item.id,
      number: 1,
      title: item.title,
      url: item.url || '',
    };
    triggerRealEpisodeDownload(item, targetEp);
  });

  container.querySelector('#btn-sheet-open-web')?.addEventListener('click', () => {
    if (item.webUrl) {
      window.open(item.webUrl, '_blank', 'noopener');
    }
  });

  container.querySelector('#btn-sheet-share')?.addEventListener('click', () => {
    if (navigator.share) {
      navigator
        .share({
          title: item.title,
          text: item.synopsis || '',
          url: item.webUrl || window.location.href,
        })
        .catch(() => {});
    } else {
      if (navigator.clipboard && (item.webUrl || item.title)) {
        navigator.clipboard.writeText(item.webUrl || item.title).catch(() => {});
      }
      showToast('Tautan berhasil disalin ke papan klip', 'success');
    }
  });

  const tabEpisodes = container.querySelector('#tab-btn-episodes');
  const tabAbout = container.querySelector('#tab-btn-about');
  const contentArea = container.querySelector('#sheet-tab-content-area');

  tabEpisodes?.addEventListener('click', () => {
    currentDetailTab = 'episodes';
    tabEpisodes.classList.add('active');
    tabAbout?.classList.remove('active');
    if (contentArea) {
      contentArea.innerHTML = renderTabContentHtml(item, item.episodes || []);
      attachEpisodeRowListeners(contentArea, item);
    }
  });

  tabAbout?.addEventListener('click', () => {
    currentDetailTab = 'about';
    tabAbout.classList.add('active');
    tabEpisodes?.classList.remove('active');
    if (contentArea) {
      contentArea.innerHTML = renderTabContentHtml(item, item.episodes || []);
    }
  });
}

function attachEpisodeRowListeners(container: Element, item: MediaItem): void {
  container.querySelectorAll('.netflix-episode-card').forEach((card) => {
    card.addEventListener('click', (e: Event) => {
      const dlBtn = (e.target as HTMLElement).closest('.netflix-ep-download-btn');
      const epIndex = parseInt(card.getAttribute('data-ep-index') || '0', 10);
      const ep = item.episodes?.[epIndex];
      if (dlBtn) {
        e.stopPropagation();
        triggerRealEpisodeDownload(item, ep);
        return;
      }
      const epId = card.getAttribute('data-ep-id');
      const epUrl = card.getAttribute('data-ep-url');
      closeDetailSheet();
      dispatchPlayEvent(item, epId, epUrl);
    });
  });
}

function dispatchPlayEvent(
  item: MediaItem,
  episodeId?: string | null,
  episodeUrl?: string | null,
): void {
  window.dispatchEvent(
    new CustomEvent('keiol-play-media', {
      detail: {
        media: item,
        episodeId,
        episodeUrl,
        preferredServer: selectedServerName,
      },
    }),
  );
}

function escapeHtml(str: any): string {
  if (str === null || str === undefined) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}
