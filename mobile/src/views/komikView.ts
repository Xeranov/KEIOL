/**
 * KEIOL Mobile - View 3: Perpustakaan Komik & Manga Reader Tab
 * Supports 5 PC v2.3.0 sources:
 * - Standard: BacaKomik (ID) + Comix (English)
 * - Adult 18+ (unlocked via 10x tap Easter Egg + 18+ verification, ephemeral isolation):
 *   Komiktap, Doujindesu, NHentai
 */

import { komikService, type ComicSourceId } from '../services/komikService';
import comixService from '../services/comixService';
import doujindesuService from '../services/doujindesuService';
import nhentaiService from '../services/nhentaiService';
import httpClient from '../services/httpClient';
import { comicReader } from '../reader/comicReader';
import { historyStorage } from '../storage/historyStorage';
import { bookmarksStorage } from '../storage/bookmarksStorage';
import { downloadManager } from '../services/downloadManager';
import { showToast } from '../components/toast';
import { updateTopBarTitle } from '../components/topBar';
import { ComicItem } from '../types';

export type ComicFilterType = 'all' | 'popular' | 'latest' | 'manga' | 'manhwa' | 'manhua';

let activeFilter: ComicFilterType = 'all';
let searchQuery = '';
let searchDebounceTimer: any = null;

let currentComicSource: ComicSourceId = 'bacakomik';
let isMatureUnlocked = false;
let isMatureAgeConfirmed = false;
let easterEggListenerAttached = false;

function isAdultSource(src: ComicSourceId): boolean {
  return src === 'mature' || src === 'komiktap' || src === 'doujindesu' || src === 'nhentai';
}

let activeComicModalRequestId = 0;
let closeComicModalTimer: ReturnType<typeof setTimeout> | null = null;

if (typeof window !== 'undefined') {
  window.addEventListener('keiol-detail-closed', () => {
    activeComicModalRequestId++;
  });
}

function resolvePosterForDisplay(poster: string, source: string): string {
  if (!poster) return '';
  const noReferer = source === 'comix' || source === 'nhentai';
  const referer =
    source === 'doujindesu'
      ? 'https://doujin.desu.xxx/'
      : source === 'komiktap' || source === 'mature'
        ? 'https://komiktap.info/'
        : source === 'bacakomik' || source === 'standard'
          ? 'https://bacakomik.my/'
          : '';
  return httpClient.resolveImageProxyUrl(poster, referer, noReferer);
}

export function resetKomikEasterEgg(): void {
  const hadAdultState = isMatureUnlocked || isMatureAgeConfirmed || isAdultSource(currentComicSource);
  isMatureUnlocked = false;
  isMatureAgeConfirmed = false;
  if (isAdultSource(currentComicSource)) {
    currentComicSource = 'bacakomik';
  }
  const komikContainer = document.getElementById('view-komik');
  if (komikContainer && !komikContainer.classList.contains('hidden')) {
    updateTopBarTitle('Perpustakaan Komik');
    renderKomikView(komikContainer);
  } else if (komikContainer && hadAdultState) {
    komikContainer.innerHTML = '';
  }
}

export function renderKomikView(container: HTMLElement): void {
  container.innerHTML = '';

  if (!easterEggListenerAttached) {
    easterEggListenerAttached = true;

    window.addEventListener('keiol-comic-easter-egg', () => {
      isMatureUnlocked = true;
      showToast('Mode Sumber Komik Tambahan (18+) Terbuka!', 'success');
      try {
        if ('vibrate' in navigator) navigator.vibrate([60, 40, 60]);
      } catch (_) {}
      const komikContainer = document.getElementById('view-komik');
      if (komikContainer) renderKomikView(komikContainer);
    });

    window.addEventListener('keiol-tab-change', ((e: CustomEvent) => {
      if (e.detail?.tab !== 'komik') {
        const hadAdultState = isMatureUnlocked || isMatureAgeConfirmed || isAdultSource(currentComicSource);
        isMatureUnlocked = false;
        isMatureAgeConfirmed = false;
        if (isAdultSource(currentComicSource)) {
          currentComicSource = 'bacakomik';
        }
        const komikContainer = document.getElementById('view-komik');
        if (komikContainer && hadAdultState) {
          komikContainer.innerHTML = '';
        }
      }
    }) as EventListener);

    window.addEventListener('keiol-comic-history-updated', () => {
      const komikContainer = document.getElementById('view-komik');
      if (komikContainer && !komikContainer.classList.contains('hidden')) {
        const contentArea = komikContainer.querySelector('#comic-view-content') as HTMLElement;
        if (contentArea) {
          loadAndRenderComics(contentArea, activeFilter, searchQuery);
        }
      }
    });

    window.addEventListener('keiol-open-comic-detail', ((e: CustomEvent) => {
      const payload = (e.detail?.comic || e.detail) as ComicItem | undefined;
      if (payload && (payload.url || payload.slug || payload.id)) {
        openComicDetailModal(payload);
      }
    }) as EventListener);
  }

  // 0. Source Switcher Bar (Always shows BacaKomik + Comix; 18+ sources shown when unlocked)
  renderSourceSelector(container);

  // 1. Search Bar
  renderSearchBar(container);

  // 2. Filter Pills Bar
  renderFilterPillsBar(container);

  // 3. Content Area
  const contentArea = document.createElement('div');
  contentArea.className = 'comic-view-content';
  contentArea.id = 'comic-view-content';
  container.appendChild(contentArea);

  renderLoadingSkeleton(contentArea);
  loadAndRenderComics(contentArea, activeFilter, searchQuery);
}

function renderSourceSelector(container: HTMLElement): void {
  const selectorBar = document.createElement('div');
  selectorBar.className = 'comic-source-switcher';
  selectorBar.style.cssText = `
    padding: calc(var(--top-bar-height) + var(--safe-top) + 10px) max(20px, calc(var(--safe-left) + 20px)) 0 max(20px, calc(var(--safe-right) + 20px));
    display: flex;
    gap: 8px;
    align-items: center;
    overflow-x: auto;
    scrollbar-width: none;
  `;

  const sources: Array<{ id: ComicSourceId; label: string; tag?: string; adult?: boolean }> = [
    { id: 'bacakomik', label: 'BacaKomik' },
    { id: 'comix', label: 'Comix', tag: 'EN' },
    ...(isMatureUnlocked
      ? [
          { id: 'komiktap' as ComicSourceId, label: 'Komiktap', tag: '18+', adult: true },
          { id: 'doujindesu' as ComicSourceId, label: 'Doujindesu', tag: '18+', adult: true },
          { id: 'nhentai' as ComicSourceId, label: 'NHentai', tag: '18+', adult: true },
        ]
      : []),
  ];

  selectorBar.innerHTML = sources
    .map((src) => {
      const isActive =
        currentComicSource === src.id ||
        (src.id === 'bacakomik' && currentComicSource === 'standard') ||
        (src.id === 'komiktap' && currentComicSource === 'mature');
      return `
      <button
        class="comic-source-pill ${isActive ? 'active' : ''}"
        data-source="${src.id}"
        style="
          min-height: 44px;
          padding: 0 14px;
          font-size: 12.5px;
          font-weight: 700;
          border-radius: 10px;
          border: 1px solid ${isActive ? 'var(--accent-red, #E50914)' : src.adult ? 'rgba(229,9,20,0.45)' : 'rgba(255,255,255,0.14)'};
          background: ${isActive ? 'var(--accent-red, #E50914)' : src.adult ? 'rgba(40,15,15,0.85)' : '#1e1e1e'};
          color: #FFFFFF;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
        "
      >
        <span>${src.label}</span>
        ${src.tag ? `<span style="font-size: 10px; padding: 1px 5px; border-radius: 4px; background: rgba(0,0,0,0.35);">${src.tag}</span>` : ''}
      </button>
    `;
    })
    .join('');

  selectorBar.querySelectorAll('.comic-source-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetSource = btn.getAttribute('data-source') as ComicSourceId;
      if (!targetSource) return;
      if (isAdultSource(targetSource)) {
        if (!isMatureAgeConfirmed) {
          showAgeVerificationModal(container, targetSource);
          return;
        }
        currentComicSource = targetSource;
        updateTopBarTitle(`Perpustakaan Komik (${targetSource.toUpperCase()} 18+)`);
        renderKomikView(container);
      } else {
        currentComicSource = targetSource;
        updateTopBarTitle(
          targetSource === 'comix' ? 'Perpustakaan Komik (EN)' : 'Perpustakaan Komik',
        );
        renderKomikView(container);
      }
    });
  });

  container.appendChild(selectorBar);
}

function showAgeVerificationModal(viewContainer: HTMLElement, targetSource: ComicSourceId): void {
  const existingModal = document.getElementById('comic-age-modal-overlay');
  if (existingModal) existingModal.remove();

  const overlay = document.createElement('div');
  overlay.id = 'comic-age-modal-overlay';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.85);
    z-index: 999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  `;

  overlay.innerHTML = `
    <div style="
      width: 100%;
      max-width: 360px;
      background: #1c1c1c;
      border: 1px solid rgba(229, 9, 20, 0.4);
      border-radius: 16px;
      padding: 24px 20px;
      text-align: center;
    ">
      <div style="font-size: 16px; font-weight: 800; color: #FFFFFF; margin-bottom: 8px;">
        Verifikasi Usia 18+
      </div>
      <p style="font-size: 13px; color: #B3B3B3; line-height: 1.5; margin-bottom: 18px;">
        Sumber ini memuat konten dewasa (18+). Riwayat baca pada mode ini tersimpan terpisah dan hanya tampil di dalam tab 18+.
      </p>
      <label style="display: flex; align-items: center; gap: 10px; background: #262626; padding: 12px; border-radius: 10px; margin-bottom: 18px; cursor: pointer; text-align: left; font-size: 12.5px; color: #E0E0E0; min-height: 44px;">
        <input type="checkbox" id="chk-age-18-confirm" style="width: 18px; height: 18px; accent-color: #E50914; flex-shrink: 0;" />
        <span>Saya berusia minimal 18 tahun dan setuju untuk melanjutkan.</span>
      </label>
      <div style="display: flex; gap: 10px;">
        <button id="btn-age-cancel" class="action-btn secondary" style="flex: 1; min-height: 44px;">Batal</button>
        <button id="btn-age-proceed" class="action-btn primary" style="flex: 1; min-height: 44px; opacity: 0.45;" disabled>Lanjutkan</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const chk = overlay.querySelector('#chk-age-18-confirm') as HTMLInputElement;
  const proceedBtn = overlay.querySelector('#btn-age-proceed') as HTMLButtonElement;

  chk?.addEventListener('change', () => {
    proceedBtn.disabled = !chk.checked;
    proceedBtn.style.opacity = chk.checked ? '1' : '0.45';
  });

  overlay.querySelector('#btn-age-cancel')?.addEventListener('click', () => overlay.remove());
  proceedBtn?.addEventListener('click', () => {
    if (!chk.checked) return;
    isMatureAgeConfirmed = true;
    currentComicSource = targetSource;
    overlay.remove();
    updateTopBarTitle(`Perpustakaan Komik (${targetSource.toUpperCase()} 18+)`);
    renderKomikView(viewContainer);
  });
}

function renderSearchBar(container: HTMLElement): void {
  const searchWrap = document.createElement('div');
  searchWrap.className = 'comic-search-bar-wrap';
  searchWrap.style.cssText = `
    padding: 10px max(20px, calc(var(--safe-left) + 20px)) 4px max(20px, calc(var(--safe-right) + 20px));
    display: flex;
    align-items: center;
    gap: 8px;
  `;

  const placeholderText =
    currentComicSource === 'nhentai'
      ? 'Cari judul atau kode galeri (contoh: 177013)...'
      : currentComicSource === 'comix'
        ? 'Search English manga, manhwa, manhua...'
        : 'Cari manga, manhwa, judul komik...';

  searchWrap.innerHTML = `
    <div style="flex: 1; position: relative; display: flex; align-items: center;">
      <svg style="position: absolute; left: 12px; color: #808080; pointer-events: none;" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      <input
        type="text"
        id="comic-input-search"
        placeholder="${placeholderText}"
        value="${escapeHtml(searchQuery)}"
        style="
          width: 100%;
          min-height: 44px;
          background: #202020;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          padding: 0 42px 0 38px;
          color: #FFFFFF;
          font-size: 13.5px;
          outline: none;
        "
      />
      <button
        id="btn-clear-comic-search"
        class="icon-btn"
        aria-label="Hapus kata kunci pencarian"
        style="position: absolute; right: 2px; min-width: 44px; min-height: 44px; ${searchQuery ? '' : 'display: none;'}"
      >
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>
  `;

  const input = searchWrap.querySelector('#comic-input-search') as HTMLInputElement;
  const clearBtn = searchWrap.querySelector('#btn-clear-comic-search') as HTMLElement;

  input?.addEventListener('input', () => {
    searchQuery = input.value;
    if (clearBtn) clearBtn.style.display = searchQuery ? 'inline-flex' : 'none';
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      const contentArea = container.querySelector('#comic-view-content') as HTMLElement;
      if (contentArea) {
        renderLoadingSkeleton(contentArea);
        loadAndRenderComics(contentArea, activeFilter, searchQuery);
      }
    }, 450);
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    searchQuery = '';
    clearBtn.style.display = 'none';
    const contentArea = container.querySelector('#comic-view-content') as HTMLElement;
    if (contentArea) {
      renderLoadingSkeleton(contentArea);
      loadAndRenderComics(contentArea, activeFilter, searchQuery);
    }
  });

  container.appendChild(searchWrap);
}

function renderFilterPillsBar(container: HTMLElement): void {
  const pillsBar = document.createElement('div');
  pillsBar.className = 'filter-pills-bar komik-filter-bar';
  pillsBar.style.marginTop = '8px';
  pillsBar.style.marginBottom = '10px';
  pillsBar.style.padding =
    '4px max(20px, calc(var(--safe-left) + 20px)) 10px max(20px, calc(var(--safe-right) + 20px))';

  const filterOptions: { id: ComicFilterType; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'popular', label: 'Populer' },
    { id: 'latest', label: 'Terbaru' },
    { id: 'manga', label: 'Manga' },
    { id: 'manhwa', label: 'Manhwa' },
    { id: 'manhua', label: 'Manhua' },
  ];

  pillsBar.innerHTML = filterOptions
    .map(
      (opt) => `
    <button class="filter-pill ${opt.id === activeFilter ? 'active' : ''}" data-filter="${opt.id}">
      ${opt.label}
    </button>
  `,
    )
    .join('');

  pillsBar.querySelectorAll('.filter-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const selected = btn.getAttribute('data-filter') as ComicFilterType;
      if (selected && selected !== activeFilter) {
        activeFilter = selected;
        pillsBar.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const contentArea = container.querySelector('#comic-view-content') as HTMLElement;
        if (contentArea) {
          renderLoadingSkeleton(contentArea);
          loadAndRenderComics(contentArea, activeFilter, searchQuery);
        }
      }
    });
  });

  container.appendChild(pillsBar);
}

function renderLoadingSkeleton(container: HTMLElement): void {
  container.innerHTML = `
    <div style="padding: 12px max(20px, calc(var(--safe-left) + 20px));">
      <div style="height: 18px; width: 160px; margin-bottom: 14px;" class="skeleton"></div>
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px;">
        ${Array.from({ length: 6 })
          .map(
            () => `
          <div>
            <div style="aspect-ratio: 2 / 3; width: 100%; border-radius: 8px; margin-bottom: 8px;" class="skeleton"></div>
            <div style="height: 14px; width: 85%; margin-bottom: 6px;" class="skeleton"></div>
            <div style="height: 11px; width: 50%;" class="skeleton"></div>
          </div>
        `,
          )
          .join('')}
      </div>
    </div>
  `;
}

function renderCaptchaPrompt(container: HTMLElement, challengeUrl: string, onRetry: () => void): void {
  container.innerHTML = `
    <div style="padding: 36px 20px; text-align: center; color: #CCCCCC;">
      <div style="font-size: 16px; font-weight: 800; color: #FFFFFF; margin-bottom: 8px;">Verifikasi Keamanan Diperlukan</div>
      <p style="font-size: 13px; color: #B3B3B3; line-height: 1.5; margin-bottom: 18px;">
        Sumber komik ini meminta verifikasi browser (Cloudflare Turnstile) sebelum menampilkan katalog atau daftar chapter.
      </p>
      <div style="display: flex; flex-direction: column; gap: 10px; align-items: center;">
        <button id="btn-verify-comic-cf" class="action-btn primary" style="min-height: 44px; padding: 0 22px; width: 100%; max-width: 280px;">
          Selesaikan Verifikasi Sekarang
        </button>
        <button id="btn-retry-comic-cf" class="action-btn secondary" style="min-height: 44px; padding: 0 22px; width: 100%; max-width: 280px;">
          Coba Muat Ulang Chapter
        </button>
      </div>
    </div>
  `;
  container.querySelector('#btn-verify-comic-cf')?.addEventListener('click', async () => {
    try {
      if (currentComicSource === 'comix') {
        await comixService.openVerificationWindow(challengeUrl);
      } else if (currentComicSource === 'doujindesu') {
        await doujindesuService.openVerificationWindow(challengeUrl);
      } else {
        await nhentaiService.openVerificationWindow(challengeUrl);
      }
    } catch (_) {}
    onRetry();
  });
  container.querySelector('#btn-retry-comic-cf')?.addEventListener('click', () => {
    onRetry();
  });
}

async function loadAndRenderComics(
  container: HTMLElement,
  filter: ComicFilterType,
  query: string,
): Promise<void> {
  try {
    let comics: ComicItem[] = [];
    let captchaRequired = false;
    let challengeUrl = '';

    if (query && query.trim()) {
      const searchRes = await komikService.search(query, 1, currentComicSource);
      comics = searchRes.items;
      captchaRequired = Boolean(searchRes.captchaRequired);
      challengeUrl = searchRes.challengeUrl || '';
    } else if (filter === 'popular') {
      const home = await komikService.getHome(currentComicSource);
      comics = home.popular;
      captchaRequired = Boolean(home.captchaRequired);
      challengeUrl = home.challengeUrl || '';
    } else if (filter === 'latest') {
      const home = await komikService.getHome(currentComicSource);
      comics = home.latest;
      captchaRequired = Boolean(home.captchaRequired);
      challengeUrl = home.challengeUrl || '';
    } else if (filter === 'manga' || filter === 'manhwa' || filter === 'manhua') {
      if (currentComicSource === 'doujindesu' || currentComicSource === 'nhentai') {
        const home = await komikService.getHome(currentComicSource);
        const merged = [...home.popular, ...home.latest];
        comics = merged.filter((c) => (c.type || '').toLowerCase().includes(filter));
        if (comics.length === 0) comics = merged;
        captchaRequired = Boolean(home.captchaRequired);
        challengeUrl = home.challengeUrl || '';
      } else {
        const res = await komikService.getList({ type: filter, source: currentComicSource });
        comics = res.items;
        captchaRequired = Boolean(res.captchaRequired);
        challengeUrl = res.challengeUrl || '';
      }
    } else {
      const home = await komikService.getHome(currentComicSource);
      captchaRequired = Boolean(home.captchaRequired);
      challengeUrl = home.challengeUrl || '';
      const map = new Map<string, ComicItem>();
      home.popular.forEach((c) => map.set(c.url || c.slug, c));
      home.latest.forEach((c) => map.set(c.url || c.slug, c));
      comics = Array.from(map.values());
    }

    if (captchaRequired && comics.length === 0) {
      renderCaptchaPrompt(container, challengeUrl, () => {
        renderLoadingSkeleton(container);
        loadAndRenderComics(container, filter, query);
      });
      return;
    }

    if (comics.length === 0) {
      renderEmptyState(container, query);
      return;
    }

    renderComicGrid(container, comics);
  } catch (err: any) {
    const msg = String(err?.message || '');
    if (/CAPTCHA_REQUIRED/i.test(msg)) {
      renderCaptchaPrompt(container, err?.challengeUrl || '', () => {
        renderLoadingSkeleton(container);
        loadAndRenderComics(container, filter, query);
      });
      return;
    }
    console.warn('Gagal memuat katalog komik resmi:', err);
    renderErrorState(container);
  }
}

function renderComicGrid(container: HTMLElement, comics: ComicItem[]): void {
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.padding =
    '8px max(20px, calc(var(--safe-left) + 20px)) 24px max(20px, calc(var(--safe-right) + 20px))';

  // Continue Reading Shelf (strictly isolated: only shown for non-adult standard comics)
  if (!isAdultSource(currentComicSource) && !searchQuery) {
    const recentComics = historyStorage.getRecentComicList(5, 'standard');
    if (recentComics.length > 0) {
      const continueSection = document.createElement('section');
      continueSection.style.marginBottom = '22px';
      continueSection.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
          <h3 style="font-size: 16px; font-weight: 700; color: #FFFFFF;">Lanjutkan Membaca</h3>
          <span style="font-size: 12px; color: var(--accent-red, #E50914); font-weight: 600;">${recentComics.length} Komik</span>
        </div>
        <div class="comic-continue-scroll" style="display: flex; gap: 12px; overflow-x: auto; padding-bottom: 4px; scroll-snap-type: x mandatory;">
          ${recentComics
            .map(
              (item) => `
            <div
              class="comic-continue-card"
              data-slug="${escapeHtml(item.comicSlug)}"
              data-chapter-url="${escapeHtml(item.chapterUrl)}"
              style="
                flex-shrink: 0;
                width: 220px;
                background: #1e1e1e;
                border-radius: 10px;
                border: 1px solid rgba(255,255,255,0.08);
                padding: 10px;
                display: flex;
                gap: 10px;
                cursor: pointer;
                scroll-snap-align: start;
              "
            >
              <img
                src="${escapeHtml(resolvePosterForDisplay(item.poster || '', item.source || 'standard'))}"
                alt="${escapeHtml(item.comicTitle)}"
                style="width: 52px; height: 72px; object-fit: cover; border-radius: 6px; flex-shrink: 0; background: #282828;"
                loading="lazy"
              />
              <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between;">
                <div>
                  <div style="font-size: 13px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(item.comicTitle)}
                  </div>
                  <div style="font-size: 11.5px; color: #B3B3B3; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(item.chapterTitle)}
                  </div>
                </div>
                <div style="font-size: 11px; color: #2ECC71; font-weight: 600;">
                  Hal ${item.pageIndex} / ${item.totalPages}
                </div>
              </div>
            </div>
          `,
            )
            .join('')}
        </div>
      `;

      continueSection.querySelectorAll('.comic-continue-card').forEach((card) => {
        card.addEventListener('click', () => {
          const slug = card.getAttribute('data-slug') || '';
          const chapterUrl = card.getAttribute('data-chapter-url') || '';
          const historyItem = recentComics.find(
            (r) => (chapterUrl && r.chapterUrl === chapterUrl) || (slug && r.comicSlug === slug),
          );
          if (historyItem || chapterUrl) {
            comicReader.openChapter({
              comicTitle: historyItem?.comicTitle || 'Komik',
              comicSlug: historyItem?.comicSlug || slug,
              chapterUrl: historyItem?.chapterUrl || chapterUrl,
              chapterTitle: historyItem?.chapterTitle,
              chapterNum: historyItem?.chapterNum,
              poster: historyItem?.poster,
              source: (historyItem?.source as any) || currentComicSource,
              initialPage: historyItem?.pageIndex || 1,
            });
          }
        });
      });

      wrap.appendChild(continueSection);
    }
  } else if (isAdultSource(currentComicSource) && isMatureUnlocked && isMatureAgeConfirmed && !searchQuery) {
    // 18+ Isolated History Shelf: strictly displayed ONLY inside unlocked 18+ comic tabs
    const recentAdultComics = historyStorage.getRecentAdultComicList(12);
    if (recentAdultComics.length > 0) {
      const adultSection = document.createElement('section');
      adultSection.id = 'adult-comic-history-shelf';
      adultSection.style.marginBottom = '22px';
      adultSection.innerHTML = `
        <div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 12px;">
          <div style="display: flex; align-items: center; gap: 8px;">
            <h3 style="font-size: 16px; font-weight: 700; color: #FFFFFF;">Histori Baca 18+</h3>
            <span style="font-size: 11px; color: #FCA5A5; background: rgba(229, 9, 20, 0.22); border: 1px solid rgba(229, 9, 20, 0.45); padding: 2px 8px; border-radius: 10px; font-weight: 700;">${recentAdultComics.length}</span>
          </div>
          <button
            id="btn-clear-adult-comic-history"
            type="button"
            style="
              min-height: 44px;
              padding: 0 12px;
              border-radius: 8px;
              background: rgba(255,255,255,0.06);
              border: 1px solid rgba(255,255,255,0.14);
              color: #FCA5A5;
              font-size: 12px;
              font-weight: 700;
              cursor: pointer;
            "
          >Hapus Histori</button>
        </div>
        <div class="comic-continue-scroll" style="display: flex; gap: 12px; overflow-x: auto; padding-bottom: 4px; scroll-snap-type: x mandatory;">
          ${recentAdultComics
            .map((item) => {
              const srcTag = (item.source === 'mature' ? 'komiktap' : item.source || '18+').toUpperCase();
              return `
                <div
                  class="comic-adult-continue-card"
                  data-slug="${escapeHtml(item.comicSlug)}"
                  data-chapter-url="${escapeHtml(item.chapterUrl)}"
                  style="
                    flex-shrink: 0;
                    width: 230px;
                    background: #1e1517;
                    border-radius: 10px;
                    border: 1px solid rgba(229, 9, 20, 0.28);
                    padding: 10px;
                    display: flex;
                    gap: 10px;
                    cursor: pointer;
                    scroll-snap-align: start;
                  "
                >
                  <img
                    src="${escapeHtml(resolvePosterForDisplay(item.poster || '', item.source || 'mature'))}"
                    alt="${escapeHtml(item.comicTitle)}"
                    style="width: 52px; height: 72px; object-fit: cover; border-radius: 6px; flex-shrink: 0; background: #282828;"
                    loading="lazy"
                  />
                  <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between;">
                    <div>
                      <div style="font-size: 10px; font-weight: 800; color: #F87171; letter-spacing: 0.4px; margin-bottom: 2px;">${escapeHtml(srcTag)}</div>
                      <div style="font-size: 13px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        ${escapeHtml(item.comicTitle)}
                      </div>
                      <div style="font-size: 11.5px; color: #B3B3B3; margin-top: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                        ${escapeHtml(item.chapterTitle)}
                      </div>
                    </div>
                    <div style="font-size: 11px; color: #FCA5A5; font-weight: 600;">
                      Hal ${item.pageIndex || 1} / ${item.totalPages || 1}
                    </div>
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      `;

      adultSection.querySelector('#btn-clear-adult-comic-history')?.addEventListener('click', () => {
        historyStorage.clearAdultComicHistory();
        showToast('Histori baca 18+ berhasil dihapus', 'info');
        renderComicGrid(container, comics);
      });

      adultSection.querySelectorAll('.comic-adult-continue-card').forEach((card) => {
        card.addEventListener('click', () => {
          const slug = card.getAttribute('data-slug') || '';
          const chapterUrl = card.getAttribute('data-chapter-url') || '';
          const historyItem = recentAdultComics.find(
            (r) => (chapterUrl && r.chapterUrl === chapterUrl) || (slug && r.comicSlug === slug),
          );
          if (historyItem || chapterUrl) {
            comicReader.openChapter({
              comicTitle: historyItem?.comicTitle || 'Komik 18+',
              comicSlug: historyItem?.comicSlug || slug,
              chapterUrl: historyItem?.chapterUrl || chapterUrl,
              chapterTitle: historyItem?.chapterTitle,
              chapterNum: historyItem?.chapterNum,
              poster: historyItem?.poster,
              source: (historyItem?.source as any) || currentComicSource,
              initialPage: historyItem?.pageIndex || 1,
            });
          }
        });
      });

      wrap.appendChild(adultSection);
    }
  }

  const gridHeader = document.createElement('div');
  gridHeader.style.cssText =
    'display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;';
  gridHeader.innerHTML = `
    <h3 style="font-size: 16px; font-weight: 700; color: #FFFFFF;">
      ${searchQuery ? `Hasil Pencarian: "${escapeHtml(searchQuery)}"` : 'Daftar Komik'}
    </h3>
    <span style="font-size: 12px; color: #808080;">${comics.length} Judul</span>
  `;
  wrap.appendChild(gridHeader);

  const grid = document.createElement('div');
  grid.style.cssText = `
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 16px 12px;
  `;

  comics.forEach((item) => {
    const card = document.createElement('div');
    card.className = 'comic-poster-card';
    card.style.cssText = 'display: flex; flex-direction: column; cursor: pointer; position: relative;';

    const posterUrl = resolvePosterForDisplay(item.poster, item.source || currentComicSource);
    const typeLabel = item.type || 'Manga';

    card.innerHTML = `
      <div style="position: relative; aspect-ratio: 2 / 3; width: 100%; border-radius: 8px; overflow: hidden; background: #202020; box-shadow: 0 4px 12px rgba(0,0,0,0.4);">
        ${posterUrl
          ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(item.title)}" style="width: 100%; height: 100%; object-fit: cover; display: block;" loading="lazy" />`
          : `<div style="width: 100%; height: 100%; display: flex; align-items: center; justify-content: center; color: #666; font-size: 12px;">Tanpa Sampul</div>`}
        ${
          item.latestChapter
            ? `<div style="position: absolute; bottom: 6px; left: 6px; right: 6px; background: rgba(14,14,14,0.88); border: 1px solid rgba(255,255,255,0.15); border-radius: 4px; padding: 3px 6px; font-size: 11px; font-weight: 700; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; text-align: center;">${escapeHtml(item.latestChapter)}</div>`
            : ''
        }
        <div style="position: absolute; top: 6px; left: 6px; background: var(--accent-red, #E50914); color: #FFFFFF; font-size: 10.5px; font-weight: 800; padding: 2px 7px; border-radius: 4px; text-transform: uppercase;">
          ${escapeHtml(typeLabel)}
        </div>
        ${
          item.rating
            ? `<div style="position: absolute; top: 6px; right: 6px; background: rgba(0,0,0,0.75); border: 1px solid rgba(255,255,255,0.2); color: #2ECC71; font-size: 10.5px; font-weight: 700; padding: 2px 6px; border-radius: 4px;">${escapeHtml(item.rating)}</div>`
            : ''
        }
      </div>

      <div style="margin-top: 8px;">
        <h4 style="font-size: 13.5px; font-weight: 700; color: #FFFFFF; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-bottom: 2px;">
          ${escapeHtml(item.title)}
        </h4>
        <div style="font-size: 11.5px; color: #808080;">
          ${escapeHtml(item.status || 'Ongoing')}
        </div>
      </div>
    `;

    card.addEventListener('click', () => {
      openComicDetailModal(item);
    });

    grid.appendChild(card);
  });

  wrap.appendChild(grid);
  container.appendChild(wrap);
}

export async function openComicDetailModal(comic: ComicItem): Promise<void> {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet || !content) return;

  if (closeComicModalTimer !== null) {
    clearTimeout(closeComicModalTimer);
    closeComicModalTimer = null;
  }

  const reqId = ++activeComicModalRequestId;
  sheet.dataset.owner = 'comic';
  sheet.dataset.openToken = `comic-${reqId}`;
  content.innerHTML = '';
  sheet.scrollTop = 0;
  content.scrollTop = 0;

  renderModalLoading(content);

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => {
    if (reqId !== activeComicModalRequestId) return;
    backdrop.style.opacity = '1';
    sheet.style.transform = 'translateY(0)';
  });

  const targetSource = (comic.source as ComicSourceId) || currentComicSource || 'bacakomik';

  try {
    const fullDetail = await komikService.getDetail(comic.url || comic.slug, targetSource);
    if (reqId !== activeComicModalRequestId) return;
    if (fullDetail.captchaRequired && (!fullDetail.chapters || fullDetail.chapters.length === 0)) {
      renderCaptchaPrompt(content, fullDetail.challengeUrl || comic.url, () => {
        openComicDetailModal(comic);
      });
      return;
    }
    const mergedComic: ComicItem = {
      ...comic,
      ...fullDetail,
      poster: fullDetail.poster || comic.poster,
      source: fullDetail.source || targetSource,
    };
    renderModalFullContent(content, mergedComic);
  } catch (err: any) {
    if (reqId !== activeComicModalRequestId) return;
    if (/CAPTCHA_REQUIRED/i.test(String(err?.message || ''))) {
      renderCaptchaPrompt(content, err?.challengeUrl || comic.url, () => {
        openComicDetailModal(comic);
      });
      return;
    }
    renderModalFullContent(content, comic);
  }
}

function renderModalLoading(container: HTMLElement): void {
  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-comic-modal-close" class="btn-sheet-close" aria-label="Tutup detail komik">✕</button>
    </div>
    <div style="display: flex; gap: 14px; margin-bottom: 20px;">
      <div style="width: 100px; height: 140px; border-radius: 8px;" class="skeleton"></div>
      <div style="flex: 1;">
        <div style="height: 20px; width: 80%; margin-bottom: 10px;" class="skeleton"></div>
        <div style="height: 14px; width: 50%; margin-bottom: 8px;" class="skeleton"></div>
        <div style="height: 44px; width: 100%; border-radius: 8px;" class="skeleton"></div>
      </div>
    </div>
    <div style="height: 80px; width: 100%; border-radius: 6px;" class="skeleton"></div>
  `;
  container.querySelector('#btn-comic-modal-close')?.addEventListener('click', closeComicModal);
}

function renderModalFullContent(container: HTMLElement, comic: ComicItem): void {
  const chapters = comic.chapters || [];
  const comicSrc = (comic.source as ComicSourceId) || currentComicSource;
  const is18 = isAdultSource(comicSrc) || Boolean(comic.is18Plus);
  const progress = is18
    ? (isMatureUnlocked && isMatureAgeConfirmed ? historyStorage.getAdultComicProgress(comic.slug) : null)
    : historyStorage.getComicProgress(comic.slug, 'standard');
  const posterUrl = resolvePosterForDisplay(comic.poster, comicSrc);
  const genresStr = comic.genres
    ? comic.genres.map((g: any) => (typeof g === 'string' ? g : g.name)).join(', ')
    : 'Aksi, Fantasi';

  const resumeChapter = progress
    ? chapters.find((c) => c.url === progress.chapterUrl) || chapters[chapters.length - 1] || chapters[0]
    : chapters[chapters.length - 1] || chapters[0];

  const isSavedBookmark = !is18 && bookmarksStorage.isBookmarked(comic.slug || comic.url);

  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-comic-modal-close" class="btn-sheet-close" aria-label="Tutup detail komik">✕</button>
    </div>

    <div style="display: flex; gap: 14px; margin-bottom: 16px;">
      ${posterUrl
        ? `<img src="${escapeHtml(posterUrl)}" alt="${escapeHtml(comic.title)}" style="width: 100px; height: 140px; object-fit: cover; border-radius: 8px; flex-shrink: 0; background: #222;" />`
        : `<div style="width: 100px; height: 140px; border-radius: 8px; background: #222; flex-shrink: 0;"></div>`}
      <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          <h2 style="font-size: 17px; font-weight: 800; color: #FFFFFF; line-height: 1.25; margin-bottom: 6px;">
            ${escapeHtml(comic.title)}
          </h2>
          <div style="display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 6px; flex-wrap: wrap;">
            <span style="color: #2ECC71; font-weight: 700;">${escapeHtml(comic.rating || '8.5')}</span>
            <span style="color: #B3B3B3;">${escapeHtml(comic.type || 'Manga')}</span>
            <span style="background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; color: #D1D1D1;">
              ${escapeHtml(comic.status || 'Ongoing')}
            </span>
          </div>
          <div style="font-size: 11.5px; color: #999; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            Genre: ${escapeHtml(genresStr)}
          </div>
        </div>

        <div style="display: flex; gap: 8px; margin-top: 10px;">
          <button id="btn-comic-primary-read" class="sheet-primary-play-btn" style="min-height: 44px; flex: 1;">
            <span>${progress ? `Lanjut Ch ${progress.chapterNum}` : 'Mulai Baca'}</span>
          </button>
          ${!is18 ? `
            <button id="btn-comic-bookmark" class="action-btn secondary" style="min-height: 44px; min-width: 44px; padding: 0 12px; color: ${isSavedBookmark ? '#2ECC71' : '#FFFFFF'};" aria-label="Simpan ke Daftar Putar">
              ${isSavedBookmark ? '✓' : '+'}
            </button>
          ` : ''}
        </div>
      </div>
    </div>

    <div style="margin-bottom: 18px;">
      <h4 style="font-size: 14px; font-weight: 700; color: #FFFFFF; margin-bottom: 6px;">Sinopsis</h4>
      <p style="font-size: 13px; color: #B3B3B3; line-height: 1.55;">
        ${escapeHtml(comic.synopsis || 'Sinopsis komik belum tersedia.')}
      </p>
    </div>

    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 8px;">
      <h4 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">Daftar Chapter (${chapters.length})</h4>
      <span style="font-size: 12px; color: #808080;">Ketuk untuk membaca</span>
    </div>

    <div class="comic-chapters-scroll" style="display: flex; flex-direction: column; gap: 8px; max-height: 340px; overflow-y: auto; padding-right: 4px;">
      ${chapters.length === 0
        ? `<div style="padding: 24px; text-align: center; color: #808080; font-size: 13px;">Belum ada chapter tersedia.</div>`
        : chapters
            .map((chap) => {
              const isRead = progress && progress.chapterUrl === chap.url;
              const isOffline = downloadManager.isDownloaded(comic.slug, chap.title);
              return `
              <div
                class="comic-chapter-item-row"
                data-chapter-url="${escapeHtml(chap.url)}"
                data-chapter-title="${escapeHtml(chap.title)}"
                data-chapter-num="${escapeHtml(chap.number)}"
                style="
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  padding: 10px 12px;
                  background: ${isRead ? 'rgba(229, 9, 20, 0.12)' : '#202020'};
                  border: 1px solid ${isRead ? 'rgba(229, 9, 20, 0.4)' : 'rgba(255,255,255,0.06)'};
                  border-radius: 8px;
                  cursor: pointer;
                  min-height: 44px;
                "
              >
                <div style="flex: 1; min-width: 0; padding-right: 10px;">
                  <div style="font-size: 13.5px; font-weight: 600; color: #FFFFFF; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    ${escapeHtml(chap.title)}
                  </div>
                  ${chap.releaseDate ? `<div style="font-size: 11px; color: #808080; margin-top: 2px;">${escapeHtml(chap.releaseDate)}</div>` : ''}
                </div>
                <div style="display: flex; align-items: center; gap: 6px;">
                  ${isOffline ? `<span style="font-size: 11px; color: #2ECC71; font-weight: 700;">Offline</span>` : ''}
                  <button
                    class="btn-download-chapter icon-btn"
                    data-chapter-url="${escapeHtml(chap.url)}"
                    data-chapter-title="${escapeHtml(chap.title)}"
                    data-chapter-num="${escapeHtml(chap.number)}"
                    aria-label="Unduh ${escapeHtml(chap.title)}"
                    style="color: ${isOffline ? '#2ECC71' : '#B3B3B3'}; min-height: 44px; min-width: 44px;"
                  >
                    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
                      <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path>
                      <polyline points="7 10 12 15 17 10"></polyline>
                      <line x1="12" y1="15" x2="12" y2="3"></line>
                    </svg>
                  </button>
                </div>
              </div>
            `;
            })
            .join('')}
    </div>
  `;

  container.querySelector('#btn-comic-modal-close')?.addEventListener('click', closeComicModal);

  container.querySelector('#btn-comic-bookmark')?.addEventListener('click', (e) => {
    const btn = e.currentTarget as HTMLButtonElement;
    const saved = bookmarksStorage.toggle({
      id: comic.slug || comic.url,
      slug: comic.slug,
      title: comic.title,
      poster: comic.poster,
      type: 'comic',
      url: comic.url,
      source: comicSrc,
      rating: comic.rating,
    });
    btn.textContent = saved ? '✓' : '+';
    btn.style.color = saved ? '#2ECC71' : '#FFFFFF';
    showToast(saved ? 'Komik disimpan ke Daftar Putar' : 'Dihapus dari Daftar Putar', saved ? 'success' : 'info');
  });

  container.querySelector('#btn-comic-primary-read')?.addEventListener('click', () => {
    if (!resumeChapter) {
      showToast('Belum ada chapter untuk dibaca', 'info');
      return;
    }
    closeComicModal();
    comicReader.openChapter({
      comicTitle: comic.title,
      comicSlug: comic.slug,
      chapterUrl: resumeChapter.url,
      chapterTitle: resumeChapter.title,
      chapterNum: resumeChapter.number,
      chapters: comic.chapters,
      poster: comic.poster,
      source: comicSrc,
      initialPage: progress ? progress.pageIndex : 1,
    });
  });

  container.querySelectorAll('.comic-chapter-item-row').forEach((row) => {
    row.addEventListener('click', (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('.btn-download-chapter')) return;
      const chapUrl = row.getAttribute('data-chapter-url');
      const chapTitle = row.getAttribute('data-chapter-title');
      const chapNum = row.getAttribute('data-chapter-num');
      if (chapUrl) {
        closeComicModal();
        comicReader.openChapter({
          comicTitle: comic.title,
          comicSlug: comic.slug,
          chapterUrl: chapUrl,
          chapterTitle: chapTitle || `Chapter ${chapNum}`,
          chapterNum: chapNum || '1',
          chapters: comic.chapters,
          poster: comic.poster,
          source: comicSrc,
          initialPage: 1,
        });
      }
    });
  });

  container.querySelectorAll('.btn-download-chapter').forEach((btn) => {
    btn.addEventListener('click', async (e: MouseEvent) => {
      e.stopPropagation();
      const chapUrl = btn.getAttribute('data-chapter-url');
      const chapTitle = btn.getAttribute('data-chapter-title');
      const chapNum = btn.getAttribute('data-chapter-num');
      if (!chapUrl) return;

      showToast(`Menyiapkan unduhan ${chapTitle}...`, 'info');
      try {
        const chapterData = await komikService.getChapter(chapUrl, comicSrc);
        if (!chapterData.images || chapterData.images.length === 0) {
          throw new Error('Gambar chapter tidak ditemukan');
        }
        await downloadManager.downloadComic(
          {
            id: comic.id,
            slug: comic.slug,
            title: comic.title,
            poster: comic.poster,
            source: comicSrc,
          },
          {
            number: chapNum || '1',
            title: chapTitle || `Chapter ${chapNum}`,
            url: chapUrl,
            slug: chapNum || chapUrl,
          },
          chapterData.images,
        );
        showToast(`${chapTitle} sedang diunduh ke penyimpanan offline`, 'success');
      } catch (err: any) {
        showToast(err?.message || `Gagal mengunduh ${chapTitle}`, 'error');
      }
    });
  });
}

export function closeComicModal(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');
  if (!backdrop || !sheet) return;
  activeComicModalRequestId++;
  if (closeComicModalTimer !== null) {
    clearTimeout(closeComicModalTimer);
    closeComicModalTimer = null;
  }
  const closingToken = sheet.dataset.openToken || '';
  backdrop.style.opacity = '0';
  sheet.style.transform = 'translateY(100%)';
  closeComicModalTimer = setTimeout(() => {
    closeComicModalTimer = null;
    if ((sheet.dataset.openToken || '') !== closingToken) return;
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
    if (content) content.innerHTML = '';
  }, 260);
}

function renderEmptyState(container: HTMLElement, query: string): void {
  container.innerHTML = `
    <div class="empty-state" style="padding: 40px 20px; text-align: center;">
      <div class="fallback-title">${query ? 'Komik Tidak Ditemukan' : 'Katalog Kosong'}</div>
      <div class="fallback-desc">${query ? `Tidak ditemukan komik dengan kata kunci "${escapeHtml(query)}".` : 'Belum ada data komik tersedia untuk kategori ini.'}</div>
      <button class="action-btn primary" id="btn-refresh-comic" style="min-height: 44px; padding: 0 20px;">Muat Ulang</button>
    </div>
  `;
  container.querySelector('#btn-refresh-comic')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    loadAndRenderComics(container, activeFilter, searchQuery);
  });
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="error-state" style="padding: 40px 20px; text-align: center;">
      <div class="fallback-title">Gagal Memuat Komik</div>
      <div class="fallback-desc">Terjadi kendala saat menghubungi sumber komik. Periksa koneksi internet Anda.</div>
      <button class="action-btn primary" id="btn-retry-comic" style="min-height: 44px; padding: 0 20px;">Coba Lagi</button>
    </div>
  `;
  container.querySelector('#btn-retry-comic')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    loadAndRenderComics(container, activeFilter, searchQuery);
  });
}

function escapeHtml(str: any): string {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = String(str);
  return div.innerHTML;
}
