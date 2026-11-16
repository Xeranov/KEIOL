/**
 * KEIOL Mobile - View 3: Perpustakaan Komik & Manga Reader Tab
 * Menyajikan katalog Manga, Manhwa, dan Manhua dengan filter kategori,
 * pencarian interaktif, grid poster komik responsif (rasio 2:3),
 * serta detail bottom sheet dengan daftar seluruh chapter untuk dibaca atau diunduh.
 */

import { komikService } from '../services/komikService';
import { comicReader } from '../reader/comicReader';
import { historyStorage } from '../storage/historyStorage';
import { downloadManager } from '../services/downloadManager';
import { showToast } from '../components/toast';
import { updateTopBarTitle } from '../components/topBar';
import { ComicItem, ComicChapter } from '../types';

export type ComicFilterType = 'all' | 'popular' | 'latest' | 'manga' | 'manhwa' | 'manhua';

// Fallback data komik populer berkualitas tinggi untuk offline / mode demo
export const mockComicFallbackList: ComicItem[] = [
  {
    id: 'comic-solo-leveling',
    title: 'Solo Leveling',
    url: 'https://bacakomik.my/komik/solo-leveling/',
    slug: 'solo-leveling',
    poster: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=80',
    type: 'Manhwa',
    rating: '9.8',
    status: 'Tamat',
    author: 'Chugong',
    latestChapter: 'Chapter 200',
    genres: ['Aksi', 'Fantasi', 'Supernatural'],
    synopsis: 'Sung Jinwoo yang dijuluki Hunter terlemah di dunia, terbangun dengan antarmuka video game magis misterius yang memungkinkannya menaikkan level tanpa batas.',
    chaptersCount: 200,
    source: 'standard',
    chapters: [
      { number: '200', title: 'Chapter 200 (Epilog Akhir)', url: 'https://bacakomik.my/solo-leveling-chapter-200/', slug: 'solo-leveling-chapter-200', releaseDate: 'Tamat' },
      { number: '199', title: 'Chapter 199 (Epilog Bagian 2)', url: 'https://bacakomik.my/solo-leveling-chapter-199/', slug: 'solo-leveling-chapter-199', releaseDate: '1 bulan lalu' },
      { number: '198', title: 'Chapter 198 (Epilog Bagian 1)', url: 'https://bacakomik.my/solo-leveling-chapter-198/', slug: 'solo-leveling-chapter-198', releaseDate: '1 bulan lalu' },
      { number: '3', title: 'Chapter 3: Aturan Tiga Perintah', url: 'https://bacakomik.my/solo-leveling-chapter-3/', slug: 'solo-leveling-chapter-3', releaseDate: '2023' },
      { number: '2', title: 'Chapter 2: Dungeon Ganda Mencekam', url: 'https://bacakomik.my/solo-leveling-chapter-2/', slug: 'solo-leveling-chapter-2', releaseDate: '2023' },
      { number: '1', title: 'Chapter 1: Kebangkitan Hunter Terlemah', url: 'https://bacakomik.my/solo-leveling-chapter-1/', slug: 'solo-leveling-chapter-1', releaseDate: '2023' }
    ]
  },
  {
    id: 'comic-one-piece',
    title: 'One Piece',
    url: 'https://bacakomik.my/komik/one-piece/',
    slug: 'one-piece',
    poster: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500&auto=format&fit=crop&q=80',
    type: 'Manga',
    rating: '9.9',
    status: 'Ongoing',
    author: 'Eiichiro Oda',
    latestChapter: 'Chapter 1114',
    genres: ['Petualangan', 'Aksi', 'Komedi', 'Shounen'],
    synopsis: 'Monkey D. Luffy bersama kru Bajak Laut Topi Jerami mengarungi Grand Line untuk menemukan harta karun terbesar legendaris One Piece dan menjadi Raja Bajak Laut.',
    chaptersCount: 1114,
    source: 'standard',
    chapters: [
      { number: '1114', title: 'Chapter 1114: Siaran Pesan Vegapunk', url: 'https://bacakomik.my/one-piece-chapter-1114/', slug: 'one-piece-chapter-1114', releaseDate: '3 hari lalu' },
      { number: '1113', title: 'Chapter 1113: Rahasia Lautan yang Tenggelam', url: 'https://bacakomik.my/one-piece-chapter-1113/', slug: 'one-piece-chapter-1113', releaseDate: '1 minggu lalu' },
      { number: '1112', title: 'Chapter 1112: Pelarian Pulau Masa Depan', url: 'https://bacakomik.my/one-piece-chapter-1112/', slug: 'one-piece-chapter-1112', releaseDate: '2 minggu lalu' },
      { number: '2', title: 'Chapter 2: Mereka Menyebutnya Pemburu Bajak Laut', url: 'https://bacakomik.my/one-piece-chapter-2/', slug: 'one-piece-chapter-2', releaseDate: '1997' },
      { number: '1', title: 'Chapter 1: Romance Dawn', url: 'https://bacakomik.my/one-piece-chapter-1/', slug: 'one-piece-chapter-1', releaseDate: '1997' }
    ]
  },
  {
    id: 'comic-jujutsu-kaisen',
    title: 'Jujutsu Kaisen',
    url: 'https://bacakomik.my/komik/jujutsu-kaisen/',
    slug: 'jujutsu-kaisen',
    poster: 'https://images.unsplash.com/photo-1563089145-599997674d42?w=500&auto=format&fit=crop&q=80',
    type: 'Manga',
    rating: '9.2',
    status: 'Ongoing',
    author: 'Gege Akutami',
    latestChapter: 'Chapter 260',
    genres: ['Supranatural', 'Aksi', 'Shounen'],
    synopsis: 'Yuji Itadori menelan jari terkutuk Raja Kutukan Ryomen Sukuna untuk menyelamatkan temannya, dan memasuki Sekolah Sihir Jujutsu Tokyo demi melindungi umat manusia.',
    chaptersCount: 260,
    source: 'standard',
    chapters: [
      { number: '260', title: 'Chapter 260: Kembalinya Bayangan Terkuat', url: 'https://bacakomik.my/jujutsu-kaisen-chapter-260/', slug: 'jujutsu-kaisen-chapter-260', releaseDate: '4 hari lalu' },
      { number: '259', title: 'Chapter 259: Domain Expansion Terakhir', url: 'https://bacakomik.my/jujutsu-kaisen-chapter-259/', slug: 'jujutsu-kaisen-chapter-259', releaseDate: '11 hari lalu' },
      { number: '1', title: 'Chapter 1: Ryomen Sukuna', url: 'https://bacakomik.my/jujutsu-kaisen-chapter-1/', slug: 'jujutsu-kaisen-chapter-1', releaseDate: '2018' }
    ]
  },
  {
    id: 'comic-magic-emperor',
    title: 'Magic Emperor',
    url: 'https://bacakomik.my/komik/magic-emperor/',
    slug: 'magic-emperor',
    poster: 'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=500&auto=format&fit=crop&q=80',
    type: 'Manhua',
    rating: '9.4',
    status: 'Ongoing',
    author: 'Wuer Manhua',
    latestChapter: 'Chapter 545',
    genres: ['Kultivasi', 'Reinkarnasi', 'Aksi', 'Fantasi'],
    synopsis: 'Kaisar Iblis Zhuo Yifan dikhianati oleh murid kepercayaannya dan bereinkarnasi sebagai pelayan setia keluarga Luo yang terancam hancur.',
    chaptersCount: 545,
    source: 'standard',
    chapters: [
      { number: '545', title: 'Chapter 545: Strategi Pertahanan Lembah Luo', url: 'https://bacakomik.my/magic-emperor-chapter-545/', slug: 'magic-emperor-chapter-545', releaseDate: 'Kemarin' },
      { number: '544', title: 'Chapter 544: Taktik Menjebak Tetua Faksi', url: 'https://bacakomik.my/magic-emperor-chapter-544/', slug: 'magic-emperor-chapter-544', releaseDate: '3 hari lalu' },
      { number: '1', title: 'Chapter 1: Reinkarnasi Kaisar Iblis', url: 'https://bacakomik.my/magic-emperor-chapter-1/', slug: 'magic-emperor-chapter-1', releaseDate: '2019' }
    ]
  },
  {
    id: 'comic-nanomachine',
    title: 'Nano Machine',
    url: 'https://bacakomik.my/komik/nano-machine/',
    slug: 'nano-machine',
    poster: 'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?w=500&auto=format&fit=crop&q=80',
    type: 'Manhwa',
    rating: '9.5',
    status: 'Ongoing',
    author: 'Jeolmu Hyeon',
    latestChapter: 'Chapter 210',
    genres: ['Murim', 'Sci-Fi', 'Aksi', 'Balas Dendam'],
    synopsis: 'Cheon Yeo-woon yang terpinggirkan di Sekte Iblis disuntikkan teknologi nano futuristik oleh keturunannya dari masa depan untuk mengubah nasib hidupnya.',
    chaptersCount: 210,
    source: 'standard',
    chapters: [
      { number: '210', title: 'Chapter 210: Pertarungan Para Master Enam Pedang', url: 'https://bacakomik.my/nano-machine-chapter-210/', slug: 'nano-machine-chapter-210', releaseDate: '5 hari lalu' },
      { number: '209', title: 'Chapter 209: Analisis Jalur Energi Inti', url: 'https://bacakomik.my/nano-machine-chapter-209/', slug: 'nano-machine-chapter-209', releaseDate: '12 hari lalu' },
      { number: '1', title: 'Chapter 1: Hadiah dari Masa Depan', url: 'https://bacakomik.my/nano-machine-chapter-1/', slug: 'nano-machine-chapter-1', releaseDate: '2020' }
    ]
  },
  {
    id: 'comic-martial-peak',
    title: 'Martial Peak',
    url: 'https://bacakomik.my/komik/martial-peak/',
    slug: 'martial-peak',
    poster: 'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=500&auto=format&fit=crop&q=80',
    type: 'Manhua',
    rating: '9.1',
    status: 'Ongoing',
    author: 'Momo',
    latestChapter: 'Chapter 3750',
    genres: ['Kultivasi', 'Seni Bela Diri', 'Petualangan'],
    synopsis: 'Perjalanan menuju puncak bela diri adalah jalan yang sunyi dan berbahaya. Yang Kai, seorang murid pembersih Paviliun Lingxiao, menemukan Kitab Hitam tanpa kata.',
    chaptersCount: 3750,
    source: 'standard',
    chapters: [
      { number: '3750', title: 'Chapter 3750: Wilayah Bintang Kuno', url: 'https://bacakomik.my/martial-peak-chapter-3750/', slug: 'martial-peak-chapter-3750', releaseDate: 'Hari ini' },
      { number: '3749', title: 'Chapter 3749: Terobosan Tingkat Open Heaven', url: 'https://bacakomik.my/martial-peak-chapter-3749/', slug: 'martial-peak-chapter-3749', releaseDate: 'Kemarin' },
      { number: '1', title: 'Chapter 1: Murid Pembersih Paviliun', url: 'https://bacakomik.my/martial-peak-chapter-1/', slug: 'martial-peak-chapter-1', releaseDate: '2018' }
    ]
  }
];

let activeFilter: ComicFilterType = 'all';
let searchQuery: string = '';
let searchDebounceTimer: any = null;

// Easter Egg (10x ketukan) Komik Alternatif Dewasa (18+)
let currentComicSource: 'standard' | 'mature' = 'standard';
let isMatureUnlocked = false;
let isMatureAgeConfirmed = false;
let easterEggListenerAttached = false;

export function renderKomikView(container: HTMLElement): void {
  container.innerHTML = '';

  // Inisialisasi event listener Easter Egg satu kali
  if (!easterEggListenerAttached) {
    easterEggListenerAttached = true;
    window.addEventListener('keiol-comic-easter-egg', () => {
      isMatureUnlocked = true;
      showToast('🔥 Easter Egg Terbuka: Mode Komik Alternatif Diaktifkan!', 'success');
      try {
        if ('vibrate' in navigator) navigator.vibrate([60, 40, 60]);
      } catch (_) {}
      const komikContainer = document.getElementById('view-komik');
      if (komikContainer) renderKomikView(komikContainer);
    });

    window.addEventListener('keiol-tab-change', ((e: CustomEvent) => {
      if (e.detail?.tab !== 'komik') {
        // Reset status rahasia saat berpindah ke tab lain (efemeral)
        isMatureUnlocked = false;
        currentComicSource = 'standard';
        isMatureAgeConfirmed = false;
      }
    }) as EventListener);
  }

  // 0. Sub-Source Switcher Bar (Tampil jika Easter Egg Terbuka)
  if (isMatureUnlocked) {
    renderSourceSelector(container);
  }

  // 1. Search Bar Header
  renderSearchBar(container);

  // 2. Filter Pills Bar
  renderFilterPillsBar(container);

  // 3. Main Content Container
  const contentArea = document.createElement('div');
  contentArea.className = 'comic-view-content';
  contentArea.id = 'comic-view-content';
  container.appendChild(contentArea);

  // Render initial loading state
  renderLoadingSkeleton(contentArea);

  // Fetch or render catalog
  loadAndRenderComics(contentArea, activeFilter, searchQuery);
}

function renderSourceSelector(container: HTMLElement): void {
  const selectorBar = document.createElement('div');
  selectorBar.className = 'comic-source-switcher';
  selectorBar.style.cssText = `
    padding: calc(var(--top-bar-height) + var(--safe-top) + 8px) max(24px, calc(var(--safe-left) + 24px)) 0 max(24px, calc(var(--safe-right) + 24px));
    display: flex;
    gap: 8px;
    align-items: center;
  `;

  selectorBar.innerHTML = `
    <button class="comic-source-pill ${currentComicSource === 'standard' ? 'active' : ''}" data-source="standard" style="
      padding: 6px 14px;
      font-size: 12px;
      font-weight: 700;
      border-radius: 20px;
      border: 1px solid rgba(255,255,255,0.15);
      background: ${currentComicSource === 'standard' ? '#E50914' : 'rgba(30,30,30,0.8)'};
      color: #FFFFFF;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    ">
      <span>BacaKomik</span>
    </button>
    <button class="comic-source-pill mature ${currentComicSource === 'mature' ? 'active' : ''}" data-source="mature" style="
      padding: 6px 14px;
      font-size: 12px;
      font-weight: 700;
      border-radius: 20px;
      border: 1px solid ${currentComicSource === 'mature' ? '#E50914' : 'rgba(229,9,20,0.5)'};
      background: ${currentComicSource === 'mature' ? '#E50914' : 'rgba(40,15,15,0.8)'};
      color: #FFFFFF;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    ">
      <span>🔥 Komiktap (18+)</span>
    </button>
  `;

  selectorBar.querySelectorAll('.comic-source-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetSource = btn.getAttribute('data-source') as 'standard' | 'mature';
      if (targetSource === 'mature') {
        if (!isMatureAgeConfirmed) {
          showAgeVerificationModal(container);
          return;
        }
        currentComicSource = 'mature';
        updateTopBarTitle('Perpustakaan Komik (18+)');
        renderKomikView(container);
      } else {
        currentComicSource = 'standard';
        updateTopBarTitle('Perpustakaan Komik');
        renderKomikView(container);
      }
    });
  });

  container.appendChild(selectorBar);
}

function showAgeVerificationModal(viewContainer: HTMLElement): void {
  const existingModal = document.getElementById('comic-age-modal-overlay');
  if (existingModal) existingModal.remove();

  const overlay = document.createElement('div');
  overlay.id = 'comic-age-modal-overlay';
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    background: rgba(0, 0, 0, 0.85);
    backdrop-filter: blur(8px);
    -webkit-backdrop-filter: blur(8px);
    z-index: 999;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  `;

  overlay.innerHTML = `
    <div style="
      background: #1e1e1e;
      border: 1px solid rgba(229, 9, 20, 0.4);
      border-radius: 16px;
      padding: 24px;
      max-width: 360px;
      width: 100%;
      text-align: center;
      box-shadow: 0 10px 30px rgba(0,0,0,0.8);
    ">
      <div style="
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 52px;
        height: 52px;
        border-radius: 50%;
        background: rgba(229, 9, 20, 0.15);
        color: #E50914;
        font-size: 22px;
        font-weight: 900;
        margin-bottom: 14px;
      ">18+</div>
      <h3 style="font-size: 18px; font-weight: 800; color: #FFFFFF; margin-bottom: 8px;">Peringatan Konten Dewasa</h3>
      <p style="font-size: 13px; color: #B3B3B3; line-height: 1.5; margin-bottom: 18px;">
        Koleksi Komiktap berisi konten komik dan manhwa khusus dewasa. Anda harus berusia minimal 18 tahun untuk mengakses koleksi ini.
      </p>
      <label style="display: flex; align-items: center; gap: 10px; font-size: 12.5px; color: #E5E5E5; margin-bottom: 22px; cursor: pointer; text-align: left; user-select: none;">
        <input type="checkbox" id="check-age-confirm" style="width: 18px; height: 18px; accent-color: #E50914;" />
        <span>Saya menyatakan berusia 18 tahun atau lebih</span>
      </label>
      <div style="display: flex; gap: 10px;">
        <button id="btn-age-cancel" style="flex: 1; min-height: 44px; border-radius: 8px; border: 1px solid rgba(255,255,255,0.2); background: transparent; color: #FFFFFF; font-weight: 600; font-size: 14px; cursor: pointer;">Batal</button>
        <button id="btn-age-confirm" style="flex: 1; min-height: 44px; border-radius: 8px; border: none; background: #E50914; color: #FFFFFF; font-weight: 700; font-size: 14px; opacity: 0.4; pointer-events: none; cursor: pointer;">Lanjutkan</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const checkbox = overlay.querySelector('#check-age-confirm') as HTMLInputElement;
  const confirmBtn = overlay.querySelector('#btn-age-confirm') as HTMLElement;
  const cancelBtn = overlay.querySelector('#btn-age-cancel') as HTMLElement;

  checkbox?.addEventListener('change', () => {
    if (confirmBtn) {
      if (checkbox.checked) {
        confirmBtn.style.opacity = '1.0';
        confirmBtn.style.pointerEvents = 'auto';
      } else {
        confirmBtn.style.opacity = '0.4';
        confirmBtn.style.pointerEvents = 'none';
      }
    }
  });

  cancelBtn?.addEventListener('click', () => {
    overlay.remove();
  });

  confirmBtn?.addEventListener('click', () => {
    isMatureAgeConfirmed = true;
    currentComicSource = 'mature';
    overlay.remove();
    updateTopBarTitle('Perpustakaan Komik (18+)');
    renderKomikView(viewContainer);
    showToast('Mode Komiktap (18+) aktif', 'success');
  });
}

function renderSearchBar(container: HTMLElement): void {
  const searchWrap = document.createElement('div');
  searchWrap.className = 'comic-search-bar-wrap';
  const paddingTop = isMatureUnlocked ? '8px' : 'calc(var(--top-bar-height) + var(--safe-top) + 10px)';
  searchWrap.style.cssText = `
    padding: ${paddingTop} max(24px, calc(var(--safe-left) + 24px)) 6px max(24px, calc(var(--safe-right) + 24px));
    display: flex;
    align-items: center;
    gap: 8px;
  `;

  searchWrap.innerHTML = `
    <div style="flex: 1; position: relative; display: flex; align-items: center;">
      <svg style="position: absolute; left: 12px; color: #808080; pointer-events: none;" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2">
        <circle cx="11" cy="11" r="8"></circle>
        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
      </svg>
      <input
        type="text"
        id="comic-input-search"
        placeholder="Cari manga, manhwa, judul komik..."
        value="${escapeHtml(searchQuery)}"
        style="
          width: 100%;
          min-height: 44px;
          background: #202020;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 8px;
          padding: 0 38px 0 38px;
          color: #FFFFFF;
          font-size: 13.5px;
          outline: none;
        "
      />
      <button
        id="btn-clear-comic-search"
        class="icon-btn"
        aria-label="Hapus kata kunci pencarian"
        style="position: absolute; right: 4px; ${searchQuery ? '' : 'display: none;'}"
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
    if (clearBtn) {
      clearBtn.style.display = searchQuery ? 'inline-flex' : 'none';
    }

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
  pillsBar.className = 'filter-pills-bar';
  pillsBar.style.marginTop = '10px';
  pillsBar.style.marginBottom = '14px';
  pillsBar.style.padding = '6px max(24px, calc(var(--safe-left) + 24px)) 12px max(24px, calc(var(--safe-right) + 24px))';

  const filterOptions: { id: ComicFilterType; label: string }[] = [
    { id: 'all', label: 'Semua' },
    { id: 'popular', label: 'Populer' },
    { id: 'latest', label: 'Terbaru' },
    { id: 'manga', label: 'Manga' },
    { id: 'manhwa', label: 'Manhwa' },
    { id: 'manhua', label: 'Manhua' }
  ];

  pillsBar.innerHTML = filterOptions.map(opt => `
    <button class="filter-pill ${opt.id === activeFilter ? 'active' : ''}" data-filter="${opt.id}">
      ${opt.label}
    </button>
  `).join('');

  pillsBar.querySelectorAll('.filter-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      const selected = btn.getAttribute('data-filter') as ComicFilterType;
      if (selected && selected !== activeFilter) {
        activeFilter = selected;
        pillsBar.querySelectorAll('.filter-pill').forEach(b => b.classList.remove('active'));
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
    <div style="padding: 12px max(24px, calc(var(--safe-left) + 24px));">
      <!-- Continue Reading Skeleton -->
      <div style="height: 18px; width: 140px; margin-bottom: 12px;" class="skeleton"></div>
      <div style="display: flex; gap: 12px; overflow-x: hidden; margin-bottom: 24px;">
        <div style="width: 140px; height: 90px; border-radius: 8px; flex-shrink: 0;" class="skeleton"></div>
        <div style="width: 140px; height: 90px; border-radius: 8px; flex-shrink: 0;" class="skeleton"></div>
      </div>

      <!-- Grid Skeleton -->
      <div style="height: 18px; width: 160px; margin-bottom: 14px;" class="skeleton"></div>
      <div style="display: grid; grid-template-columns: repeat(2, 1fr); gap: 14px;">
        ${Array.from({ length: 6 }).map(() => `
          <div>
            <div style="aspect-ratio: 2 / 3; width: 100%; border-radius: 8px; margin-bottom: 8px;" class="skeleton"></div>
            <div style="height: 14px; width: 85%; margin-bottom: 6px;" class="skeleton"></div>
            <div style="height: 11px; width: 50%;" class="skeleton"></div>
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

async function loadAndRenderComics(container: HTMLElement, filter: ComicFilterType, query: string): Promise<void> {
  try {
    let comics: ComicItem[] = [];

    if (query && query.trim()) {
      // Pencarian langsung
      const searchRes = await komikService.search(query, 1, currentComicSource === 'mature' ? 'mature' : 'all');
      comics = searchRes.items;
      if (comics.length === 0 && currentComicSource !== 'mature') {
        // Cek fallback
        comics = mockComicFallbackList.filter(c =>
          c.title.toLowerCase().includes(query.toLowerCase()) ||
          (c.genres && c.genres.some(g => (typeof g === 'string' ? g : g.name).toLowerCase().includes(query.toLowerCase())))
        );
      }
    } else {
      // Ambil katalog berdasarkan filter
      if (filter === 'popular') {
        const home = await komikService.getHome(currentComicSource);
        comics = home.popular;
      } else if (filter === 'latest') {
        const home = await komikService.getHome(currentComicSource);
        comics = home.latest;
      } else if (filter === 'manga' || filter === 'manhwa' || filter === 'manhua') {
        const res = await komikService.getList({ type: filter, source: currentComicSource });
        comics = res.items;
      } else {
        const home = await komikService.getHome(currentComicSource);
        comics = [...home.popular, ...home.latest];
      }

      // Merge dengan mock items jika data dari scraper kosong dan bukan mature
      if (comics.length === 0 && currentComicSource !== 'mature') {
        comics = filterFallbackList(filter);
      }
    }

    if (comics.length === 0) {
      renderEmptyState(container, query);
      return;
    }

    renderComicGrid(container, comics);
  } catch (err) {
    console.warn('Gagal memuat katalog komik dari server, menampilkan koleksi lokal:', err);
    const fallback = query
      ? mockComicFallbackList.filter(c => c.title.toLowerCase().includes(query.toLowerCase()))
      : filterFallbackList(filter);

    if (fallback.length === 0) {
      renderErrorState(container);
    } else {
      renderComicGrid(container, fallback);
    }
  }
}

function filterFallbackList(filter: ComicFilterType): ComicItem[] {
  if (filter === 'manga') return mockComicFallbackList.filter(c => c.type.toLowerCase().includes('manga'));
  if (filter === 'manhwa') return mockComicFallbackList.filter(c => c.type.toLowerCase().includes('manhwa'));
  if (filter === 'manhua') return mockComicFallbackList.filter(c => c.type.toLowerCase().includes('manhua'));
  if (filter === 'popular') return mockComicFallbackList.slice(0, 3);
  if (filter === 'latest') return [...mockComicFallbackList].reverse();
  return mockComicFallbackList;
}

function renderComicGrid(container: HTMLElement, comics: ComicItem[]): void {
  container.innerHTML = '';

  const wrap = document.createElement('div');
  wrap.style.padding = '8px max(24px, calc(var(--safe-left) + 24px)) 24px max(24px, calc(var(--safe-right) + 24px))';

  // 1. Continue Reading Shelf (jika ada riwayat komik)
  const recentComics = historyStorage.getRecentComicList(3);
  if (recentComics.length > 0 && !searchQuery) {
    const continueSection = document.createElement('section');
    continueSection.style.marginBottom = '24px';
    continueSection.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
        <h3 style="font-size: 16px; font-weight: 700; color: #FFFFFF;">Lanjutkan Membaca</h3>
        <span style="font-size: 12px; color: #E50914; font-weight: 600;">${recentComics.length} Komik</span>
      </div>
      <div class="comic-continue-scroll" style="display: flex; gap: 12px; overflow-x: auto; padding-bottom: 4px; scroll-snap-type: x mandatory;">
        ${recentComics.map(item => `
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
              src="${escapeHtml(item.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=200&auto=format&fit=crop&q=80')}"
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
        `).join('')}
      </div>
    `;

    continueSection.querySelectorAll('.comic-continue-card').forEach(card => {
      card.addEventListener('click', () => {
        const slug = card.getAttribute('data-slug');
        const chapterUrl = card.getAttribute('data-chapter-url');
        const historyItem = recentComics.find(r => r.comicSlug === slug);
        if (historyItem && chapterUrl) {
          comicReader.openChapter({
            comicTitle: historyItem.comicTitle,
            comicSlug: historyItem.comicSlug,
            chapterUrl: historyItem.chapterUrl,
            chapterTitle: historyItem.chapterTitle,
            chapterNum: historyItem.chapterNum,
            poster: historyItem.poster,
            source: (historyItem.source as any) || 'standard',
            initialPage: historyItem.pageIndex
          });
        }
      });
    });

    wrap.appendChild(continueSection);
  }

  // 2. Poster Grid Header
  const gridHeader = document.createElement('div');
  gridHeader.style.cssText = 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;';
  gridHeader.innerHTML = `
    <h3 style="font-size: 16px; font-weight: 700; color: #FFFFFF;">
      ${searchQuery ? `Hasil Pencarian: "${escapeHtml(searchQuery)}"` : 'Daftar Komik Populer'}
    </h3>
    <span style="font-size: 12px; color: #808080;">${comics.length} Judul</span>
  `;
  wrap.appendChild(gridHeader);

  // 3. Responsive 2:3 Poster Grid
  const grid = document.createElement('div');
  grid.style.cssText = `
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
    gap: 16px 12px;
  `;

  comics.forEach(item => {
    const card = document.createElement('div');
    card.className = 'comic-poster-card';
    card.style.cssText = `
      display: flex;
      flex-direction: column;
      cursor: pointer;
      position: relative;
    `;

    const posterUrl = item.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400&auto=format&fit=crop&q=80';
    const typeLabel = item.type || 'Manga';

    card.innerHTML = `
      <div style="position: relative; aspect-ratio: 2 / 3; width: 100%; border-radius: 8px; overflow: hidden; background: #202020; box-shadow: 0 4px 12px rgba(0,0,0,0.4);">
        <img
          src="${escapeHtml(posterUrl)}"
          alt="${escapeHtml(item.title)}"
          style="width: 100%; height: 100%; object-fit: cover; display: block;"
          loading="lazy"
          onerror="this.src='https://images.unsplash.com/photo-1578632767115-351597cf2477?w=400&auto=format&fit=crop&q=80';"
        />
        <!-- Latest Chapter Badge -->
        ${item.latestChapter ? `
          <div style="
            position: absolute;
            bottom: 6px;
            left: 6px;
            right: 6px;
            background: rgba(14, 14, 14, 0.88);
            backdrop-filter: blur(4px);
            border: 1px solid rgba(255,255,255,0.15);
            border-radius: 4px;
            padding: 3px 6px;
            font-size: 11px;
            font-weight: 700;
            color: #FFFFFF;
            white-space: nowrap;
            overflow: hidden;
            text-overflow: ellipsis;
            text-align: center;
          ">
            ${escapeHtml(item.latestChapter)}
          </div>
        ` : ''}

        <!-- Type Tag -->
        <div style="
          position: absolute;
          top: 6px;
          left: 6px;
          background: #E50914;
          color: #FFFFFF;
          font-size: 10.5px;
          font-weight: 800;
          padding: 2px 7px;
          border-radius: 4px;
          text-transform: uppercase;
          letter-spacing: 0.5px;
        ">
          ${escapeHtml(typeLabel)}
        </div>

        <!-- Rating Badge -->
        ${item.rating ? `
          <div style="
            position: absolute;
            top: 6px;
            right: 6px;
            background: rgba(0,0,0,0.75);
            backdrop-filter: blur(4px);
            border: 1px solid rgba(255,255,255,0.2);
            color: #2ECC71;
            font-size: 10.5px;
            font-weight: 700;
            padding: 2px 6px;
            border-radius: 4px;
          ">
            ★ ${escapeHtml(item.rating)}
          </div>
        ` : ''}
      </div>

      <div style="margin-top: 8px;">
        <h4 style="
          font-size: 13.5px;
          font-weight: 700;
          color: #FFFFFF;
          line-height: 1.35;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          margin-bottom: 2px;
        ">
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

/**
 * --------------------------------------------------------------------------
 * Comic Detail Bottom Sheet Modal
 * --------------------------------------------------------------------------
 */
export async function openComicDetailModal(comic: ComicItem): Promise<void> {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  const content = document.getElementById('detail-sheet-content');

  if (!backdrop || !sheet || !content) return;

  // Render modal loading state initially
  renderModalLoading(content, comic);

  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');
  requestAnimationFrame(() => {
    backdrop.style.opacity = '1';
    sheet.style.transform = 'translateY(0)';
  });

  try {
    // Ambil metadata detail lengkap & seluruh chapter
    let fullDetail = comic;
    if (!comic.chapters || comic.chapters.length === 0) {
      try {
        fullDetail = await komikService.getDetail(comic.url || comic.slug, (comic.source as any) || currentComicSource || 'standard');
      } catch (_) {
        // Gunakan fallback mock chapters
        const matched = mockComicFallbackList.find(m => m.slug === comic.slug || m.title === comic.title);
        if (matched) {
          fullDetail = { ...comic, ...matched };
        } else {
          fullDetail = {
            ...comic,
            chaptersCount: 15,
            chapters: Array.from({ length: 15 }, (_, i) => ({
              number: String(15 - i),
              title: `Chapter ${15 - i}`,
              url: `${comic.url || 'https://bacakomik.my'}/chapter-${15 - i}/`,
              slug: `chapter-${15 - i}`,
              releaseDate: `${i + 1} hari lalu`
            }))
          };
        }
      }
    }

    renderModalFullContent(content, fullDetail);
  } catch (err: any) {
    showToast('Gagal memuat rincian chapter komik', 'warning');
    renderModalFullContent(content, comic);
  }
}

function renderModalLoading(container: HTMLElement, comic: ComicItem): void {
  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-comic-modal-close" class="btn-sheet-close" aria-label="Tutup detail komik">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>
    <div style="display: flex; gap: 14px; margin-bottom: 20px;">
      <div style="width: 100px; height: 140px; border-radius: 8px;" class="skeleton"></div>
      <div style="flex: 1;">
        <div style="height: 20px; width: 80%; margin-bottom: 10px;" class="skeleton"></div>
        <div style="height: 14px; width: 50%; margin-bottom: 8px;" class="skeleton"></div>
        <div style="height: 14px; width: 65%; margin-bottom: 12px;" class="skeleton"></div>
        <div style="height: 40px; width: 100%; border-radius: 8px;" class="skeleton"></div>
      </div>
    </div>
    <div style="height: 16px; width: 120px; margin-bottom: 12px;" class="skeleton"></div>
    <div style="height: 80px; width: 100%; border-radius: 6px; margin-bottom: 16px;" class="skeleton"></div>
    <div style="height: 44px; width: 100%; border-radius: 8px;" class="skeleton"></div>
  `;

  container.querySelector('#btn-comic-modal-close')?.addEventListener('click', closeComicModal);
}

function renderModalFullContent(container: HTMLElement, comic: ComicItem): void {
  const chapters = comic.chapters || [];
  const progress = historyStorage.getComicProgress(comic.slug);
  const posterUrl = comic.poster || 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=80';
  const genresStr = comic.genres ? comic.genres.map(g => (typeof g === 'string' ? g : g.name)).join(', ') : 'Aksi, Fantasi';

  // Target chapter untuk tombol baca utama
  const resumeChapter = progress
    ? chapters.find(c => c.url === progress.chapterUrl) || chapters[chapters.length - 1] || chapters[0]
    : chapters[chapters.length - 1] || chapters[0];

  container.innerHTML = `
    <div class="sheet-header-close">
      <button id="btn-comic-modal-close" class="btn-sheet-close" aria-label="Tutup detail komik">
        <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.5">
          <line x1="18" y1="6" x2="6" y2="18"></line>
          <line x1="6" y1="6" x2="18" y2="18"></line>
        </svg>
      </button>
    </div>

    <!-- Header Box with Poster and Metadata -->
    <div style="display: flex; gap: 14px; margin-bottom: 16px;">
      <img
        src="${escapeHtml(posterUrl)}"
        alt="${escapeHtml(comic.title)}"
        style="width: 100px; height: 140px; object-fit: cover; border-radius: 8px; flex-shrink: 0; box-shadow: 0 4px 14px rgba(0,0,0,0.6);"
      />
      <div style="flex: 1; min-width: 0; display: flex; flex-direction: column; justify-content: space-between;">
        <div>
          <h2 style="font-size: 18px; font-weight: 800; color: #FFFFFF; line-height: 1.25; margin-bottom: 6px;">
            ${escapeHtml(comic.title)}
          </h2>
          <div style="display: flex; align-items: center; gap: 8px; font-size: 12px; margin-bottom: 6px; flex-wrap: wrap;">
            <span style="color: #2ECC71; font-weight: 700;">★ ${escapeHtml(comic.rating || '8.5')}</span>
            <span style="color: #B3B3B3;">${escapeHtml(comic.type || 'Manga')}</span>
            <span style="background: rgba(255,255,255,0.1); padding: 2px 6px; border-radius: 4px; color: #D1D1D1;">
              ${escapeHtml(comic.status || 'Ongoing')}
            </span>
          </div>
          <div style="font-size: 11.5px; color: #808080; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
            Genre: ${escapeHtml(genresStr)}
          </div>
        </div>

        <!-- Primary Read Button -->
        <button
          id="btn-comic-primary-read"
          class="sheet-primary-play-btn"
          style="min-height: 44px; margin-top: 10px;"
          aria-label="${progress ? 'Lanjutkan membaca' : 'Mulai membaca'}"
        >
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path>
            <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path>
          </svg>
          <span>${progress ? `Lanjut Ch ${progress.chapterNum} (Hal ${progress.pageIndex})` : 'Mulai Membaca Ch 1'}</span>
        </button>
      </div>
    </div>

    <!-- Synopsis -->
    <div style="margin-bottom: 20px;">
      <h4 style="font-size: 14px; font-weight: 700; color: #FFFFFF; margin-bottom: 6px;">Sinopsis</h4>
      <p style="font-size: 13px; color: #B3B3B3; line-height: 1.55;">
        ${escapeHtml(comic.synopsis || 'Sinopsis komik ini sedang diperbarui.')}
      </p>
    </div>

    <!-- Chapter List Header -->
    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 8px;">
      <h4 style="font-size: 15px; font-weight: 700; color: #FFFFFF;">
        Daftar Chapter (${chapters.length})
      </h4>
      <span style="font-size: 12px; color: #808080;">Ketuk untuk membaca</span>
    </div>

    <!-- Chapters List Container -->
    <div class="comic-chapters-scroll" style="display: flex; flex-direction: column; gap: 8px; max-height: 340px; overflow-y: auto; -webkit-overflow-scrolling: touch; padding-right: 4px;">
      ${chapters.length === 0 ? `
        <div style="padding: 24px; text-align: center; color: #808080; font-size: 13px;">
          Belum ada chapter yang tersedia untuk komik ini.
        </div>
      ` : chapters.map(chap => {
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
              <div style="font-size: 13.5px; font-weight: 600; color: ${isRead ? '#FFFFFF' : '#E0E0E0'}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                ${escapeHtml(chap.title)}
              </div>
              ${chap.releaseDate ? `
                <div style="font-size: 11px; color: #808080; margin-top: 2px;">
                  ${escapeHtml(chap.releaseDate)}
                </div>
              ` : ''}
            </div>

            <div style="display: flex; align-items: center; gap: 8px;">
              ${isOffline ? `
                <span style="font-size: 11px; color: #2ECC71; font-weight: 700; background: rgba(46, 204, 113, 0.15); padding: 3px 8px; border-radius: 12px;">
                  Offline
                </span>
              ` : ''}

              <!-- Download Chapter Button -->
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
      }).join('')}
    </div>
  `;

  // Attach Listeners
  container.querySelector('#btn-comic-modal-close')?.addEventListener('click', closeComicModal);

  // Primary Read Button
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
      source: (comic.source as any) || currentComicSource || 'standard',
      initialPage: progress ? progress.pageIndex : 1
    });
  });

  // Chapter Row Click
  container.querySelectorAll('.comic-chapter-item-row').forEach(row => {
    row.addEventListener('click', (e: MouseEvent) => {
      // Jika yang di-klik tombol unduh, jangan buka reader
      const target = e.target as HTMLElement;
      if (target.closest('.btn-download-chapter')) return;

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
          source: (comic.source as any) || currentComicSource || 'standard',
          initialPage: 1
        });
      }
    });
  });

  // Download Chapter Buttons
  container.querySelectorAll('.btn-download-chapter').forEach(btn => {
    btn.addEventListener('click', async (e: MouseEvent) => {
      e.stopPropagation();
      const chapUrl = btn.getAttribute('data-chapter-url');
      const chapTitle = btn.getAttribute('data-chapter-title');
      const chapNum = btn.getAttribute('data-chapter-num');

      if (!chapUrl) return;

      showToast(`Menyiapkan unduhan ${chapTitle}...`, 'info');

      try {
        const chapterData = await komikService.getChapter(chapUrl, (comic.source as any) || currentComicSource || 'standard');
        const images = chapterData.images.length > 0 ? chapterData.images : [posterUrl];

        await downloadManager.downloadComic(
          { id: comic.id, slug: comic.slug, title: comic.title, poster: comic.poster },
          { number: chapNum || '1', title: chapTitle || `Chapter ${chapNum}`, url: chapUrl, slug: chapUrl },
          images
        );

        showToast(`${chapTitle} berhasil ditambahkan ke antrean unduhan offline`, 'success');
      } catch (err) {
        showToast(`Gagal mengunduh ${chapTitle}`, 'warning');
      }
    });
  });
}

export function closeComicModal(): void {
  const backdrop = document.getElementById('detail-sheet-backdrop');
  const sheet = document.getElementById('detail-sheet');
  if (!backdrop || !sheet) return;

  backdrop.style.opacity = '0';
  sheet.style.transform = 'translateY(100%)';
  setTimeout(() => {
    backdrop.classList.add('hidden');
    sheet.classList.add('hidden');
  }, 260);
}

function renderEmptyState(container: HTMLElement, query: string): void {
  container.innerHTML = `
    <div class="empty-state" style="padding: 48px 20px;">
      <div class="fallback-icon">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="11" cy="11" r="8"></circle>
          <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
        </svg>
      </div>
      <div class="fallback-title">Komik Tidak Ditemukan</div>
      <div class="fallback-desc">
        ${query ? `Tidak ada komik yang cocok dengan "${escapeHtml(query)}". Silakan coba kata kunci lain.` : 'Belum ada daftar komik untuk kategori ini.'}
      </div>
    </div>
  `;
}

function renderErrorState(container: HTMLElement): void {
  container.innerHTML = `
    <div class="error-state" style="padding: 48px 20px;">
      <div class="fallback-icon">
        <svg viewBox="0 0 24 24" width="48" height="48" fill="none" stroke="currentColor" stroke-width="1.5">
          <circle cx="12" cy="12" r="10"></circle>
          <line x1="12" y1="8" x2="12" y2="12"></line>
          <line x1="12" y1="16" x2="12.01" y2="16"></line>
        </svg>
      </div>
      <div class="fallback-title">Gagal Memuat Komik</div>
      <div class="fallback-desc">Periksa koneksi internet Anda atau coba muat ulang kembali.</div>
      <button id="btn-retry-comic" class="action-btn primary" style="min-height: 44px; margin-top: 12px;">
        Muat Ulang
      </button>
    </div>
  `;

  container.querySelector('#btn-retry-comic')?.addEventListener('click', () => {
    renderLoadingSkeleton(container);
    loadAndRenderComics(container, activeFilter, searchQuery);
  });
}

function escapeHtml(str: string): string {
  if (!str) return '';
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
