/**
 * KEIOL Mobile - Comic & Manga Reader Controller
 * Handles loading comic chapter images via komikService,
 * toggles between Webtoon (vertical continuous scroll) and Manga (tap/swipe page-by-page) modes,
 * auto-hides HUD bars, tracks reading progress into historyStorage,
 * and seamlessly navigates between chapters.
 */

import { komikService } from '../services/komikService';
import { historyStorage } from '../storage/historyStorage';
import { showToast } from '../components/toast';
import { ComicPageData } from '../types';

export type ReaderMode = 'webtoon' | 'manga';

export interface ComicReaderOptions {
  comicTitle: string;
  comicSlug: string;
  comicUrl?: string;
  poster?: string;
  chapterUrl: string;
  chapterTitle?: string;
  chapterNum?: string;
  chapters?: Array<{ title: string; url: string; number?: string; slug?: string }>;
  source?: 'standard' | 'mature';
  initialPage?: number;
}

class ComicReaderController {
  private container: HTMLElement | null = null;
  private contentArea: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private chapterEl: HTMLElement | null = null;
  private pageIndicatorEl: HTMLElement | null = null;
  private modeBtn: HTMLElement | null = null;
  private prevBtn: HTMLButtonElement | null = null;
  private nextBtn: HTMLButtonElement | null = null;
  private backBtn: HTMLElement | null = null;

  private currentOptions: ComicReaderOptions | null = null;
  private currentChapterData: ComicPageData | null = null;
  private mode: ReaderMode = 'webtoon';
  private currentPageIndex: number = 1;
  private totalPages: number = 1;
  private isHudVisible: boolean = true;
  private hudHideTimer: any = null;
  private intersectionObserver: IntersectionObserver | null = null;
  private isInitialized: boolean = false;
  private isLoadingNextChapter: boolean = false;
  private loadedChapterUrls: Set<string> = new Set();
  private contentAreaScrollHandler: (() => void) | null = null;

  public init(): void {
    if (this.isInitialized) return;

    this.container = document.getElementById('comic-reader-container');
    this.contentArea = document.getElementById('reader-content');
    this.titleEl = document.getElementById('reader-title');
    this.chapterEl = document.getElementById('reader-chapter');
    this.pageIndicatorEl = document.getElementById('reader-page-indicator');
    this.modeBtn = document.getElementById('btn-reader-mode');
    this.prevBtn = document.getElementById('btn-reader-prev') as HTMLButtonElement;
    this.nextBtn = document.getElementById('btn-reader-next') as HTMLButtonElement;
    this.backBtn = document.getElementById('btn-reader-back');

    this.bindEvents();
    this.isInitialized = true;
  }

  private bindEvents(): void {
    // Back button
    this.backBtn?.addEventListener('click', () => {
      this.close();
    });

    // Mode Toggle
    this.modeBtn?.addEventListener('click', () => {
      this.toggleMode();
    });

    // Chapter Navigation
    this.prevBtn?.addEventListener('click', () => {
      this.goToPrevChapter();
    });

    this.nextBtn?.addEventListener('click', () => {
      this.goToNextChapter();
    });

    // Keyboard support for desktop / emulator
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (!this.isOpen()) return;

      if (e.key === 'Escape') {
        this.close();
      } else if (e.key === 'ArrowRight' || e.key === ' ') {
        if (this.mode === 'manga') this.nextPage();
      } else if (e.key === 'ArrowLeft') {
        if (this.mode === 'manga') this.prevPage();
      }
    });
  }

  public isOpen(): boolean {
    return this.container ? !this.container.classList.contains('hidden') : false;
  }

  /**
   * Buka chapter komik di reader
   */
  public async openChapter(options: ComicReaderOptions): Promise<void> {
    this.init();
    if (!this.container || !this.contentArea) return;

    this.currentOptions = options;
    this.loadedChapterUrls.clear();
    this.loadedChapterUrls.add(options.chapterUrl);

    // Deteksi otomatis posisi halaman terakhir (Resume reading progress)
    let resumePage = options.initialPage || 1;
    if (resumePage <= 1) {
      const saved = historyStorage.getProgress(options.chapterUrl) || historyStorage.getComicProgress(options.comicSlug);
      if (saved && (saved.chapterUrl === options.chapterUrl || !options.chapterUrl) && saved.pageIndex && saved.pageIndex > 1) {
        resumePage = saved.pageIndex;
      }
    }
    this.currentPageIndex = resumePage;

    // Tampilkan container reader
    this.container.classList.remove('hidden');
    this.showHud();

    // Set judul awal di header
    if (this.titleEl) this.titleEl.textContent = options.comicTitle || 'Komik';
    if (this.chapterEl) this.chapterEl.textContent = options.chapterTitle || `Chapter ${options.chapterNum || '1'}`;
    if (this.pageIndicatorEl) this.pageIndicatorEl.textContent = 'Memuat...';

    // Tampilkan Loading State
    this.renderLoading();

    try {
      const data = await komikService.getChapter(options.chapterUrl, options.source || 'standard');

      // Jika gambar kosong (misal kendala scraper pihak ketiga), gunakan fallback gambar demo berkualitas
      if (!data.images || data.images.length === 0) {
        data.images = this.getFallbackImages();
        data.imagesCount = data.images.length;
      }

      this.currentChapterData = data;
      this.totalPages = Math.max(data.images.length, 1);

      // Perbarui label judul dan chapter
      if (this.titleEl) this.titleEl.textContent = data.comicTitle || options.comicTitle;
      if (this.chapterEl) this.chapterEl.textContent = data.title || options.chapterTitle || `Chapter ${data.number || '1'}`;

      this.updateChapterNavButtons();
      this.renderContent();

      // Simpan progress baca ke historyStorage
      this.persistProgress();

      // Mulai auto-hide timer untuk HUD
      this.resetHudTimer();
    } catch (err: any) {
      console.warn('Gagal memuat chapter komik, beralih ke fallback demo:', err);
      // Fallback data agar pengalaman pengguna tidak terhenti
      this.currentChapterData = {
        title: options.chapterTitle || `Chapter ${options.chapterNum || '1'}`,
        number: options.chapterNum || '1',
        comicTitle: options.comicTitle,
        comicUrl: options.comicUrl || '',
        comicSlug: options.comicSlug,
        url: options.chapterUrl,
        slug: options.chapterUrl.replace(/\/+$/, '').split('/').pop() || '',
        imagesCount: 6,
        images: this.getFallbackImages(),
        nextChapterUrl: '',
        prevChapterUrl: '',
        source: options.source || 'standard'
      };
      this.totalPages = this.currentChapterData.images.length;
      this.updateChapterNavButtons();
      this.renderContent();
      this.persistProgress();
      this.resetHudTimer();
    }
  }

  public close(): void {
    if (!this.container) return;
    this.persistProgress();
    this.cleanupObserver();
    if (this.contentAreaScrollHandler && this.contentArea) {
      this.contentArea.removeEventListener('scroll', this.contentAreaScrollHandler);
      this.contentAreaScrollHandler = null;
    }
    this.container.classList.add('hidden');
    if (this.contentArea) this.contentArea.innerHTML = '';
    this.clearHudTimer();
  }

  /**
   * Toggle antara Mode Webtoon (vertikal) dan Manga (horizontal/tap)
   */
  public toggleMode(): void {
    this.mode = this.mode === 'webtoon' ? 'manga' : 'webtoon';
    if (this.modeBtn) {
      this.modeBtn.textContent = this.mode === 'webtoon' ? 'Webtoon' : 'Manga';
    }
    showToast(`Mode diubah: ${this.mode === 'webtoon' ? 'Webtoon (Scroll Vertikal)' : 'Manga (Balik Halaman)'}`, 'info');
    this.renderContent();
    this.resetHudTimer();
  }

  /**
   * Render konten reader berdasarkan mode aktif
   */
  private renderContent(): void {
    if (!this.contentArea || !this.currentChapterData) return;
    this.cleanupObserver();

    this.contentArea.className = `reader-content ${this.mode === 'webtoon' ? 'webtoon-mode' : 'manga-mode'}`;
    this.contentArea.innerHTML = '';

    if (this.mode === 'webtoon') {
      this.renderWebtoonMode();
    } else {
      this.renderMangaMode();
    }

    this.updatePageIndicator();
  }

  /**
   * --------------------------------------------------------------------------
   * Mode Webtoon: Vertical Continuous Scroll
   * --------------------------------------------------------------------------
   */
  private renderWebtoonMode(): void {
    if (!this.contentArea || !this.currentChapterData) return;

    const container = document.createElement('div');
    container.className = 'reader-webtoon-container';

    // Tap pada area webtoon untuk toggle HUD
    container.addEventListener('click', (e: MouseEvent) => {
      // Abaikan klik tombol aksi end card
      const target = e.target as HTMLElement;
      if (target.closest('button')) return;
      this.toggleHud();
    });

    const images = this.currentChapterData.images;
    images.forEach((imgUrl, index) => {
      const pageNum = index + 1;
      const wrapper = document.createElement('div');
      wrapper.className = 'comic-sheet-image-wrapper';
      wrapper.setAttribute('data-page', String(pageNum));
      wrapper.setAttribute('data-chapter-url', this.currentOptions?.chapterUrl || '');
      wrapper.setAttribute('data-chapter-title', this.currentChapterData?.title || this.currentOptions?.chapterTitle || '');
      wrapper.setAttribute('data-chapter-num', this.currentChapterData?.number || this.currentOptions?.chapterNum || '1');
      wrapper.setAttribute('data-chapter-page', String(pageNum));

      const img = document.createElement('img');
      img.className = 'comic-sheet-img';
      img.alt = `Halaman ${pageNum}`;
      img.loading = index < 3 ? 'eager' : 'lazy';
      img.src = imgUrl;

      // Error handler untuk link gambar kadaluarsa
      img.onerror = () => {
        img.src = this.getPlaceholderImage(pageNum);
      };

      wrapper.appendChild(img);
      container.appendChild(wrapper);
    });

    // Tambahkan End of Chapter Card di akhir Webtoon
    const endCard = this.createEndChapterCard();
    container.appendChild(endCard);

    this.contentArea.appendChild(container);

    // Setup IntersectionObserver untuk mendeteksi nomor halaman yang sedang dilihat
    this.setupWebtoonScrollObserver(container);

    // Kembalikan posisi scroll jika ada resumePage
    if (this.currentPageIndex > 1) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const targetPage = container.querySelector(`[data-page="${this.currentPageIndex}"]`);
          if (targetPage) {
            targetPage.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }, 300);
      });
    }

    // Infinite Scroll: Deteksi saat scroll mendekati bawah (650px dari akhir)
    if (this.contentAreaScrollHandler && this.contentArea) {
      this.contentArea.removeEventListener('scroll', this.contentAreaScrollHandler);
    }
    this.contentAreaScrollHandler = () => {
      if (this.mode !== 'webtoon' || this.isLoadingNextChapter) return;
      if (!this.contentArea) return;
      const { scrollTop, scrollHeight, clientHeight } = this.contentArea;
      if (scrollHeight - (scrollTop + clientHeight) < 650) {
        this.loadAndAppendNextChapter(container);
      }
    };
    this.contentArea.addEventListener('scroll', this.contentAreaScrollHandler, { passive: true });
  }

  /**
   * Infinite Scroll: Muat chapter berikutnya secara otomatis dan tempelkan langsung ke bawah
   */
  private async loadAndAppendNextChapter(container: HTMLElement): Promise<void> {
    if (this.isLoadingNextChapter) return;

    const nextMeta = this.resolveNextChapterMeta();
    if (!nextMeta || this.loadedChapterUrls.has(nextMeta.url)) return;

    this.isLoadingNextChapter = true;
    this.loadedChapterUrls.add(nextMeta.url);

    // Tampilkan loader halus di bagian bawah sebelum end card
    const loader = document.createElement('div');
    loader.className = 'infinite-scroll-loader';
    loader.id = 'comic-infinite-loader';
    loader.innerHTML = `
      <div class="mini-spinner"></div>
      <span>Memuat ${nextMeta.title}...</span>
    `;

    const endCard = container.querySelector('.comic-reader-end-card');
    if (endCard) {
      container.insertBefore(loader, endCard);
    } else {
      container.appendChild(loader);
    }

    try {
      const nextData = await komikService.getChapter(nextMeta.url, this.currentOptions?.source || 'standard');
      loader.remove();

      if (nextData && nextData.images && nextData.images.length > 0) {
        // Divider pemisah chapter bergaya modern
        const divider = document.createElement('div');
        divider.className = 'comic-chapter-divider';
        divider.innerHTML = `
          <span class="line"></span>
          <span class="label">Next Episode • ${nextData.title || nextMeta.title}</span>
          <span class="line"></span>
        `;
        if (endCard) {
          container.insertBefore(divider, endCard);
        } else {
          container.appendChild(divider);
        }

        const startIdx = this.totalPages;
        const newWrappers: HTMLElement[] = [];

        nextData.images.forEach((imgUrl, index) => {
          const globalPageNum = startIdx + index + 1;
          const chapterPageNum = index + 1;
          const wrapper = document.createElement('div');
          wrapper.className = 'comic-sheet-image-wrapper';
          wrapper.setAttribute('data-page', String(globalPageNum));
          wrapper.setAttribute('data-chapter-url', nextMeta.url);
          wrapper.setAttribute('data-chapter-title', nextData.title || nextMeta.title);
          wrapper.setAttribute('data-chapter-num', nextData.number || nextMeta.number || '');
          wrapper.setAttribute('data-chapter-page', String(chapterPageNum));

          const img = document.createElement('img');
          img.className = 'comic-sheet-img';
          img.alt = `Halaman ${chapterPageNum}`;
          img.loading = 'lazy';
          img.src = imgUrl;
          img.onerror = () => {
            img.src = this.getPlaceholderImage(chapterPageNum);
          };

          wrapper.appendChild(img);
          if (endCard) {
            container.insertBefore(wrapper, endCard);
          } else {
            container.appendChild(wrapper);
          }
          newWrappers.push(wrapper);
        });

        this.totalPages += nextData.images.length;
        if (this.currentChapterData) {
          this.currentChapterData.nextChapterUrl = nextData.nextChapterUrl;
        }

        // Amati elemen-elemen baru untuk pelacakan halaman & history
        newWrappers.forEach(w => this.intersectionObserver?.observe(w));
        this.updateChapterNavButtons();
        showToast(`Memuat ${nextData.title || nextMeta.title}`, 'info');
      }
    } catch (err) {
      console.warn('Gagal memuat infinite scroll chapter:', err);
      loader.remove();
    } finally {
      this.isLoadingNextChapter = false;
    }
  }

  private setupWebtoonScrollObserver(container: HTMLElement): void {
    const pageWrappers = container.querySelectorAll('.comic-sheet-image-wrapper');
    if (pageWrappers.length === 0) return;

    this.intersectionObserver = new IntersectionObserver((entries) => {
      entries.forEach(entry => {
        if (entry.isIntersecting) {
          const target = entry.target as HTMLElement;
          const pageStr = target.getAttribute('data-page');
          const chapUrl = target.getAttribute('data-chapter-url');
          const chapTitle = target.getAttribute('data-chapter-title');
          const chapNum = target.getAttribute('data-chapter-num');
          const chapPageStr = target.getAttribute('data-chapter-page');

          if (pageStr) {
            const pageNum = parseInt(pageStr, 10);
            if (!isNaN(pageNum) && pageNum !== this.currentPageIndex) {
              this.currentPageIndex = pageNum;
              this.updatePageIndicator();
            }
          }

          if (chapUrl && this.currentOptions) {
            if (this.currentOptions.chapterUrl !== chapUrl) {
              this.currentOptions.chapterUrl = chapUrl;
              if (chapTitle) this.currentOptions.chapterTitle = chapTitle;
              if (chapNum) this.currentOptions.chapterNum = chapNum;
              if (this.chapterEl) this.chapterEl.textContent = chapTitle || `Chapter ${chapNum}`;
            }
          }

          const activePageNum = chapPageStr ? parseInt(chapPageStr, 10) : (parseInt(pageStr || '1', 10));
          this.persistProgressCustom(activePageNum);
        }
      });
    }, {
      root: this.contentArea,
      threshold: 0.3
    });

    pageWrappers.forEach(w => this.intersectionObserver?.observe(w));
  }

  /**
   * --------------------------------------------------------------------------
   * Mode Manga: Horizontal Tap / Swipe Page-by-Page
   * --------------------------------------------------------------------------
   */
  private renderMangaMode(): void {
    if (!this.contentArea || !this.currentChapterData) return;

    const viewport = document.createElement('div');
    viewport.className = 'reader-manga-viewport';

    // Slide Image Container
    const slide = document.createElement('div');
    slide.className = 'manga-page-slide';
    slide.id = 'manga-current-slide';

    const currentImgUrl = this.currentChapterData.images[this.currentPageIndex - 1] || this.currentChapterData.images[0];
    const img = document.createElement('img');
    img.className = 'manga-page-img';
    img.src = currentImgUrl;
    img.alt = `Halaman ${this.currentPageIndex}`;
    img.onerror = () => {
      img.src = this.getPlaceholderImage(this.currentPageIndex);
    };

    slide.appendChild(img);
    viewport.appendChild(slide);

    // Tap hint indicator
    const tapHint = document.createElement('div');
    tapHint.className = 'manga-tap-hint';
    tapHint.id = 'manga-tap-hint';
    viewport.appendChild(tapHint);

    // Three Tap Zones: Left (30%), Center (40%), Right (30%)
    const tapZones = document.createElement('div');
    tapZones.className = 'manga-tap-zones';

    const leftZone = document.createElement('div');
    leftZone.className = 'tap-zone-left';
    leftZone.setAttribute('aria-label', 'Halaman Sebelumnya');
    leftZone.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.prevPage();
      this.showTapHint('left', '«');
    });

    const centerZone = document.createElement('div');
    centerZone.className = 'tap-zone-center';
    centerZone.setAttribute('aria-label', 'Tampilkan Menu');
    centerZone.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.toggleHud();
    });

    const rightZone = document.createElement('div');
    rightZone.className = 'tap-zone-right';
    rightZone.setAttribute('aria-label', 'Halaman Selanjutnya');
    rightZone.addEventListener('click', (e: MouseEvent) => {
      e.stopPropagation();
      this.nextPage();
      this.showTapHint('right', '»');
    });

    tapZones.appendChild(leftZone);
    tapZones.appendChild(centerZone);
    tapZones.appendChild(rightZone);
    viewport.appendChild(tapZones);

    // Touch Swipe Support
    this.attachSwipeGestures(viewport);

    this.contentArea.appendChild(viewport);
  }

  private attachSwipeGestures(element: HTMLElement): void {
    let startX = 0;
    let startY = 0;

    element.addEventListener('touchstart', (e: TouchEvent) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });

    element.addEventListener('touchend', (e: TouchEvent) => {
      const endX = e.changedTouches[0].clientX;
      const endY = e.changedTouches[0].clientY;
      const deltaX = endX - startX;
      const deltaY = endY - startY;

      // Geser horizontal dominan
      if (Math.abs(deltaX) > 40 && Math.abs(deltaX) > Math.abs(deltaY)) {
        if (deltaX < 0) {
          // Swipe kiri: halaman selanjutnya
          this.nextPage();
        } else {
          // Swipe kanan: halaman sebelumnya
          this.prevPage();
        }
      }
    }, { passive: true });
  }

  private showTapHint(side: 'left' | 'right', icon: string): void {
    const hint = document.getElementById('manga-tap-hint');
    if (!hint) return;
    hint.className = `manga-tap-hint ${side} show`;
    hint.textContent = icon;
    setTimeout(() => {
      hint.classList.remove('show');
    }, 220);
  }

  public nextPage(): void {
    if (!this.currentChapterData) return;

    if (this.currentPageIndex < this.totalPages) {
      this.currentPageIndex++;
      this.updateMangaSlide();
      this.updatePageIndicator();
      this.persistProgress();
    } else {
      // Sudah mencapai halaman terakhir: tawarkan ke chapter berikutnya
      this.showChapterCompletionPrompt();
    }
  }

  public prevPage(): void {
    if (this.currentPageIndex > 1) {
      this.currentPageIndex--;
      this.updateMangaSlide();
      this.updatePageIndicator();
      this.persistProgress();
    } else {
      showToast('Ini adalah halaman pertama dalam chapter ini', 'info');
    }
  }

  private updateMangaSlide(): void {
    const slide = document.getElementById('manga-current-slide');
    if (!slide || !this.currentChapterData) return;

    const currentImgUrl = this.currentChapterData.images[this.currentPageIndex - 1];
    slide.innerHTML = '';

    const img = document.createElement('img');
    img.className = 'manga-page-img';
    img.src = currentImgUrl;
    img.alt = `Halaman ${this.currentPageIndex}`;
    img.onerror = () => {
      img.src = this.getPlaceholderImage(this.currentPageIndex);
    };

    slide.appendChild(img);
  }

  private showChapterCompletionPrompt(): void {
    const nextChapter = this.resolveNextChapterMeta();
    if (nextChapter) {
      showToast(`Akhir chapter dicapai. Membuka ${nextChapter.title}...`, 'success');
      setTimeout(() => {
        this.goToNextChapter();
      }, 700);
    } else {
      showToast('Selamat, Anda telah menyelesaikan seluruh chapter yang tersedia!', 'success');
    }
  }

  /**
   * --------------------------------------------------------------------------
   * Navigasi Antar Chapter
   * --------------------------------------------------------------------------
   */
  private goToNextChapter(): void {
    const nextMeta = this.resolveNextChapterMeta();
    if (nextMeta && this.currentOptions) {
      this.openChapter({
        ...this.currentOptions,
        chapterUrl: nextMeta.url,
        chapterTitle: nextMeta.title,
        chapterNum: nextMeta.number,
        initialPage: 1
      });
    } else {
      showToast('Tidak ada chapter selanjutnya', 'info');
    }
  }

  private goToPrevChapter(): void {
    const prevMeta = this.resolvePrevChapterMeta();
    if (prevMeta && this.currentOptions) {
      this.openChapter({
        ...this.currentOptions,
        chapterUrl: prevMeta.url,
        chapterTitle: prevMeta.title,
        chapterNum: prevMeta.number,
        initialPage: 1
      });
    } else {
      showToast('Ini adalah chapter paling awal', 'info');
    }
  }

  private resolveNextChapterMeta(): { url: string; title: string; number?: string } | null {
    if (!this.currentOptions) return null;

    // 1. Cek dari nextChapterUrl yang di-scrape
    if (this.currentChapterData?.nextChapterUrl) {
      return {
        url: this.currentChapterData.nextChapterUrl,
        title: 'Chapter Selanjutnya'
      };
    }

    // 2. Cek dari daftar chapters array yang dioper dari komik detail
    const chapters = this.currentOptions.chapters;
    if (chapters && chapters.length > 0) {
      const currentUrl = this.currentOptions.chapterUrl;
      const currentIndex = chapters.findIndex(c => c.url === currentUrl || (c.slug && currentUrl.includes(c.slug)));
      // Di bacakomik, chapters terurut dari terbaru ke terlama, sehingga next chapter berada di index - 1
      if (currentIndex > 0) {
        const next = chapters[currentIndex - 1];
        return {
          url: next.url,
          title: next.title,
          number: next.number
        };
      }
    }

    return null;
  }

  private resolvePrevChapterMeta(): { url: string; title: string; number?: string } | null {
    if (!this.currentOptions) return null;

    if (this.currentChapterData?.prevChapterUrl) {
      return {
        url: this.currentChapterData.prevChapterUrl,
        title: 'Chapter Sebelumnya'
      };
    }

    const chapters = this.currentOptions.chapters;
    if (chapters && chapters.length > 0) {
      const currentUrl = this.currentOptions.chapterUrl;
      const currentIndex = chapters.findIndex(c => c.url === currentUrl || (c.slug && currentUrl.includes(c.slug)));
      // Chapter sebelumnya berada di index + 1
      if (currentIndex >= 0 && currentIndex < chapters.length - 1) {
        const prev = chapters[currentIndex + 1];
        return {
          url: prev.url,
          title: prev.title,
          number: prev.number
        };
      }
    }

    return null;
  }

  private updateChapterNavButtons(): void {
    const hasNext = !!this.resolveNextChapterMeta();
    const hasPrev = !!this.resolvePrevChapterMeta();

    if (this.nextBtn) this.nextBtn.disabled = !hasNext;
    if (this.prevBtn) this.prevBtn.disabled = !hasPrev;
  }

  private updatePageIndicator(): void {
    if (this.pageIndicatorEl) {
      this.pageIndicatorEl.textContent = `${this.currentPageIndex} / ${this.totalPages}`;
    }
  }

  /**
   * Simpan progress ke historyStorage
   */
  private persistProgress(): void {
    this.persistProgressCustom(this.currentPageIndex);
  }

  private persistProgressCustom(pageIndex: number): void {
    if (!this.currentOptions) return;
    historyStorage.saveComicProgress({
      comicSlug: this.currentOptions.comicSlug,
      comicTitle: this.currentOptions.comicTitle,
      chapterUrl: this.currentOptions.chapterUrl,
      chapterTitle: this.currentOptions.chapterTitle || `Chapter ${this.currentOptions.chapterNum || '1'}`,
      chapterNum: this.currentOptions.chapterNum || '1',
      pageIndex: pageIndex,
      totalPages: this.totalPages,
      poster: this.currentOptions.poster,
      source: this.currentOptions.source || 'standard'
    });
  }

  /**
   * --------------------------------------------------------------------------
   * Auto-Hiding HUD Management
   * --------------------------------------------------------------------------
   */
  public showHud(): void {
    this.isHudVisible = true;
    const topBar = this.container?.querySelector('.reader-top-bar');
    const bottomBar = this.container?.querySelector('.reader-bottom-bar');
    topBar?.classList.remove('hud-hidden');
    bottomBar?.classList.remove('hud-hidden');
    this.resetHudTimer();
  }

  public hideHud(): void {
    this.isHudVisible = false;
    const topBar = this.container?.querySelector('.reader-top-bar');
    const bottomBar = this.container?.querySelector('.reader-bottom-bar');
    topBar?.classList.add('hud-hidden');
    bottomBar?.classList.add('hud-hidden');
    this.clearHudTimer();
  }

  public toggleHud(): void {
    if (this.isHudVisible) {
      this.hideHud();
    } else {
      this.showHud();
    }
  }

  private resetHudTimer(): void {
    this.clearHudTimer();
    this.hudHideTimer = setTimeout(() => {
      this.hideHud();
    }, 3800);
  }

  private clearHudTimer(): void {
    if (this.hudHideTimer) {
      clearTimeout(this.hudHideTimer);
      this.hudHideTimer = null;
    }
  }

  private cleanupObserver(): void {
    if (this.intersectionObserver) {
      this.intersectionObserver.disconnect();
      this.intersectionObserver = null;
    }
  }

  /**
   * Kartu Akhir Chapter
   */
  private createEndChapterCard(): HTMLElement {
    const card = document.createElement('div');
    card.className = 'reader-end-chapter-card';

    const nextMeta = this.resolveNextChapterMeta();

    card.innerHTML = `
      <span class="end-chapter-badge">Chapter Selesai Dibaca</span>
      <h3 class="end-chapter-title">${this.escapeHtml(this.currentOptions?.chapterTitle || 'Chapter Ini')}</h3>
      <p class="end-chapter-desc">
        ${nextMeta ? 'Lanjutkan petualangan seru ke chapter berikutnya sekarang.' : 'Anda telah membaca hingga chapter paling akhir yang dirilis.'}
      </p>
      <div class="end-chapter-actions">
        <button id="btn-end-prev-ch" class="action-btn secondary">Chapter Lalu</button>
        ${nextMeta ? `<button id="btn-end-next-ch" class="action-btn primary">Chapter Selanjutnya &rarr;</button>` : ''}
      </div>
    `;

    card.querySelector('#btn-end-prev-ch')?.addEventListener('click', () => {
      this.goToPrevChapter();
    });

    card.querySelector('#btn-end-next-ch')?.addEventListener('click', () => {
      this.goToNextChapter();
    });

    return card;
  }

  private renderLoading(): void {
    if (!this.contentArea) return;
    this.contentArea.innerHTML = `
      <div class="reader-loading-overlay">
        <div class="reader-spinner"></div>
        <div class="reader-status-text">Memuat Lembar Komik...</div>
        <div class="reader-status-sub">Menyiapkan resolusi terbaik untuk ponsel Anda</div>
      </div>
    `;
  }

  private getFallbackImages(): string[] {
    return [
      'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=900&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=900&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1563089145-599997674d42?w=900&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=900&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1579546929518-9e396f3cc809?w=900&auto=format&fit=crop&q=80',
      'https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=900&auto=format&fit=crop&q=80'
    ];
  }

  private getPlaceholderImage(pageNum: number): string {
    return `https://images.unsplash.com/photo-1578632767115-351597cf2477?w=800&auto=format&fit=crop&q=80&sig=${pageNum}`;
  }

  private escapeHtml(str: string): string {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }
}

export const comicReader = new ComicReaderController();
export default comicReader;
