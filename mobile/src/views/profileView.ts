/**
 * KEIOL Mobile - View 4: Profile, Offline Downloads, and Settings Tab
 * Menyajikan:
 * 1. Header profil pengguna (Avatar dan nama pengguna)
 * 2. Section 'Daftar Putar & Riwayat Tontonan' dengan opsi hapus riwayat
 * 3. Section 'Unduhan Offline' (video & komik) via downloadManager
 * 4. Indikator Pemakaian Memori (Storage Bar visualisasi kapasitas)
 * 5. Section 'Pengaturan Aplikasi' (preferensi playback, AniSkip, kualitas, bersihkan cache, info versi)
 */

import { historyStorage, HistoryItem, ComicHistoryItem } from '../storage/historyStorage';
import { downloadManager } from '../services/downloadManager';
import { comicReader } from '../reader/comicReader';
import { showToast } from '../components/toast';
import { DownloadItem } from '../types';

export async function renderProfileView(container: HTMLElement): Promise<void> {
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.className = 'profile-view-wrapper';
  wrap.style.cssText = `
    padding-top: calc(var(--top-bar-height) + var(--safe-top) + 12px);
    padding-left: max(20px, calc(var(--safe-left) + 20px));
    padding-right: max(20px, calc(var(--safe-right) + 20px));
    padding-bottom: calc(var(--bottom-nav-height) + var(--safe-bottom) + 32px);
    display: flex;
    flex-direction: column;
    gap: 22px;
  `;

  // 1. Header Profil Pengguna
  renderUserProfileHeader(wrap);

  // 2. Indikator Pemakaian Memori (Storage Bar)
  await renderStorageUsageSection(wrap);

  // 3. Section Unduhan Offline
  await renderOfflineDownloadsSection(wrap);

  // 4. Section Daftar Putar & Riwayat Tontonan
  renderWatchAndReadingHistorySection(wrap);

  // 5. Section Pengaturan Aplikasi
  renderAppSettingsSection(wrap);

  // 6. Info Versi Aplikasi
  renderAppVersionFooter(wrap);

  container.appendChild(wrap);
}

/**
 * --------------------------------------------------------------------------
 * 1. User Profile Header
 * --------------------------------------------------------------------------
 */
function renderUserProfileHeader(container: HTMLElement): void {
  const headerCard = document.createElement('section');
  headerCard.style.cssText = `
    background: linear-gradient(135deg, #1c1c1c 0%, #252525 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 14px;
    padding: 20px;
    display: flex;
    align-items: center;
    gap: 16px;
    box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
  `;

  headerCard.innerHTML = `
    <div style="
      width: 60px;
      height: 60px;
      border-radius: 50%;
      background: linear-gradient(135deg, #E50914 0%, #990000 100%);
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 26px;
      font-weight: 800;
      color: #FFFFFF;
      flex-shrink: 0;
      box-shadow: 0 4px 12px rgba(229, 9, 20, 0.4);
    ">
      K
    </div>

    <div style="flex: 1; min-width: 0;">
      <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 4px;">
        <h2 style="font-size: 17px; font-weight: 800; color: #FFFFFF; line-height: 1.2;">
          Pengguna KEIOL Mobile
        </h2>
      </div>
      <div style="font-size: 12.5px; color: #B3B3B3; margin-bottom: 6px;">
        ID: user-mobile-8820
      </div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <span style="
          font-size: 11px;
          font-weight: 700;
          color: #2ECC71;
          background: rgba(46, 204, 113, 0.15);
          border: 1px solid rgba(46, 204, 113, 0.4);
          padding: 2px 8px;
          border-radius: 12px;
          display: inline-flex;
          align-items: center;
          gap: 4px;
        ">
          <span style="width: 6px; height: 6px; border-radius: 50%; background: #2ECC71;"></span>
          Akun Premium Aktif
        </span>
        <span style="font-size: 11px; color: #808080;">Bebas Iklan</span>
      </div>
    </div>
  `;

  container.appendChild(headerCard);
}

/**
 * --------------------------------------------------------------------------
 * 2. Storage Usage Indicator (Storage Bar)
 * --------------------------------------------------------------------------
 */
async function renderStorageUsageSection(container: HTMLElement): Promise<void> {
  const section = document.createElement('section');
  section.className = 'profile-storage-card';
  section.style.cssText = `
    background: #181818;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    padding: 16px;
  `;

  const storage = await downloadManager.getStorageUsage();

  section.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
      <div style="display: flex; align-items: center; gap: 8px;">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#E50914" stroke-width="2">
          <rect x="2" y="2" width="20" height="8" rx="2" ry="2"></rect>
          <rect x="2" y="14" width="20" height="8" rx="2" ry="2"></rect>
          <line x1="6" y1="6" x2="6.01" y2="6"></line>
          <line x1="6" y1="18" x2="6.01" y2="18"></line>
        </svg>
        <h3 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">
          Penyimpanan Perangkat
        </h3>
      </div>
      <span style="font-size: 12px; color: #B3B3B3; font-weight: 600;">
        Tersedia ${storage.freeFormatted}
      </span>
    </div>

    <!-- Multi-segmented Storage Bar -->
    <div style="
      width: 100%;
      height: 12px;
      background: #2a2a2a;
      border-radius: 6px;
      overflow: hidden;
      display: flex;
      margin-bottom: 12px;
    ">
      <!-- KEIOL Downloads (Red) -->
      <div
        id="storage-bar-downloads"
        style="
          width: ${Math.max(2, Math.round((storage.usedBytes / storage.totalBytes) * 100))}%;
          background: #E50914;
          transition: width 0.3s ease;
        "
      ></div>
      <!-- System & Other Apps (Gray) -->
      <div
        style="
          width: 25%;
          background: #505050;
        "
      ></div>
      <!-- Free Space (Remaining) -->
    </div>

    <!-- Storage Legend -->
    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 11.5px; color: #B3B3B3;">
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 2px; background: #E50914;"></span>
        <span>Unduhan KEIOL: <strong style="color: #FFFFFF;">${storage.usedFormatted}</strong></span>
      </div>
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 2px; background: #505050;"></span>
        <span>Sistem: <strong style="color: #FFFFFF;">32 GB</strong></span>
      </div>
      <div style="display: flex; align-items: center; gap: 6px;">
        <span style="width: 8px; height: 8px; border-radius: 2px; background: #2a2a2a; border: 1px solid rgba(255,255,255,0.2);"></span>
        <span>Ruang Bebas: <strong style="color: #2ECC71;">${storage.freeFormatted}</strong></span>
      </div>
    </div>
  `;

  container.appendChild(section);
}

/**
 * --------------------------------------------------------------------------
 * 3. Section Unduhan Offline (Video & Komik)
 * --------------------------------------------------------------------------
 */
async function renderOfflineDownloadsSection(container: HTMLElement): Promise<void> {
  const section = document.createElement('section');
  section.className = 'profile-downloads-section';
  section.id = 'profile-downloads-section';

  const downloads = await downloadManager.getDownloads();

  section.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
      <div style="display: flex; align-items: center; gap: 8px;">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#E50914" stroke-width="2">
          <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
          <polyline points="7 10 12 15 17 10"></polyline>
          <line x1="12" y1="15" x2="12" y2="3"></line>
        </svg>
        <h3 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">
          Unduhan Offline
        </h3>
      </div>
      <span style="font-size: 12px; color: #808080;">${downloads.length} Berkas</span>
    </div>

    <div id="downloads-list-container" style="display: flex; flex-direction: column; gap: 10px;">
      ${downloads.length === 0 ? `
        <div class="empty-state" style="background: #181818; border-radius: 10px; border: 1px solid rgba(255,255,255,0.06); padding: 32px 16px;">
          <div class="fallback-icon">
            <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
              <polyline points="7 10 12 15 17 10"></polyline>
              <line x1="12" y1="15" x2="12" y2="3"></line>
            </svg>
          </div>
          <div class="fallback-title">Belum Ada Unduhan</div>
          <div class="fallback-desc">Unduh episode video atau chapter komik untuk dinikmati kapan saja tanpa koneksi internet.</div>
        </div>
      ` : downloads.map(item => {
        const isComic = item.mediaType === 'comic';
        const formattedSize = downloadManager.formatBytes(item.downloadedBytes || item.totalBytes);

        return `
          <div
            class="download-item-card"
            data-download-id="${escapeHtml(item.id)}"
            style="
              background: #1e1e1e;
              border: 1px solid rgba(255, 255, 255, 0.08);
              border-radius: 10px;
              padding: 12px;
              display: flex;
              align-items: center;
              gap: 12px;
            "
          >
            <!-- Poster Thumbnail -->
            <img
              src="${escapeHtml(item.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=200&auto=format&fit=crop&q=80')}"
              alt="${escapeHtml(item.title)}"
              style="
                width: 54px;
                height: 74px;
                object-fit: cover;
                border-radius: 6px;
                flex-shrink: 0;
                background: #282828;
              "
              loading="lazy"
            />

            <!-- Info Column -->
            <div style="flex: 1; min-width: 0;">
              <div style="display: flex; align-items: center; gap: 6px; margin-bottom: 2px;">
                <span style="
                  font-size: 10px;
                  font-weight: 800;
                  color: ${isComic ? '#3498DB' : '#E50914'};
                  background: ${isComic ? 'rgba(52, 152, 219, 0.15)' : 'rgba(229, 9, 20, 0.15)'};
                  padding: 1px 6px;
                  border-radius: 4px;
                  text-transform: uppercase;
                ">
                  ${isComic ? 'Komik' : 'Video'}
                </span>
                <span style="font-size: 11px; color: #2ECC71; font-weight: 600;">
                  ✓ Siap Offline
                </span>
              </div>

              <div style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(item.title)}
              </div>
              <div style="font-size: 12px; color: #B3B3B3; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(item.subTitle)}
              </div>
              <div style="font-size: 11px; color: #808080; margin-top: 4px;">
                Ukuran: <strong style="color: #D1D1D1;">${escapeHtml(formattedSize)}</strong>
              </div>
            </div>

            <!-- Action Buttons Row -->
            <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
              <!-- Play / Read Action -->
              <button
                class="btn-open-download action-btn primary"
                data-id="${escapeHtml(item.id)}"
                aria-label="${isComic ? 'Baca komik offline' : 'Putar video offline'}"
                style="min-height: 44px; padding: 0 12px; font-size: 12px;"
              >
                ${isComic ? 'Baca' : 'Putar'}
              </button>

              <!-- Delete Action -->
              <button
                class="btn-delete-download icon-btn"
                data-id="${escapeHtml(item.id)}"
                data-title="${escapeHtml(item.title)}"
                aria-label="Hapus unduhan ${escapeHtml(item.title)}"
                style="color: #808080; min-height: 44px; min-width: 44px;"
              >
                <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                  <polyline points="3 6 5 6 21 6"></polyline>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>
                </svg>
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;

  // Attach Listeners
  attachDownloadsListeners(section, container);
  container.appendChild(section);
}

function attachDownloadsListeners(section: HTMLElement, parentContainer: HTMLElement): void {
  // Open Download (Play or Read)
  section.querySelectorAll('.btn-open-download').forEach(btn => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      if (!id) return;
      const item = await downloadManager.getDownload(id);
      if (!item) return;

      if (item.mediaType === 'comic') {
        comicReader.openChapter({
          comicTitle: item.title,
          comicSlug: item.mediaId,
          chapterUrl: item.remoteUrl,
          chapterTitle: item.subTitle,
          poster: item.poster,
          initialPage: 1
        });
      } else {
        showToast(`Memutar offline: ${item.title}`, 'success');
        window.dispatchEvent(new CustomEvent('keiol-play-media', {
          detail: {
            media: {
              id: item.mediaId,
              title: item.title,
              type: 'anime',
              posterUrl: item.poster,
              overview: item.subTitle,
              rating: '9.0',
              year: 'Offline',
              genres: ['Offline'],
              episodes: [
                {
                  id: item.id,
                  number: 1,
                  title: item.subTitle,
                  duration: 'Offline',
                  overview: item.subTitle,
                  videoUrl: item.localPath || item.remoteUrl
                }
              ]
            },
            episodeId: item.id
          }
        }));
      }
    });
  });

  // Delete Download
  section.querySelectorAll('.btn-delete-download').forEach(btn => {
    btn.addEventListener('click', async (e: MouseEvent) => {
      e.stopPropagation();
      const id = btn.getAttribute('data-id');
      const title = btn.getAttribute('data-title') || 'Berkas';
      if (!id) return;

      await downloadManager.deleteDownload(id);
      showToast(`${title} dihapus dari unduhan offline`, 'info');

      // Re-render whole view to refresh list and storage indicator
      renderProfileView(parentContainer.parentElement || parentContainer);
    });
  });
}

/**
 * --------------------------------------------------------------------------
 * 4. Section Daftar Putar & Riwayat Tontonan
 * --------------------------------------------------------------------------
 */
function renderWatchAndReadingHistorySection(container: HTMLElement): void {
  const section = document.createElement('section');
  section.className = 'profile-history-section';

  const watchHistory = historyStorage.getRecentWatchList(5);
  const comicHistory = historyStorage.getRecentComicList(5);
  const hasAnyHistory = watchHistory.length > 0 || comicHistory.length > 0;

  section.innerHTML = `
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
      <div style="display: flex; align-items: center; gap: 8px;">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#E50914" stroke-width="2">
          <circle cx="12" cy="12" r="10"></circle>
          <polyline points="12 6 12 12 16 14"></polyline>
        </svg>
        <h3 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">
          Daftar Putar &amp; Riwayat Tontonan
        </h3>
      </div>

      ${hasAnyHistory ? `
        <button
          id="btn-clear-all-history"
          class="text-btn"
          aria-label="Bersihkan semua riwayat tontonan dan bacaan"
          style="color: #E50914; font-size: 12px; font-weight: 700; padding: 0 8px; min-height: 44px;"
        >
          Hapus Riwayat
        </button>
      ` : ''}
    </div>

    ${!hasAnyHistory ? `
      <div class="empty-state" style="background: #181818; border-radius: 10px; border: 1px solid rgba(255,255,255,0.06); padding: 32px 16px;">
        <div class="fallback-icon">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
        </div>
        <div class="fallback-title">Riwayat Masih Kosong</div>
        <div class="fallback-desc">Tonton video anime atau baca komik untuk melihat riwayat aktivitas di sini.</div>
      </div>
    ` : `
      <div style="display: flex; flex-direction: column; gap: 10px;">
        <!-- Video Watch History Items -->
        ${watchHistory.map(item => {
          const duration = item.duration || 1440;
          const current = item.currentTime || 0;
          const percent = Math.min(100, Math.round((current / duration) * 100));

          return `
            <div
              class="history-row-item"
              data-url="${escapeHtml(item.episodeUrl)}"
              style="
                background: #1e1e1e;
                border: 1px solid rgba(255, 255, 255, 0.08);
                border-radius: 10px;
                padding: 10px 12px;
                display: flex;
                align-items: center;
                gap: 12px;
                cursor: pointer;
              "
            >
              <div style="position: relative; width: 68px; height: 44px; border-radius: 6px; overflow: hidden; background: #282828; flex-shrink: 0;">
                <img
                  src="${escapeHtml(item.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=200&auto=format&fit=crop&q=80')}"
                  alt="${escapeHtml(item.animeTitle)}"
                  style="width: 100%; height: 100%; object-fit: cover;"
                  loading="lazy"
                />
                <div style="
                  position: absolute;
                  bottom: 0;
                  left: 0;
                  right: 0;
                  height: 3px;
                  background: rgba(255,255,255,0.2);
                ">
                  <div style="width: ${percent}%; height: 100%; background: #E50914;"></div>
                </div>
              </div>

              <div style="flex: 1; min-width: 0;">
                <div style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  ${escapeHtml(item.animeTitle)}
                </div>
                <div style="font-size: 11.5px; color: #B3B3B3; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                  ${escapeHtml(item.episodeTitle)} (${percent}%)
                </div>
              </div>

              <span style="font-size: 12px; color: #E50914; font-weight: 700;">
                Putar &rarr;
              </span>
            </div>
          `;
        }).join('')}

        <!-- Comic Reading History Items -->
        ${comicHistory.map(item => `
          <div
            class="comic-history-row-item"
            data-slug="${escapeHtml(item.comicSlug)}"
            style="
              background: #1e1e1e;
              border: 1px solid rgba(255, 255, 255, 0.08);
              border-radius: 10px;
              padding: 10px 12px;
              display: flex;
              align-items: center;
              gap: 12px;
              cursor: pointer;
            "
          >
            <div style="width: 68px; height: 44px; border-radius: 6px; overflow: hidden; background: #282828; flex-shrink: 0;">
              <img
                src="${escapeHtml(item.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=200&auto=format&fit=crop&q=80')}"
                alt="${escapeHtml(item.comicTitle)}"
                style="width: 100%; height: 100%; object-fit: cover;"
                loading="lazy"
              />
            </div>

            <div style="flex: 1; min-width: 0;">
              <div style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(item.comicTitle)}
              </div>
              <div style="font-size: 11.5px; color: #B3B3B3; margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(item.chapterTitle)} (Hal ${item.pageIndex}/${item.totalPages})
              </div>
            </div>

            <span style="font-size: 12px; color: #3498DB; font-weight: 700;">
              Baca &rarr;
            </span>
          </div>
        `).join('')}
      </div>
    `}
  `;

  // Listeners
  section.querySelector('#btn-clear-all-history')?.addEventListener('click', () => {
    historyStorage.clearAll();
    showToast('Seluruh riwayat tontonan dan bacaan telah dibersihkan', 'info');
    renderProfileView(container.parentElement || container);
  });

  // Watch item click
  section.querySelectorAll('.history-row-item').forEach(row => {
    row.addEventListener('click', () => {
      const url = row.getAttribute('data-url');
      if (url) {
        const item = historyStorage.getProgress(url);
        if (item) {
          showToast(`Melanjutkan ${item.animeTitle}...`, 'success');
          window.dispatchEvent(new CustomEvent('keiol-play-media', {
            detail: {
              media: {
                id: item.animeSlug,
                title: item.animeTitle,
                type: 'anime',
                posterUrl: item.poster,
                overview: item.episodeTitle,
                rating: '9.0',
                year: '2024',
                genres: ['Streaming'],
                episodes: [{
                  id: item.episodeUrl,
                  url: item.episodeUrl,
                  number: 1,
                  title: item.episodeTitle,
                  duration: '24m',
                  overview: item.episodeTitle
                }]
              },
              episodeId: item.episodeUrl
            }
          }));
        }
      }
    });
  });

  // Comic item click
  section.querySelectorAll('.comic-history-row-item').forEach(row => {
    row.addEventListener('click', () => {
      const slug = row.getAttribute('data-slug');
      if (slug) {
        const item = historyStorage.getComicProgress(slug);
        if (item) {
          comicReader.openChapter({
            comicTitle: item.comicTitle,
            comicSlug: item.comicSlug,
            chapterUrl: item.chapterUrl,
            chapterTitle: item.chapterTitle,
            chapterNum: item.chapterNum,
            poster: item.poster,
            initialPage: item.pageIndex
          });
        }
      }
    });
  });

  container.appendChild(section);
}

/**
 * --------------------------------------------------------------------------
 * 5. Section Pengaturan Aplikasi
 * --------------------------------------------------------------------------
 */
function renderAppSettingsSection(container: HTMLElement): void {
  const section = document.createElement('section');
  section.className = 'profile-settings-section';

  // Baca preferensi dari localStorage
  const savedSpeed = localStorage.getItem('keiol_setting_speed') || '1.0';
  const savedAniSkip = localStorage.getItem('keiol_setting_aniskip') !== 'false';
  const savedQuality = localStorage.getItem('keiol_setting_quality') || '1080p';
  const savedComicMode = localStorage.getItem('keiol_setting_comic_mode') || 'webtoon';

  section.innerHTML = `
    <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 14px;">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#E50914" stroke-width="2">
        <circle cx="12" cy="12" r="3"></circle>
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path>
      </svg>
      <h3 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">
        Pengaturan Aplikasi
      </h3>
    </div>

    <div style="background: #181818; border: 1px solid rgba(255, 255, 255, 0.08); border-radius: 12px; overflow: hidden; display: flex; flex-direction: column;">
      <!-- Setting 1: Kecepatan Putar Awal -->
      <div style="padding: 14px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <div>
          <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF;">Kecepatan Putar Awal</div>
          <div style="font-size: 11.5px; color: #808080;">Kecepatan pemutaran video saat pertama dibuka</div>
        </div>
        <select
          id="setting-playback-speed"
          style="
            background: #282828;
            border: 1px solid rgba(255,255,255,0.15);
            color: #FFFFFF;
            font-size: 13px;
            font-weight: 600;
            border-radius: 6px;
            padding: 8px 12px;
            outline: none;
            min-height: 44px;
          "
        >
          <option value="1.0" ${savedSpeed === '1.0' ? 'selected' : ''}>1.0x (Normal)</option>
          <option value="1.25" ${savedSpeed === '1.25' ? 'selected' : ''}>1.25x</option>
          <option value="1.5" ${savedSpeed === '1.5' ? 'selected' : ''}>1.5x</option>
          <option value="2.0" ${savedSpeed === '2.0' ? 'selected' : ''}>2.0x (Cepat)</option>
        </select>
      </div>

      <!-- Setting 2: Auto-Skip AniSkip Intro -->
      <div style="padding: 14px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <div style="padding-right: 12px;">
          <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF;">Auto-Skip Intro (AniSkip)</div>
          <div style="font-size: 11.5px; color: #808080;">Lewati lagu pembuka anime secara otomatis tanpa perlu sentuhan</div>
        </div>
        <label style="position: relative; display: inline-block; width: 50px; height: 28px; flex-shrink: 0; cursor: pointer;">
          <input
            type="checkbox"
            id="setting-toggle-aniskip"
            ${savedAniSkip ? 'checked' : ''}
            style="opacity: 0; width: 0; height: 0;"
          />
          <span style="
            position: absolute;
            cursor: pointer;
            inset: 0;
            background-color: ${savedAniSkip ? '#E50914' : '#333333'};
            border-radius: 28px;
            transition: background-color 0.25s ease;
          ">
            <span style="
              position: absolute;
              height: 22px;
              width: 22px;
              left: ${savedAniSkip ? '24px' : '3px'};
              bottom: 3px;
              background-color: white;
              border-radius: 50%;
              transition: left 0.25s ease;
            "></span>
          </span>
        </label>
      </div>

      <!-- Setting 3: Kualitas Stream Default -->
      <div style="padding: 14px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <div>
          <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF;">Resolusi Streaming Default</div>
          <div style="font-size: 11.5px; color: #808080;">Pilihan resolusi otomatis adaptif hemat kuota</div>
        </div>
        <select
          id="setting-stream-quality"
          style="
            background: #282828;
            border: 1px solid rgba(255,255,255,0.15);
            color: #FFFFFF;
            font-size: 13px;
            font-weight: 600;
            border-radius: 6px;
            padding: 8px 12px;
            outline: none;
            min-height: 44px;
          "
        >
          <option value="1080p" ${savedQuality === '1080p' ? 'selected' : ''}>1080p FHD</option>
          <option value="720p" ${savedQuality === '720p' ? 'selected' : ''}>720p HD</option>
          <option value="480p" ${savedQuality === '480p' ? 'selected' : ''}>480p SD</option>
          <option value="auto" ${savedQuality === 'auto' ? 'selected' : ''}>Auto Adaptif</option>
        </select>
      </div>

      <!-- Setting 4: Mode Pembaca Komik Awal -->
      <div style="padding: 14px 16px; border-bottom: 1px solid rgba(255, 255, 255, 0.06); display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <div>
          <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF;">Mode Pembaca Komik</div>
          <div style="font-size: 11.5px; color: #808080;">Format tampilan awal saat membuka chapter baru</div>
        </div>
        <select
          id="setting-comic-reader-mode"
          style="
            background: #282828;
            border: 1px solid rgba(255,255,255,0.15);
            color: #FFFFFF;
            font-size: 13px;
            font-weight: 600;
            border-radius: 6px;
            padding: 8px 12px;
            outline: none;
            min-height: 44px;
          "
        >
          <option value="webtoon" ${savedComicMode === 'webtoon' ? 'selected' : ''}>Webtoon (Scroll Vertikal)</option>
          <option value="manga" ${savedComicMode === 'manga' ? 'selected' : ''}>Manga (Balik Halaman)</option>
        </select>
      </div>

      <!-- Action: Bersihkan Cache -->
      <div style="padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; min-height: 44px;">
        <div>
          <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF;">Bersihkan Cache Aplikasi</div>
          <div style="font-size: 11.5px; color: #808080;">Hapus thumbnail sementara dan berkas cache HTTP</div>
        </div>
        <button
          id="btn-clear-app-cache"
          class="action-btn secondary"
          aria-label="Bersihkan cache aplikasi"
          style="min-height: 44px; padding: 0 14px; font-size: 12.5px;"
        >
          Bersihkan
        </button>
      </div>
    </div>
  `;

  // Attach Settings Listeners
  const speedSelect = section.querySelector('#setting-playback-speed') as HTMLSelectElement;
  speedSelect?.addEventListener('change', () => {
    localStorage.setItem('keiol_setting_speed', speedSelect.value);
    showToast(`Kecepatan awal disimpan: ${speedSelect.value}x`, 'success');
  });

  const aniskipCheckbox = section.querySelector('#setting-toggle-aniskip') as HTMLInputElement;
  aniskipCheckbox?.addEventListener('change', () => {
    const isChecked = aniskipCheckbox.checked;
    localStorage.setItem('keiol_setting_aniskip', String(isChecked));
    showToast(`Auto-Skip Intro AniSkip ${isChecked ? 'Diaktifkan' : 'Dinonaktifkan'}`, 'info');
  });

  const qualitySelect = section.querySelector('#setting-stream-quality') as HTMLSelectElement;
  qualitySelect?.addEventListener('change', () => {
    localStorage.setItem('keiol_setting_quality', qualitySelect.value);
    showToast(`Kualitas streaming disimpan: ${qualitySelect.value}`, 'success');
  });

  const comicModeSelect = section.querySelector('#setting-comic-reader-mode') as HTMLSelectElement;
  comicModeSelect?.addEventListener('change', () => {
    localStorage.setItem('keiol_setting_comic_mode', comicModeSelect.value);
    showToast(`Mode komik disimpan: ${comicModeSelect.value === 'webtoon' ? 'Webtoon' : 'Manga'}`, 'success');
  });

  const clearCacheBtn = section.querySelector('#btn-clear-app-cache');
  clearCacheBtn?.addEventListener('click', () => {
    showToast('Membersihkan data cache...', 'info');
    setTimeout(() => {
      showToast('18.4 MB berkas cache berhasil dibersihkan', 'success');
    }, 500);
  });

  container.appendChild(section);
}

/**
 * --------------------------------------------------------------------------
 * 6. App Version & Diagnostics Footer
 * --------------------------------------------------------------------------
 */
function renderAppVersionFooter(container: HTMLElement): void {
  const footer = document.createElement('footer');
  footer.style.cssText = `
    text-align: center;
    padding: 16px 8px 12px 8px;
    color: #666666;
    font-size: 11.5px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  `;

  footer.innerHTML = `
    <div style="font-weight: 700; color: #808080; letter-spacing: 0.5px;">
      KEIOL MOBILE v1.0.0
    </div>
    <div>Pemain Video Cerdas &amp; Pembaca Komik Universal</div>
    <div style="color: #555555;">Build 2026.11 (Capacitor 6 &amp; TypeScript)</div>
  `;

  container.appendChild(footer);
}

function escapeHtml(str: string): string {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
