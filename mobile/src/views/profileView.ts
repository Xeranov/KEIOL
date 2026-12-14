/**
 * KEIOL Mobile - View 4: Profil, Daftar Putar, Unduhan Offline, Riwayat, Pengaturan & Akun
 * 100% Functional (PC v2.3.0 Parity) - Zero Mockups
 */

import { downloadManager } from '../services/downloadManager';
import { historyStorage, HistoryItem } from '../storage/historyStorage';
import { historyStorage as serviceHistoryStorage } from '../services/historyStorage';
import { bookmarksStorage, BookmarkEntry } from '../storage/bookmarksStorage';
import {
  ACCENT_PRESETS,
  getSavedAccentHex,
  applyAccentColor,
  getSavedSkipIntroSeconds,
  saveSkipIntroSeconds,
  getSavedDefaultFilmServer,
  saveDefaultFilmServer,
  resetAllAppPreferences,
} from '../storage/themeManager';
import { subtitleSettingsManager } from '../player/subtitleSettings';
import { filmSeriesService } from '../services/filmSeriesService';
import { lk21Service } from '../services/lk21Service';
import { comixService } from '../services/comixService';
import { doujindesuService } from '../services/doujindesuService';
import { nhentaiService } from '../services/nhentaiService';
import { keiolBridge } from '../services/keiolBridge';
import { MOBILE_FALLBACK_VERSION } from '../services/licenseConfig';
import { mobileLicenseService } from '../services/licenseService';
import { showMobileUpdateModal } from '../components/licenseGate';
import { openIdlixLoginModal } from './filmSeriesView';
import { openDetailSheet } from '../components/detailSheet';
import { comicReader } from '../reader/comicReader';
import { showToast } from '../components/toast';
import { DownloadItem } from '../types';

type ProfileSubTab = 'playlist' | 'downloads' | 'history' | 'settings';

let activeSubTab: ProfileSubTab = 'playlist';
let globalListenersAttached = false;

export async function renderProfileView(container: HTMLElement): Promise<void> {
  container.innerHTML = '';

  const page = document.createElement('div');
  page.id = 'profile-page-root';
  page.style.cssText = `
    padding-top: calc(var(--top-bar-height) + var(--safe-top) + 12px);
    padding-left: max(16px, calc(var(--safe-left) + 16px));
    padding-right: max(16px, calc(var(--safe-right) + 16px));
    padding-bottom: 32px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  `;

  // 1. Account / App Header Card
  const headerCard = document.createElement('div');
  headerCard.id = 'profile-account-card';
  headerCard.style.cssText = `
    background: linear-gradient(135deg, #1d1d1d 0%, #151515 100%);
    border: 1px solid rgba(255,255,255,0.1);
    border-radius: 14px;
    padding: 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  `;
  headerCard.innerHTML = `
    <div style="display: flex; align-items: center; gap: 12px; min-width: 0;">
      <div style="
        width: 48px;
        height: 48px;
        border-radius: 12px;
        background: var(--brand-red, #E50914);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 20px;
        font-weight: 900;
        color: #FFFFFF;
        flex-shrink: 0;
      ">K</div>
      <div style="min-width: 0;">
        <div id="profile-account-title" style="font-size: 15px; font-weight: 800; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          Memeriksa Akun...
        </div>
        <div id="profile-account-subtitle" style="font-size: 12px; color: #B3B3B3; margin-top: 2px;">
          KEIOL Mobile v2.3.0
        </div>
      </div>
    </div>
    <div id="profile-account-action" style="flex-shrink: 0;"></div>
  `;
  page.appendChild(headerCard);

  // 2. 4 Segmented Sub-tabs (Daftar Putar | Unduhan | Riwayat | Pengaturan)
  const tabBar = document.createElement('div');
  tabBar.id = 'profile-subtab-bar';
  tabBar.style.cssText = `
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 6px;
    background: #1a1a1a;
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px;
    padding: 4px;
  `;

  const subTabs: Array<{ id: ProfileSubTab; label: string }> = [
    { id: 'playlist', label: 'Daftar Putar' },
    { id: 'downloads', label: 'Unduhan' },
    { id: 'history', label: 'Riwayat' },
    { id: 'settings', label: 'Pengaturan' },
  ];

  const subContent = document.createElement('div');
  subContent.id = 'profile-subcontent';
  subContent.style.cssText = 'display: flex; flex-direction: column; gap: 16px;';

  const renderTabButtons = () => {
    tabBar.innerHTML = subTabs
      .map((t) => {
        const isActive = activeSubTab === t.id;
        return `
          <button
            class="profile-subtab-btn"
            data-subtab="${t.id}"
            style="
              min-height: 44px;
              border: none;
              border-radius: 9px;
              font-size: 12px;
              font-weight: 700;
              padding: 0 4px;
              cursor: pointer;
              white-space: nowrap;
              overflow: hidden;
              text-overflow: ellipsis;
              background: ${isActive ? 'var(--brand-red, #E50914)' : 'transparent'};
              color: ${isActive ? '#FFFFFF' : '#B3B3B3'};
              transition: background-color 0.15s ease, color 0.15s ease;
            "
          >${t.label}</button>
        `;
      })
      .join('');

    tabBar.querySelectorAll('.profile-subtab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const nextTab = btn.getAttribute('data-subtab') as ProfileSubTab;
        if (nextTab && nextTab !== activeSubTab) {
          activeSubTab = nextTab;
          renderTabButtons();
          renderActiveSubTab(subContent, container);
        }
      });
    });
  };

  renderTabButtons();
  page.appendChild(tabBar);
  page.appendChild(subContent);
  container.appendChild(page);

  await refreshAccountHeader(headerCard, subContent, container);
  await renderActiveSubTab(subContent, container);

  if (!globalListenersAttached) {
    globalListenersAttached = true;
    window.addEventListener('keiol-downloads-updated', () => {
      const host = document.getElementById('profile-subcontent');
      const parent = document.getElementById('view-profile');
      if (host && parent && !parent.classList.contains('hidden') && activeSubTab === 'downloads') {
        renderDownloadsTab(host);
      }
    });
    window.addEventListener('keiol-bookmarks-updated', () => {
      const host = document.getElementById('profile-subcontent');
      const parent = document.getElementById('view-profile');
      if (host && parent && !parent.classList.contains('hidden') && activeSubTab === 'playlist') {
        renderPlaylistTab(host);
      }
    });
  }
}

async function refreshAccountHeader(
  headerCard: HTMLElement,
  subContent: HTMLElement,
  rootContainer: HTMLElement,
): Promise<void> {
  const titleEl = headerCard.querySelector('#profile-account-title');
  const subEl = headerCard.querySelector('#profile-account-subtitle');
  const actionEl = headerCard.querySelector('#profile-account-action');
  if (!titleEl || !subEl || !actionEl) return;

  try {
    const user = await filmSeriesService.getCurrentUser();
    if (user && (user.username || user.email)) {
      titleEl.textContent = user.username || user.email;
      subEl.textContent = 'Akun Streaming Aktif (Hingga 1080p)';
      actionEl.innerHTML = `<button id="btn-prof-logout" class="action-btn secondary" style="min-height: 44px; padding: 0 12px; font-size: 12px;">Keluar</button>`;
      actionEl.querySelector('#btn-prof-logout')?.addEventListener('click', async () => {
        await filmSeriesService.logout();
        showToast('Keluar dari akun streaming', 'info');
        await refreshAccountHeader(headerCard, subContent, rootContainer);
        if (activeSubTab === 'settings') await renderActiveSubTab(subContent, rootContainer);
      });
    } else {
      titleEl.textContent = 'Mode Tamu (Guest)';
      subEl.textContent = 'Masuk akun untuk kualitas streaming penuh';
      actionEl.innerHTML = `<button id="btn-prof-login" class="action-btn primary" style="min-height: 44px; padding: 0 12px; font-size: 12px;">Masuk</button>`;
      actionEl.querySelector('#btn-prof-login')?.addEventListener('click', () => {
        openIdlixLoginModal(async () => {
          await refreshAccountHeader(headerCard, subContent, rootContainer);
          if (activeSubTab === 'settings') await renderActiveSubTab(subContent, rootContainer);
        });
      });
    }
  } catch (_) {
    titleEl.textContent = 'KEIOL Mobile';
    subEl.textContent = 'KEIOL Mobile v2.3.0';
    actionEl.innerHTML = '';
  }
}

async function renderActiveSubTab(subContent: HTMLElement, rootContainer: HTMLElement): Promise<void> {
  if (activeSubTab === 'playlist') {
    renderPlaylistTab(subContent);
  } else if (activeSubTab === 'downloads') {
    await renderDownloadsTab(subContent);
  } else if (activeSubTab === 'history') {
    renderHistoryTab(subContent);
  } else {
    await renderSettingsTab(subContent, rootContainer);
  }
}

// =========================================================================
// SUB-TAB 1: DAFTAR PUTAR (Bookmarks)
// =========================================================================
function renderPlaylistTab(container: HTMLElement): void {
  const list = bookmarksStorage.getAll();
  container.innerHTML = '';

  if (list.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background: #191919; border: 1px solid rgba(255,255,255,0.07); border-radius: 14px; padding: 32px 20px;">
        <div style="font-size: 30px; margin-bottom: 10px;">📑</div>
        <div class="fallback-title">Daftar Putar Masih Kosong</div>
        <p class="fallback-desc" style="margin-bottom: 0;">Tekan tombol "Daftar Putar" atau ikon + di halaman detail untuk menyimpan anime, film, serial, atau komik.</p>
      </div>
    `;
    return;
  }

  const header = document.createElement('div');
  header.style.cssText = 'display: flex; justify-content: space-between; align-items: center;';
  header.innerHTML = `
    <span style="font-size: 14px; font-weight: 700; color: #FFFFFF;">Tersimpan (${list.length})</span>
  `;
  container.appendChild(header);

  const listWrap = document.createElement('div');
  listWrap.style.cssText = 'display: flex; flex-direction: column; gap: 10px;';

  list.forEach((entry: BookmarkEntry) => {
    const isComic =
      entry.type === 'comic' ||
      ['bacakomik', 'comix', 'komiktap', 'doujindesu', 'nhentai'].includes(entry.source);

    const card = document.createElement('div');
    card.style.cssText = `
      display: flex;
      align-items: center;
      gap: 12px;
      background: #1b1b1b;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 12px;
      padding: 10px;
    `;
    card.innerHTML = `
      <img
        src="${escapeHtml(entry.poster)}"
        alt="${escapeHtml(entry.title)}"
        style="width: 54px; height: 76px; border-radius: 8px; object-fit: cover; background: #262626; flex-shrink: 0;"
        loading="lazy"
      />
      <div style="flex: 1; min-width: 0; cursor: pointer;" class="bm-open-area">
        <div style="font-size: 14px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
          ${escapeHtml(entry.title)}
        </div>
        <div style="font-size: 11.5px; color: #B3B3B3; margin-top: 4px; display: flex; gap: 8px; flex-wrap: wrap;">
          <span>${isComic ? 'Komik' : entry.type === 'series' ? 'Serial' : entry.type === 'movie' ? 'Film' : 'Anime'}</span>
          ${entry.rating ? `<span>★ ${escapeHtml(entry.rating)}</span>` : ''}
          ${entry.year ? `<span>${escapeHtml(entry.year)}</span>` : ''}
        </div>
      </div>
      <button class="bm-remove-btn icon-btn" aria-label="Hapus ${escapeHtml(entry.title)}" style="min-width: 44px; min-height: 44px; color: #B3B3B3;">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
          <polyline points="3 6 5 6 21 6"></polyline>
          <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"></path>
          <path d="M10 11v6"></path>
          <path d="M14 11v6"></path>
        </svg>
      </button>
    `;

    card.querySelector('.bm-open-area')?.addEventListener('click', () => {
      if (isComic) {
        window.dispatchEvent(
          new CustomEvent('keiol-open-comic-detail', {
            detail: {
              comic: {
                id: entry.id,
                slug: entry.slug,
                title: entry.title,
                poster: entry.poster,
                url: entry.url,
                source: entry.source,
                rating: entry.rating,
                year: entry.year,
              },
            },
          }),
        );
      } else {
        openDetailSheet({
          id: entry.id,
          slug: entry.slug,
          title: entry.title,
          poster: entry.poster,
          backdrop: entry.poster,
          url: entry.url,
          type: entry.type,
          source: entry.source,
          rating: entry.rating,
          year: entry.year,
          quality: entry.quality,
        });
      }
    });

    card.querySelector('.bm-remove-btn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      bookmarksStorage.remove(entry.id);
      showToast('Dihapus dari Daftar Putar', 'info');
      renderPlaylistTab(container);
    });

    listWrap.appendChild(card);
  });

  container.appendChild(listWrap);
}

// =========================================================================
// SUB-TAB 2: UNDUHAN OFFLINE & PENYIMPANAN (Real StatFs)
// =========================================================================
async function renderDownloadsTab(container: HTMLElement): Promise<void> {
  const storage = await downloadManager.getStorageUsage();
  const downloads = downloadManager.getDownloads();

  container.innerHTML = '';

  // Real Android Storage Card
  const storageCard = document.createElement('div');
  storageCard.style.cssText = `
    background: #1b1b1b;
    border: 1px solid rgba(255,255,255,0.08);
    border-radius: 12px;
    padding: 14px;
  `;

  const totalText = storage.totalBytes > 0 ? downloadManager.formatBytes(storage.totalBytes) : 'Tidak tersedia';
  const keiolText = downloadManager.formatBytes(storage.usedBytes);
  const sysText = downloadManager.formatBytes(storage.systemBytes);
  const freeText = downloadManager.formatBytes(storage.freeBytes);

  storageCard.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
      <span style="font-size: 13px; font-weight: 700; color: #FFFFFF;">Penyimpanan Perangkat</span>
      <span style="font-size: 12px; color: #B3B3B3;">Total: ${totalText}</span>
    </div>
    <div style="width: 100%; height: 10px; border-radius: 999px; background: #2c2c2c; overflow: hidden; display: flex;">
      <div style="width: ${storage.usedPercent}%; background: var(--brand-red, #E50914); height: 100%;"></div>
      <div style="width: ${storage.systemPercent}%; background: #52525b; height: 100%;"></div>
    </div>
    <div style="display: flex; flex-wrap: wrap; gap: 12px; margin-top: 10px; font-size: 11.5px; color: #D4D4D8;">
      <span style="display: inline-flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 50%; background: var(--brand-red, #E50914);"></span>
        Unduhan KEIOL: ${keiolText}
      </span>
      <span style="display: inline-flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 50%; background: #52525b;"></span>
        Sistem: ${sysText}
      </span>
      <span style="display: inline-flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 50%; background: #2c2c2c; border: 1px solid #666;"></span>
        Tersisa: ${freeText}
      </span>
    </div>
  `;
  container.appendChild(storageCard);

  if (downloads.length === 0) {
    const emptyBox = document.createElement('div');
    emptyBox.className = 'empty-state';
    emptyBox.style.cssText = 'background: #191919; border: 1px solid rgba(255,255,255,0.07); border-radius: 14px; padding: 32px 20px;';
    emptyBox.innerHTML = `
      <div style="font-size: 30px; margin-bottom: 10px;">⬇️</div>
      <div class="fallback-title">Belum Ada Unduhan Offline</div>
      <p class="fallback-desc" style="margin-bottom: 0;">Buka detail film, episode anime, atau chapter komik lalu ketuk Unduh untuk menyimpan media ke perangkat ini.</p>
    `;
    container.appendChild(emptyBox);
    return;
  }

  const listWrap = document.createElement('div');
  listWrap.style.cssText = 'display: flex; flex-direction: column; gap: 12px;';

  downloads.forEach((item: DownloadItem) => {
    const card = document.createElement('div');
    card.style.cssText = `
      background: #1b1b1b;
      border: 1px solid rgba(255,255,255,0.08);
      border-radius: 12px;
      padding: 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    `;

    const sizeBytes = item.status === 'completed' ? (item.totalBytes || item.downloadedBytes) : item.downloadedBytes;
    const sizeLabel = sizeBytes > 0 ? downloadManager.formatBytes(sizeBytes) : 'Menghitung...';
    let statusBadge = 'Selesai Offline';
    let badgeColor = '#22c55e';
    if (item.status === 'downloading') {
      statusBadge = `Mengunduh ${item.progress}%`;
      badgeColor = '#3b82f6';
    } else if (item.status === 'pending') {
      statusBadge = 'Menyiapkan...';
      badgeColor = '#eab308';
    } else if (item.status === 'paused') {
      statusBadge = `Dijeda (${item.progress}%)`;
      badgeColor = '#f59e0b';
    } else if (item.status === 'failed') {
      statusBadge = 'Gagal';
      badgeColor = '#ef4444';
    }

    card.innerHTML = `
      <div style="display: flex; gap: 12px; align-items: center;">
        <img
          src="${escapeHtml(item.poster)}"
          alt="${escapeHtml(item.title)}"
          style="width: 56px; height: 76px; border-radius: 8px; object-fit: cover; background: #262626; flex-shrink: 0;"
          loading="lazy"
        />
        <div style="flex: 1; min-width: 0;">
          <div style="font-size: 14px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(item.title)}
          </div>
          <div style="font-size: 12px; color: #B3B3B3; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(item.subTitle || (item.mediaType === 'comic' ? 'Chapter Offline' : 'Video Offline'))}
          </div>
          <div style="display: flex; align-items: center; gap: 8px; margin-top: 6px; font-size: 11px;">
            <span style="color: ${badgeColor}; font-weight: 700;">${statusBadge}</span>
            <span style="color: #888;">•</span>
            <span style="color: #B3B3B3;">${sizeLabel}</span>
            <span style="color: #888;">•</span>
            <span style="color: #B3B3B3; text-transform: uppercase;">${escapeHtml(item.fileType || item.mediaType)}</span>
          </div>
          ${item.status !== 'completed' ? `
            <div style="width: 100%; height: 5px; border-radius: 99px; background: #2c2c2c; margin-top: 6px; overflow: hidden;">
              <div style="width: ${Math.max(2, item.progress)}%; height: 100%; background: ${badgeColor}; transition: width 0.2s ease;"></div>
            </div>
          ` : ''}
        </div>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        ${item.status === 'completed' ? `
          <button class="dl-play-btn action-btn primary" style="flex: 1; min-height: 44px; font-size: 12.5px;">
            ${item.mediaType === 'comic' ? 'Baca Offline' : 'Putar Offline'}
          </button>
        ` : item.status === 'downloading' ? `
          <button class="dl-pause-btn action-btn secondary" style="flex: 1; min-height: 44px; font-size: 12.5px;">
            Jeda
          </button>
        ` : `
          <button class="dl-resume-btn action-btn primary" style="flex: 1; min-height: 44px; font-size: 12.5px;">
            Lanjutkan
          </button>
        `}
        <button class="dl-delete-btn action-btn secondary" style="min-height: 44px; padding: 0 14px; font-size: 12.5px; color: #f87171;">
          Hapus
        </button>
      </div>
    `;

    card.querySelector('.dl-play-btn')?.addEventListener('click', async () => {
      if (item.mediaType === 'comic') {
        const offlinePages = downloadManager.getOfflineComicPages(item.id);
        if (offlinePages.length === 0) {
          showToast('File halaman komik offline tidak ditemukan', 'error');
          return;
        }
        await comicReader.openChapter({
          comicTitle: item.title,
          comicSlug: item.mediaId,
          chapterUrl: item.remoteUrl || item.id,
          chapterTitle: item.subTitle || 'Chapter Offline',
          poster: item.poster,
          source: 'bacakomik',
          offlinePages,
        });
      } else {
        const localUrl = await downloadManager.getLocalPlaybackUrl(item.id);
        if (!localUrl) {
          showToast('File video offline tidak ditemukan', 'error');
          return;
        }
        window.dispatchEvent(
          new CustomEvent('keiol-play-media', {
            detail: {
              media: {
                id: item.mediaId,
                slug: item.mediaId,
                title: item.title,
                poster: item.poster,
                backdrop: item.poster,
                url: localUrl,
                type: 'movie',
                source: 'offline',
                episodes: [
                  {
                    id: item.id,
                    number: 1,
                    title: item.subTitle || 'Video Offline',
                    url: localUrl,
                    streamUrl: localUrl,
                  },
                ],
              },
              episodeId: item.id,
              streamUrl: localUrl,
              episodeUrl: localUrl,
            },
          }),
        );
      }
    });

    card.querySelector('.dl-pause-btn')?.addEventListener('click', () => {
      downloadManager.pauseDownload(item.id);
      renderDownloadsTab(container);
    });

    card.querySelector('.dl-resume-btn')?.addEventListener('click', () => {
      downloadManager.resumeDownload(item.id);
      renderDownloadsTab(container);
    });

    card.querySelector('.dl-delete-btn')?.addEventListener('click', async () => {
      await downloadManager.deleteDownload(item.id);
      showToast('Unduhan dihapus dari penyimpanan', 'info');
      await renderDownloadsTab(container);
    });

    listWrap.appendChild(card);
  });

  container.appendChild(listWrap);
}

// =========================================================================
// SUB-TAB 3: RIWAYAT TONTON & BACA (Isolated from 18+)
// =========================================================================
function renderHistoryTab(container: HTMLElement): void {
  const watchList = historyStorage.getRecentWatchList(25);
  const comicList = historyStorage.getRecentComicList(25, 'standard');
  container.innerHTML = '';

  if (watchList.length === 0 && comicList.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="background: #191919; border: 1px solid rgba(255,255,255,0.07); border-radius: 14px; padding: 32px 20px;">
        <div style="font-size: 30px; margin-bottom: 10px;">🕒</div>
        <div class="fallback-title">Belum Ada Riwayat</div>
        <p class="fallback-desc" style="margin-bottom: 0;">Riwayat anime, film, serial, dan komik yang Anda buka akan tampil di sini.</p>
      </div>
    `;
    return;
  }

  if (watchList.length > 0) {
    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-size: 14px; font-weight: 700; color: #FFFFFF;';
    titleEl.textContent = `Riwayat Tontonan (${watchList.length})`;
    container.appendChild(titleEl);

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

    watchList.forEach((h: HistoryItem) => {
      const card = document.createElement('div');
      card.style.cssText = `
        display: flex;
        align-items: center;
        gap: 12px;
        background: #1b1b1b;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 12px;
        padding: 10px;
      `;

      const pct = h.duration > 0 ? Math.min(100, Math.round((h.currentTime / h.duration) * 100)) : 0;
      const timeTxt = `${formatShortTime(h.currentTime)} / ${formatShortTime(h.duration)}`;

      card.innerHTML = `
        <img
          src="${escapeHtml(h.poster || '')}"
          alt="${escapeHtml(h.animeTitle || h.title || '')}"
          style="width: 54px; height: 74px; border-radius: 8px; object-fit: cover; background: #262626; flex-shrink: 0;"
          loading="lazy"
        />
        <div class="hist-open-area" style="flex: 1; min-width: 0; cursor: pointer;">
          <div style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(h.animeTitle || h.title || 'Video')}
          </div>
          <div style="font-size: 12px; color: #B3B3B3; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(h.episodeTitle || 'Episode')}
          </div>
          <div style="font-size: 11px; color: #888; margin-top: 4px;">
            ${h.completed ? 'Selesai ditonton' : `${timeTxt} (${pct}%)`}
          </div>
        </div>
        <button class="hist-del-btn icon-btn" aria-label="Hapus riwayat" style="min-width: 44px; min-height: 44px; color: #B3B3B3;">✕</button>
      `;

      card.querySelector('.hist-open-area')?.addEventListener('click', () => {
        window.dispatchEvent(
          new CustomEvent('keiol-play-media', {
            detail: {
              media: {
                id: h.animeSlug || h.id,
                slug: h.animeSlug || h.id,
                title: h.animeTitle || h.title,
                poster: h.poster,
                backdrop: h.poster,
                url: h.episodeUrl || h.url,
                type: h.type || (h.source === 'lk21' || h.source === 'film' ? 'movie' : 'anime'),
                source: h.source || 'anime',
              },
              episodeUrl: h.episodeUrl,
              episodeId: h.episodeUrl,
            },
          }),
        );
      });

      card.querySelector('.hist-del-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        historyStorage.remove(h.episodeUrl || h.animeSlug);
        serviceHistoryStorage.removeHistory(h.episodeUrl || h.animeSlug).catch(() => {});
        renderHistoryTab(container);
      });

      wrap.appendChild(card);
    });

    container.appendChild(wrap);
  }

  if (comicList.length > 0) {
    const titleEl = document.createElement('div');
    titleEl.style.cssText = 'font-size: 14px; font-weight: 700; color: #FFFFFF; margin-top: 6px;';
    titleEl.textContent = `Riwayat Komik (${comicList.length})`;
    container.appendChild(titleEl);

    const wrap = document.createElement('div');
    wrap.style.cssText = 'display: flex; flex-direction: column; gap: 8px;';

    comicList.forEach((c: HistoryItem) => {
      const card = document.createElement('div');
      card.style.cssText = `
        display: flex;
        align-items: center;
        gap: 12px;
        background: #1b1b1b;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 12px;
        padding: 10px;
      `;
      card.innerHTML = `
        <img
          src="${escapeHtml(c.poster || '')}"
          alt="${escapeHtml(c.comicTitle || c.title || '')}"
          style="width: 54px; height: 74px; border-radius: 8px; object-fit: cover; background: #262626; flex-shrink: 0;"
          loading="lazy"
        />
        <div class="hist-comic-open" style="flex: 1; min-width: 0; cursor: pointer;">
          <div style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            ${escapeHtml(c.comicTitle || c.title || 'Komik')}
          </div>
          <div style="font-size: 12px; color: #B3B3B3; margin-top: 2px;">
            ${escapeHtml(c.chapterTitle || 'Chapter')}
          </div>
          <div style="font-size: 11px; color: #888; margin-top: 4px;">
            Hal. ${(c.pageIndex || 0) + 1}${c.totalPages ? ` / ${c.totalPages}` : ''}
          </div>
        </div>
        <button class="hist-comic-del icon-btn" aria-label="Hapus riwayat komik" style="min-width: 44px; min-height: 44px; color: #B3B3B3;">✕</button>
      `;

      card.querySelector('.hist-comic-open')?.addEventListener('click', () => {
        comicReader.openChapter({
          comicTitle: c.comicTitle || c.title || 'Komik',
          comicSlug: c.comicSlug || '',
          chapterUrl: c.chapterUrl || c.episodeUrl,
          chapterTitle: c.chapterTitle || 'Chapter',
          poster: c.poster,
          source: (c.source as any) || 'bacakomik',
        });
      });

      card.querySelector('.hist-comic-del')?.addEventListener('click', (e) => {
        e.stopPropagation();
        historyStorage.remove(c.chapterUrl || c.episodeUrl);
        renderHistoryTab(container);
      });

      wrap.appendChild(card);
    });

    container.appendChild(wrap);
  }
}

// =========================================================================
// SUB-TAB 4: PENGATURAN & PEMBERSIH DATA (PC v2.3.0 Parity)
// =========================================================================
async function renderSettingsTab(container: HTMLElement, rootContainer: HTMLElement): Promise<void> {
  const savedSpeed = localStorage.getItem('keiol_setting_speed') || '1';
  const savedQuality = localStorage.getItem('keiol_setting_quality') || 'Auto';
  const savedAniskipRaw =
    localStorage.getItem('keiol_setting_aniskip') ?? localStorage.getItem('keiol_aniskip_auto');
  const savedAniskip = savedAniskipRaw !== 'false';
  const savedDoh = localStorage.getItem('keiol_setting_doh') !== 'false';
  const savedFilmServer = getSavedDefaultFilmServer();
  const savedSkipSec = getSavedSkipIntroSeconds();
  const knownFilmServers = ['cast', 'p2p', 'hydrax', 'turbovip'];
  const filmServerOptions: Array<{ id: string; label: string }> = [
    { id: 'cast', label: 'Cast (Default Cepat)' },
    { id: 'p2p', label: 'P2P (Direct Stream)' },
    { id: 'hydrax', label: 'Hydrax' },
    { id: 'turbovip', label: 'TurboVIP' },
  ];
  if (!knownFilmServers.includes(savedFilmServer)) {
    filmServerOptions.push({ id: savedFilmServer, label: `${savedFilmServer.toUpperCase()} (Kustom)` });
  }
  const savedComicMode = localStorage.getItem('keiol_setting_comic_mode') || 'longstrip';
  const savedAccent = getSavedAccentHex();
  const subSettings = subtitleSettingsManager.getSettings();
  const licenseSession = mobileLicenseService.getStoredSession();
  const devIdentity = await mobileLicenseService.getDeviceIdentity().catch(() => ({
    deviceId: '-',
    deviceName: 'Android',
    appVersion: MOBILE_FALLBACK_VERSION
  }));

  container.innerHTML = `
    <!-- Section 0: KEIOL License & Updates (Cloudflare) -->
    <div style="background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px;">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap;">
        <div style="font-size: 14px; font-weight: 800; color: #FFFFFF;">Lisensi &amp; Pembaruan KEIOL</div>
        <span style="font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 4px; background: rgba(34,197,94,0.16); color: #86EFAC; border: 1px solid rgba(34,197,94,0.4);">
          ${licenseSession ? 'AKTIF (1 PERANGKAT)' : 'BELUM AKTIF'}
        </span>
      </div>
      <div style="font-size: 12.5px; color: #D4D4D4; line-height: 1.5;">
        <div>Username: <strong style="color: #FFFFFF;">${escapeHtml(licenseSession?.username || '-')}</strong></div>
        <div>Kunci: <code style="color: #D4D4D4;">${escapeHtml(licenseSession?.keyHint || '-')}</code></div>
        <div>Perangkat: ${escapeHtml(devIdentity.deviceName)} | Versi: v${escapeHtml(devIdentity.appVersion)}</div>
      </div>
      <div style="display: flex; flex-wrap: wrap; gap: 8px;">
        <button id="btn-mob-check-update" class="action-btn primary" style="flex: 1; min-width: 140px; min-height: 44px; font-size: 12.5px;">Cek Pembaruan</button>
        <button id="btn-mob-verify-license" class="action-btn secondary" style="flex: 1; min-width: 130px; min-height: 44px; font-size: 12.5px;">Verifikasi Lisensi</button>
      </div>
      <button id="btn-mob-logout-license" class="action-btn secondary" style="width: 100%; min-height: 44px; font-size: 12.5px; color: #FCA5A5; border: 1px solid rgba(239,68,68,0.4);">
        Keluar dari Lisensi Ini
      </button>
    </div>

    <!-- Section 1: Player & Reader Settings -->
    <div style="background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 14px;">
      <div style="font-size: 14px; font-weight: 800; color: #FFFFFF;">Pemutar Video &amp; Pembaca</div>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Kecepatan Putar Default</span>
        <select id="set-default-speed" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          ${['0.5', '0.75', '1', '1.25', '1.5', '2', '3', '4']
            .map((sp) => `<option value="${sp}" ${savedSpeed === sp ? 'selected' : ''}>${sp}x</option>`)
            .join('')}
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Kualitas Streaming Default</span>
        <select id="set-default-quality" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          ${['Auto', '1080p', '720p', '480p', '360p']
            .map((q) => `<option value="${q}" ${savedQuality === q ? 'selected' : ''}>${q}</option>`)
            .join('')}
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <div>
          <div style="font-size: 13px; color: #E5E5E5;">Server Default Film</div>
          <div style="font-size: 11px; color: #9CA3AF;">Otomatis dipilih saat memutar Film &amp; Serial</div>
        </div>
        <select id="set-default-film-server" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px; max-width: 170px;">
          ${filmServerOptions
            .map((srv) => `<option value="${escapeHtml(srv.id)}" ${savedFilmServer === srv.id ? 'selected' : ''}>${escapeHtml(srv.label)}</option>`)
            .join('')}
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <div>
          <div style="font-size: 13px; color: #E5E5E5;">Auto Skip Intro / Outro</div>
          <div style="font-size: 11px; color: #9CA3AF;">Lewati intro otomatis via AniSkip</div>
        </div>
        <input id="set-aniskip-toggle" type="checkbox" ${savedAniskip ? 'checked' : ''} style="width: 22px; height: 22px; accent-color: var(--brand-red, #E50914);" />
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <div>
          <div style="font-size: 13px; color: #E5E5E5;">Built-in DoH Proxy (1.1.1.1)</div>
          <div style="font-size: 11px; color: #9CA3AF;">Bypass blokir ISP via Cloudflare DNS &amp; TLS SNI</div>
        </div>
        <input id="set-doh-toggle" type="checkbox" ${savedDoh ? 'checked' : ''} style="width: 22px; height: 22px; accent-color: var(--brand-red, #E50914);" />
      </label>

      <div>
        <div style="font-size: 13px; color: #E5E5E5; margin-bottom: 8px;">Durasi Tombol Skip Intro (${savedSkipSec} detik)</div>
        <div style="display: flex; gap: 6px; flex-wrap: wrap;">
          ${[60, 85, 90, 120]
            .map(
              (sec) => `
            <button class="skip-preset-btn" data-sec="${sec}" style="
              min-height: 44px;
              padding: 0 14px;
              border-radius: 8px;
              font-size: 12.5px;
              font-weight: 700;
              border: 1px solid ${savedSkipSec === sec ? 'var(--brand-red, #E50914)' : 'rgba(255,255,255,0.14)'};
              background: ${savedSkipSec === sec ? 'var(--brand-red, #E50914)' : '#262626'};
              color: #FFFFFF;
              cursor: pointer;
            ">${sec}s</button>
          `,
            )
            .join('')}
          <input id="set-skip-custom" type="number" min="5" max="300" value="${savedSkipSec}" aria-label="Durasi skip kustom" style="
            width: 78px;
            min-height: 44px;
            background: #262626;
            border: 1px solid rgba(255,255,255,0.14);
            border-radius: 8px;
            color: #FFFFFF;
            padding: 0 10px;
            font-size: 13px;
          " />
        </div>
      </div>

      <label style="display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Mode Baca Komik</span>
        <select id="set-comic-mode" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          <option value="longstrip" ${savedComicMode === 'longstrip' ? 'selected' : ''}>Gulir Vertikal (Webtoon)</option>
          <option value="paged" ${savedComicMode === 'paged' ? 'selected' : ''}>Halaman Per Halaman</option>
        </select>
      </label>
    </div>

    <!-- Section 2: Accent Color Presets -->
    <div style="background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 12px;">
      <div style="font-size: 14px; font-weight: 800; color: #FFFFFF;">Tema &amp; Warna Aksen</div>
      <div style="display: flex; gap: 10px; flex-wrap: wrap;">
        ${ACCENT_PRESETS.map((preset) => {
          const isSel = preset.hex.toLowerCase() === savedAccent.toLowerCase();
          return `
            <button
              class="accent-preset-btn"
              data-hex="${preset.hex}"
              title="${escapeHtml(preset.name)}"
              style="
                min-height: 44px;
                min-width: 44px;
                padding: 0 12px;
                border-radius: 10px;
                border: 2px solid ${isSel ? '#FFFFFF' : 'rgba(255,255,255,0.14)'};
                background: #262626;
                display: inline-flex;
                align-items: center;
                gap: 8px;
                color: #FFFFFF;
                font-size: 12px;
                font-weight: 600;
                cursor: pointer;
              "
            >
              <span style="width: 14px; height: 14px; border-radius: 50%; background: ${preset.hex}; display: inline-block;"></span>
              <span>${escapeHtml(preset.name.split(' ')[0])}</span>
            </button>
          `;
        }).join('')}
      </div>
    </div>

    <!-- Section 3: Subtitle Style & Live Preview -->
    <div style="background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 12px;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <div style="font-size: 14px; font-weight: 800; color: #FFFFFF;">Gaya Subtitle Video</div>
        <button id="btn-reset-subtitle" class="text-btn" style="min-height: 44px; color: #f87171; font-size: 12px;">Reset Default</button>
      </div>

      <div style="
        background: linear-gradient(135deg, #27272a, #111827);
        border: 1px solid rgba(255,255,255,0.12);
        border-radius: 10px;
        min-height: 68px;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 10px;
        text-align: center;
      ">
        <span id="settings-subtitle-preview" style="display: inline-block; padding: 4px 10px; border-radius: 4px;">
          Pratinjau teks subtitle video seperti ini.
        </span>
      </div>

      <label style="display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Ukuran Teks</span>
        <select id="sub-font-size" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          <option value="75" ${subSettings.fontSize === 75 ? 'selected' : ''}>Kecil (75%)</option>
          <option value="100" ${subSettings.fontSize === 100 ? 'selected' : ''}>Normal (100%)</option>
          <option value="125" ${subSettings.fontSize === 125 ? 'selected' : ''}>Besar (125%)</option>
          <option value="150" ${subSettings.fontSize === 150 ? 'selected' : ''}>Ekstra (150%)</option>
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Warna Teks</span>
        <select id="sub-font-color" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          <option value="#ffffff" ${subSettings.fontColor.toLowerCase() === '#ffffff' ? 'selected' : ''}>Putih</option>
          <option value="#ffff00" ${subSettings.fontColor.toLowerCase() === '#ffff00' ? 'selected' : ''}>Kuning</option>
          <option value="#00ffff" ${subSettings.fontColor.toLowerCase() === '#00ffff' ? 'selected' : ''}>Sian</option>
          <option value="#00ff00" ${subSettings.fontColor.toLowerCase() === '#00ff00' ? 'selected' : ''}>Hijau</option>
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Opasitas Latar</span>
        <select id="sub-bg-opacity" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          <option value="0" ${subSettings.backgroundOpacity === 0 ? 'selected' : ''}>Transparan (0%)</option>
          <option value="50" ${subSettings.backgroundOpacity === 50 ? 'selected' : ''}>Sedang (50%)</option>
          <option value="75" ${subSettings.backgroundOpacity === 75 ? 'selected' : ''}>Gelap (75%)</option>
          <option value="100" ${subSettings.backgroundOpacity === 100 ? 'selected' : ''}>Pekat (100%)</option>
        </select>
      </label>

      <label style="display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <span style="font-size: 13px; color: #E5E5E5;">Jenis Huruf</span>
        <select id="sub-font-family" style="min-height: 44px; background: #262626; border: 1px solid rgba(255,255,255,0.14); border-radius: 8px; color: #FFFFFF; padding: 0 12px; font-size: 13px;">
          <option value="proportional-sans" ${subSettings.fontFamily === 'proportional-sans' ? 'selected' : ''}>Sans-Serif Modern</option>
          <option value="proportional-serif" ${subSettings.fontFamily === 'proportional-serif' ? 'selected' : ''}>Serif Klasik</option>
          <option value="monospace-sans" ${subSettings.fontFamily === 'monospace-sans' ? 'selected' : ''}>Monospace</option>
        </select>
      </label>
    </div>

    <!-- Section 4: Data & Pembersihan (6-Action Eraser) -->
    <div style="background: #1b1b1b; border: 1px solid rgba(255,255,255,0.08); border-radius: 14px; padding: 14px; display: flex; flex-direction: column; gap: 10px;">
      <div style="font-size: 14px; font-weight: 800; color: #FFFFFF;">Manajemen Data &amp; Pembersihan</div>
      <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px;">
        <button id="btn-erase-history" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px;">Hapus Histori</button>
        <button id="btn-erase-continue" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px;">Hapus Lanjutkan</button>
        <button id="btn-erase-playlist" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px;">Hapus Daftar Putar</button>
        <button id="btn-erase-cache" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px;">Hapus Cache</button>
        <button id="btn-erase-prefs" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px;">Hapus Setelan</button>
        <button id="btn-erase-factory" class="action-btn secondary" style="min-height: 44px; font-size: 12px; padding: 0 10px; color: #f87171; border: 1px solid rgba(239,68,68,0.4);">Reset Pabrik</button>
      </div>
    </div>

    <!-- App Version Footer -->
    <div style="text-align: center; font-size: 12px; color: #B3B3B3; padding-top: 4px;">
      KEIOL Mobile v${escapeHtml(devIdentity.appVersion)} | Universal Media &amp; Comic Client
    </div>
  `;

  // Bind KEIOL License & Cloudflare Update buttons
  container.querySelector('#btn-mob-check-update')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'Memeriksa...';
    try {
      const upd = await mobileLicenseService.checkMobileUpdate();
      if (upd.hasUpdate) {
        showMobileUpdateModal(upd);
      } else {
        showToast(`KEIOL Mobile sudah versi terbaru (v${upd.currentVersion})`, 'success');
      }
    } catch (err: any) {
      showToast(err?.message || 'Gagal memeriksa pembaruan', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Cek Pembaruan';
    }
  });

  container.querySelector('#btn-mob-verify-license')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'Memverifikasi...';
    try {
      const res = await mobileLicenseService.verifySession();
      if (res.licensed) {
        showToast(res.offlineGrace ? 'Lisensi aktif (mode offline sementara)' : 'Lisensi terverifikasi aktif di Cloudflare', 'success');
      } else {
        showToast(res.message || 'Lisensi tidak valid', 'error');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Verifikasi Lisensi';
    }
  });

  container.querySelector('#btn-mob-logout-license')?.addEventListener('click', async () => {
    const ok = window.confirm('Keluar dari lisensi KEIOL di aplikasi ini? Catatan: key tetap terikat ke perangkat ini sampai direset admin.');
    if (!ok) return;
    await mobileLicenseService.logout();
  });

  // Apply live subtitle preview
  const previewEl = container.querySelector('#settings-subtitle-preview') as HTMLElement | null;
  if (previewEl) {
    subtitleSettingsManager.applyToElement(previewEl, true);
  }

  // Bind Player & Reader controls
  container.querySelector('#set-default-speed')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    localStorage.setItem('keiol_setting_speed', val);
    showToast(`Kecepatan default: ${val}x`, 'success');
  });

  container.querySelector('#set-default-quality')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    localStorage.setItem('keiol_setting_quality', val);
    showToast(`Kualitas default: ${val}`, 'success');
  });

  container.querySelector('#set-default-film-server')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    const saved = saveDefaultFilmServer(val);
    showToast(`Server default Film diatur ke ${saved.toUpperCase()}`, 'success');
  });

  container.querySelector('#set-aniskip-toggle')?.addEventListener('change', (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    localStorage.setItem('keiol_setting_aniskip', String(checked));
    localStorage.setItem('keiol_aniskip_auto', String(checked));
    showToast(checked ? 'Auto Skip Intro aktif' : 'Auto Skip Intro nonaktif', 'info');
  });

  container.querySelector('#set-doh-toggle')?.addEventListener('change', (e) => {
    const checked = (e.target as HTMLInputElement).checked;
    localStorage.setItem('keiol_setting_doh', String(checked));
    showToast(
      checked ? 'Built-in DoH Proxy (Cloudflare 1.1.1.1) aktif' : 'Built-in DoH Proxy dinonaktifkan',
      checked ? 'success' : 'info',
    );
  });

  container.querySelectorAll('.skip-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const sec = Number(btn.getAttribute('data-sec') || '85');
      saveSkipIntroSeconds(sec);
      showToast(`Durasi Skip Intro diatur ke ${sec} detik`, 'success');
      renderSettingsTab(container, rootContainer);
    });
  });

  container.querySelector('#set-skip-custom')?.addEventListener('change', (e) => {
    const val = Number((e.target as HTMLInputElement).value);
    const saved = saveSkipIntroSeconds(val);
    showToast(`Durasi Skip Intro diatur ke ${saved} detik`, 'success');
    renderSettingsTab(container, rootContainer);
  });

  container.querySelector('#set-comic-mode')?.addEventListener('change', (e) => {
    const val = (e.target as HTMLSelectElement).value;
    localStorage.setItem('keiol_setting_comic_mode', val);
    showToast(`Mode baca: ${val === 'longstrip' ? 'Gulir Vertikal' : 'Per Halaman'}`, 'success');
  });

  // Bind Accent Presets
  container.querySelectorAll('.accent-preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const hex = btn.getAttribute('data-hex') || '#E50914';
      applyAccentColor(hex);
      showToast('Warna aksen diperbarui', 'success');
      renderProfileView(rootContainer);
    });
  });

  // Bind Subtitle Controls
  const updateSubtitlePreview = () => {
    if (previewEl) subtitleSettingsManager.applyToElement(previewEl, true);
  };

  container.querySelector('#sub-font-size')?.addEventListener('change', (e) => {
    subtitleSettingsManager.updateSetting('fontSize', Number((e.target as HTMLSelectElement).value));
    updateSubtitlePreview();
  });
  container.querySelector('#sub-font-color')?.addEventListener('change', (e) => {
    subtitleSettingsManager.updateSetting('fontColor', (e.target as HTMLSelectElement).value);
    updateSubtitlePreview();
  });
  container.querySelector('#sub-bg-opacity')?.addEventListener('change', (e) => {
    subtitleSettingsManager.updateSetting('backgroundOpacity', Number((e.target as HTMLSelectElement).value));
    updateSubtitlePreview();
  });
  container.querySelector('#sub-font-family')?.addEventListener('change', (e) => {
    subtitleSettingsManager.updateSetting('fontFamily', (e.target as HTMLSelectElement).value);
    updateSubtitlePreview();
  });
  container.querySelector('#btn-reset-subtitle')?.addEventListener('click', () => {
    subtitleSettingsManager.resetToDefaults();
    showToast('Gaya subtitle dikembalikan ke default', 'info');
    renderSettingsTab(container, rootContainer);
  });

  // Bind 6-Action Eraser
  container.querySelector('#btn-erase-history')?.addEventListener('click', async () => {
    historyStorage.clearVideoHistory();
    historyStorage.clearComicHistory();
    await serviceHistoryStorage.clearHistory().catch(() => {});
    showToast('Seluruh histori tontonan dan bacaan dihapus', 'success');
  });

  container.querySelector('#btn-erase-continue')?.addEventListener('click', () => {
    historyStorage.clearContinueWatching();
    showToast('Daftar Lanjutkan Menonton dibersihkan', 'success');
  });

  container.querySelector('#btn-erase-playlist')?.addEventListener('click', () => {
    bookmarksStorage.clear();
    showToast('Daftar Putar berhasil dikosongkan', 'success');
  });

  container.querySelector('#btn-erase-cache')?.addEventListener('click', async () => {
    const res = await keiolBridge.clearAppCache().catch(() => ({ cleared: true, freedBytes: 0 }));
    lk21Service.clearCache();
    filmSeriesService.clearCache();
    comixService.clearCache();
    doujindesuService.clearCache();
    nhentaiService.clearCache();
    try {
      localStorage.removeItem('keiol_cached_lk21_catalog_v1');
      localStorage.removeItem('keiol_cached_film_catalog');
    } catch (_) {}
    const mb = res.freedBytes > 0 ? ` (${downloadManager.formatBytes(res.freedBytes)})` : '';
    showToast(`Cache aplikasi berhasil dibersihkan${mb}`, 'success');
  });

  container.querySelector('#btn-erase-prefs')?.addEventListener('click', () => {
    resetAllAppPreferences();
    subtitleSettingsManager.resetToDefaults();
    showToast('Seluruh setelan dikembalikan ke default', 'success');
    renderProfileView(rootContainer);
  });

  container.querySelector('#btn-erase-factory')?.addEventListener('click', async () => {
    const ok = window.confirm('Reset Pabrik akan menghapus semua unduhan offline, histori, daftar putar, akun, dan setelan. Lanjutkan?');
    if (!ok) return;
    historyStorage.clearAll();
    await serviceHistoryStorage.clearHistory().catch(() => {});
    bookmarksStorage.clear();
    await downloadManager.clearAllDownloads();
    await filmSeriesService.logout().catch(() => {});
    await mobileLicenseService.logout().catch(() => {});
    resetAllAppPreferences();
    subtitleSettingsManager.resetToDefaults();
    await keiolBridge.clearAppCache().catch(() => {});
    lk21Service.clearCache();
    filmSeriesService.clearCache();
    comixService.clearCache();
    doujindesuService.clearCache();
    nhentaiService.clearCache();
    try {
      localStorage.removeItem('keiol_cached_lk21_catalog_v1');
      localStorage.removeItem('keiol_cached_film_catalog');
      localStorage.removeItem('keiol_film_source_pref');
    } catch (_) {}
    showToast('Reset pabrik selesai. Aplikasi disegarkan.', 'success');
    renderProfileView(rootContainer);
  });
}

function formatShortTime(sec: number): string {
  if (!sec || sec < 0) return '00:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function escapeHtml(str: any): string {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}
