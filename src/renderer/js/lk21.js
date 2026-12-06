/**
 * LK21 & Nontondrama Module for VidPlayer
 * Manages primary Film & Series catalog, detail view, season/episode selection,
 * P2P HLS playback, browser verification fallback, and Continue Watching tracking.
 */

class Lk21Manager {
  constructor() {
    this.player = null;
    this.library = null;
    this.serverPort = 9876;

    this.currentSubTab = 'all'; // 'all' | 'movies' | 'series' | 'trending'
    this.currentGenre = '';
    this.searchQuery = '';
    this.activeDetailContent = null;
    this.activeSeasonNumber = 1;

    this.isDetailOpen = false;
    this.billboardItems = [];
    this.billboardIndex = 0;
    this.billboardTimer = null;
    this.billboardContent = null;

    this.currentPlaying = null;
    this.lastSavedProgressTime = 0;
    this.searchDebounceTimer = null;

    this.isMediaGridActive = false;
    this.gridCategoryType = 'movies';
    this.gridPage = 1;
    this.gridHasMore = true;
    this.gridIsLoadingMore = false;

    this.bookmarks = new Set();
    try {
      const saved = JSON.parse(localStorage.getItem('vidplayer_lk21_bookmarks') || '[]');
      if (Array.isArray(saved)) this.bookmarks = new Set(saved);
    } catch (e) {}

    this.section = null;
    this.billboardEl = null;
    this.dynamicContainer = null;
    this.detailContainer = null;
    this.genreSelect = null;
    this.btnBillboardPrev = null;
    this.btnBillboardNext = null;
    this.billboardDotsEl = null;

    this.handleSearch = this.handleSearch.bind(this);
    this.nextBillboard = this.nextBillboard.bind(this);
    this.prevBillboard = this.prevBillboard.bind(this);
  }

  async init(playerCore, libraryManager) {
    this.player = playerCore;
    this.library = libraryManager;

    if (window.electronAPI?.getServerPort) {
      try {
        this.serverPort = await window.electronAPI.getServerPort();
      } catch (e) {}
    }

    this.cacheDomElements();
    this.bindEvents();
    this._genresLoaded = false;
    this._catalogInitialized = false;
  }

  cacheDomElements() {
    this.section = document.getElementById('idlixSection');
    this.billboardEl = document.getElementById('lk21Billboard');
    this.dynamicContainer = document.getElementById('lk21DynamicContainer');
    this.detailContainer = document.getElementById('lk21DetailContainer');
    this.genreSelect = document.getElementById('selectIdlixGenre');
    this.btnBillboardPrev = document.getElementById('btnLk21BillboardPrev');
    this.btnBillboardNext = document.getElementById('btnLk21BillboardNext');
    this.billboardDotsEl = document.getElementById('lk21BillboardDots');
  }

  bindEvents() {
    if (this.btnBillboardPrev) {
      this.btnBillboardPrev.addEventListener('click', () => this.prevBillboard());
    }
    if (this.btnBillboardNext) {
      this.btnBillboardNext.addEventListener('click', () => this.nextBillboard());
    }

    const btnPlayBillboard = document.getElementById('btnLk21BillboardPlay');
    const btnInfoBillboard = document.getElementById('btnLk21BillboardDetail');
    if (btnPlayBillboard) {
      btnPlayBillboard.addEventListener('click', () => {
        if (this.billboardContent) {
          if (this.billboardContent.isSeries) {
            this.openDetail(this.billboardContent);
          } else {
            this.playContent(this.billboardContent);
          }
        }
      });
    }
    if (btnInfoBillboard) {
      btnInfoBillboard.addEventListener('click', () => {
        if (this.billboardContent) {
          this.openDetail(this.billboardContent);
        }
      });
    }

    if (this.billboardEl) {
      this.billboardEl.addEventListener('mouseenter', () => this.pauseBillboard());
      this.billboardEl.addEventListener('mouseleave', () => this.resumeBillboard());
    }

    const searchInput = document.getElementById('inputSearchAnime');
    if (searchInput) {
      searchInput.addEventListener('input', (e) => {
        if (this.library && this.library.activeNav === 'idlix' && this.library.activeFilmSource === 'lk21') {
          const q = (e.target.value || '').trim();
          clearTimeout(this.searchDebounceTimer);
          this.searchDebounceTimer = setTimeout(() => {
            if (q.length >= 2) {
              this.handleSearch(q);
            } else if (q.length === 0) {
              this.clearSearch();
            }
          }, 350);
        }
      });
    }

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.library?.activeNav === 'idlix' && this.library?.activeFilmSource === 'lk21') {
        if (this.detailContainer && !this.detailContainer.classList.contains('hidden')) {
          this.closeDetail();
        }
      }
    });

    window.addEventListener('player:timeupdate', (e) => {
      if (!this.currentPlaying) return;
      const { currentTime, duration } = e.detail || {};
      if (typeof currentTime !== 'number' || currentTime <= 0) return;
      const now = Date.now();
      if (now - this.lastSavedProgressTime >= 3000) {
        this.lastSavedProgressTime = now;
        const dur = (typeof duration === 'number' && duration > 0) ? duration : (this.currentPlaying.estDuration || 0);
        this.saveHistoryProgress(
          this.currentPlaying.mediaObj,
          this.currentPlaying.episodeObj,
          this.currentPlaying.title,
          currentTime,
          dur
        );
      }
    });

    window.addEventListener('player:stopped', () => {
      this.currentPlaying = null;
      this.activePlaybackSeq = (this.activePlaybackSeq || 0) + 1;
    });
  }

  escapeHtml(str) {
    if (!str) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }

  _renderGenreOptions(genres) {
    if (!this.genreSelect || !Array.isArray(genres)) return;
    const prev = this.currentGenre || '';
    this.genreSelect.innerHTML = '<option value="">Semua Genre</option>';
    genres.forEach(g => {
      const opt = document.createElement('option');
      opt.value = g.slug;
      opt.textContent = g.name;
      this.genreSelect.appendChild(opt);
    });
    this.genreSelect.value = prev;
  }

  async loadGenreOptions() {
    if (!this.genreSelect || !window.electronAPI?.lk21GetFilterOptions) return;
    if (this._genresLoaded && Array.isArray(this._cachedGenres)) {
      this._renderGenreOptions(this._cachedGenres);
      return;
    }
    try {
      const filters = await window.electronAPI.lk21GetFilterOptions();
      if (filters?.genres && Array.isArray(filters.genres)) {
        this._cachedGenres = filters.genres;
        this._renderGenreOptions(filters.genres);
        this._genresLoaded = true;
      }
    } catch (err) {
      console.warn('Failed to load LK21 genres:', err);
    }
  }

  handleGenreSelect(genreSlug) {
    this.currentGenre = genreSlug || '';
    if (this.genreSelect) this.genreSelect.value = this.currentGenre;
    this.closeDetail();
    this.loadCatalog(this.currentSubTab, { genre: this.currentGenre });
  }

  switchSubTab(subTab) {
    this.currentSubTab = subTab || 'all';
    this.searchQuery = '';
    const dropdownIdlix = document.getElementById('dropdownIdlix');
    if (dropdownIdlix) {
      dropdownIdlix.querySelectorAll('.sidebar-sub-btn').forEach(btn => {
        btn.classList.toggle('active', btn.getAttribute('data-sub') === this.currentSubTab);
      });
    }
    this.closeDetail();
    this.loadCatalog(this.currentSubTab, { genre: this.currentGenre });
  }

  clearSearch() {
    this.searchQuery = '';
    const searchInput = document.getElementById('inputSearchAnime');
    if (searchInput && this.library?.activeNav === 'idlix') searchInput.value = '';
    this.loadCatalog(this.currentSubTab, { genre: this.currentGenre });
  }

  async handleSearch(query) {
    this.searchQuery = (query || '').trim();
    if (!this.searchQuery) {
      this.clearSearch();
      return;
    }

    if (this.billboardEl) this.billboardEl.classList.add('hidden');
    this.pauseBillboard();
    this.closeDetail();
    this.renderLoading(`Mencari "${this.searchQuery}" di LK21...`);

    try {
      const res = await window.electronAPI.lk21Search(this.searchQuery);
      const items = res?.results || [];
      this.renderMediaGrid(items, `Hasil Pencarian LK21: "${this.searchQuery}" (${items.length})`, 'search', false);
    } catch (err) {
      this.renderError(`Gagal melakukan pencarian LK21: ${err.message}`, () => this.handleSearch(this.searchQuery));
    }
  }

  async loadCatalog(type = 'all', filters = {}) {
    this._loadSeq = (this._loadSeq || 0) + 1;
    const currentSeq = this._loadSeq;
    this.currentSubTab = type || 'all';
    this.currentRenderedSubTab = this.currentSubTab;

    this.loadGenreOptions();

    if (this.searchQuery) {
      await this.handleSearch(this.searchQuery);
      return;
    }

    const activeGenre = filters.genre !== undefined ? filters.genre : this.currentGenre;

    if (activeGenre) {
      if (this.billboardEl) this.billboardEl.classList.add('hidden');
      this.pauseBillboard();
      this.renderLoading(`Memuat genre ${activeGenre.toUpperCase()} dari LK21...`);
      try {
        const isSeries = type === 'series';
        const res = isSeries
          ? await window.electronAPI.lk21GetSeries({ page: 1, genre: activeGenre })
          : await window.electronAPI.lk21GetMovies({ page: 1, genre: activeGenre });
        if (this._loadSeq !== currentSeq) return;
        const items = res?.data || [];
        this.renderMediaGrid(items, `Genre ${activeGenre.toUpperCase()} (${items.length}+)`, isSeries ? 'series' : 'movies', Boolean(res?.hasMore));
      } catch (err) {
        if (this._loadSeq !== currentSeq) return;
        this.renderError(`Gagal memuat genre LK21: ${err.message}`, () => this.loadCatalog(type, filters));
      }
      return;
    }

    this.renderLoading(
      type === 'series' ? 'Memuat Drama & Serial TV dari LK21...' :
      type === 'movies' ? 'Memuat Film terbaru dari LK21...' :
      type === 'trending' ? 'Memuat Film & Series terpopuler LK21...' : 'Menyiapkan katalog LK21...'
    );

    try {
      let lk21History = [];
      if (window.electronAPI?.getOnlineHistory) {
        try {
          const allHist = await window.electronAPI.getOnlineHistory();
          lk21History = Object.values(allHist || {})
            .filter(h => h && (h.source === 'lk21' || (h.lastEpisodeUrl && h.lastEpisodeUrl.startsWith('lk21://')) || (h.animeSlug && h.animeSlug.startsWith('lk21:'))))
            .sort((a, b) => (b.lastWatched || b.updatedAt || 0) - (a.lastWatched || a.updatedAt || 0));
        } catch (e) {}
      }

      if (type === 'all') {
        const home = await window.electronAPI.lk21GetHome();
        if (this._loadSeq !== currentSeq) return;

        const featured = home?.featured || [];
        const trending = home?.trending || [];
        const movies = home?.movies || [];
        const series = home?.series || [];
        const koreaSeries = home?.koreaSeries || [];
        const actionMovies = home?.actionMovies || [];

        if (featured.length > 0) {
          this.startBillboardCarousel(featured);
        } else if (movies.length > 0) {
          this.startBillboardCarousel(movies);
        }

        const sections = [];
        if (lk21History.length > 0) {
          sections.push({
            title: 'Lanjutkan Menonton',
            isContinueWatching: true,
            items: lk21History
          });
        }
        sections.push(
          { title: 'Film Terbaru LK21', items: movies, gridType: 'movies' },
          { title: 'Drama & Serial TV Terbaru', items: series, gridType: 'series' },
          { title: 'Populer Bulan Ini', items: trending, gridType: 'trending' }
        );
        if (koreaSeries.length > 0) {
          sections.push({ title: 'Drama Korea Terbaru', items: koreaSeries, gridType: 'series' });
        }
        if (actionMovies.length > 0) {
          sections.push({ title: 'Film Action Terbaru', items: actionMovies, gridType: 'movies' });
        }

        this.renderMultiRows(sections);
      } else if (type === 'movies') {
        if (this.billboardEl) this.billboardEl.classList.add('hidden');
        this.pauseBillboard();
        const res = await window.electronAPI.lk21GetMovies({ page: 1 });
        if (this._loadSeq !== currentSeq) return;
        this.renderMediaGrid(res?.data || [], 'Film Terbaru (LK21)', 'movies', Boolean(res?.hasMore));
      } else if (type === 'series') {
        if (this.billboardEl) this.billboardEl.classList.add('hidden');
        this.pauseBillboard();
        const res = await window.electronAPI.lk21GetSeries({ page: 1 });
        if (this._loadSeq !== currentSeq) return;
        this.renderMediaGrid(res?.data || [], 'Drama & Serial TV Terbaru (LK21)', 'series', Boolean(res?.hasMore));
      } else if (type === 'trending') {
        if (this.billboardEl) this.billboardEl.classList.add('hidden');
        this.pauseBillboard();
        const res = await window.electronAPI.lk21GetTrending({ page: 1 });
        if (this._loadSeq !== currentSeq) return;
        this.renderMediaGrid(res?.data || [], 'Populer di LK21', 'trending', Boolean(res?.hasMore));
      }

      this._catalogInitialized = true;
    } catch (err) {
      if (this._loadSeq !== currentSeq) return;
      this.renderError(`Gagal memuat katalog LK21: ${err.message}`, () => this.loadCatalog(type, filters));
    }
  }

  startBillboardCarousel(items) {
    if (!this.billboardEl || !items || items.length === 0) return;
    this.billboardItems = items.slice(0, 8);
    this.billboardIndex = 0;
    this.renderBillboardDots();
    this.showBillboardSlide(0);
    this.billboardEl.classList.remove('hidden');
    this.resumeBillboard();
  }

  renderBillboardDots() {
    if (!this.billboardDotsEl) return;
    this.billboardDotsEl.innerHTML = '';
    this.billboardItems.forEach((_item, idx) => {
      const dot = document.createElement('button');
      dot.className = `billboard-dot ${idx === this.billboardIndex ? 'active' : ''}`;
      dot.setAttribute('aria-label', `Slide ${idx + 1}`);
      dot.addEventListener('click', () => {
        this.showBillboardSlide(idx);
        this.resumeBillboard();
      });
      this.billboardDotsEl.appendChild(dot);
    });
  }

  showBillboardSlide(index) {
    if (!this.billboardItems || this.billboardItems.length === 0) return;
    const idx = ((index % this.billboardItems.length) + this.billboardItems.length) % this.billboardItems.length;
    this.billboardIndex = idx;
    const item = this.billboardItems[idx];
    this.billboardContent = item;

    const backdropEl = document.getElementById('lk21BillboardBackdrop');
    const tagEl = document.getElementById('lk21BillboardTag');
    const titleEl = document.getElementById('lk21BillboardTitle');
    const descEl = document.getElementById('lk21BillboardDesc');

    if (backdropEl && item.poster) {
      backdropEl.style.backgroundImage = `url('${item.poster}')`;
    }
    if (tagEl) {
      tagEl.textContent = item.isSeries ? 'LK21 • Drama & Series Unggulan' : 'LK21 • Film Unggulan';
    }
    if (titleEl) {
      titleEl.textContent = item.title || 'Judul Film';
    }
    if (descEl) {
      const genreStr = (item.genres || []).map(g => g.name).slice(0, 4).join(' • ');
      const meta = [item.year, item.quality, item.voteAverage ? `★ ${item.voteAverage}` : '', genreStr].filter(Boolean).join('  |  ');
      descEl.textContent = meta || 'Tonton film dan serial subtitle Indonesia.';
    }

    if (this.billboardDotsEl) {
      this.billboardDotsEl.querySelectorAll('.billboard-dot').forEach((d, i) => {
        d.classList.toggle('active', i === idx);
      });
    }
  }

  nextBillboard() {
    this.showBillboardSlide(this.billboardIndex + 1);
  }

  prevBillboard() {
    this.showBillboardSlide(this.billboardIndex - 1);
  }

  pauseBillboard() {
    if (this.billboardTimer) {
      clearInterval(this.billboardTimer);
      this.billboardTimer = null;
    }
  }

  resumeBillboard() {
    this.pauseBillboard();
    if (this.billboardItems && this.billboardItems.length > 1 && !this.isDetailOpen && !this.isMediaGridActive) {
      this.billboardTimer = setInterval(() => this.nextBillboard(), 6500);
    }
  }

  renderMultiRows(sections) {
    if (!this.dynamicContainer) return;
    this.isMediaGridActive = false;
    this.dynamicContainer.innerHTML = '';

    const valid = (sections || []).filter(s => s && Array.isArray(s.items) && s.items.length > 0);
    if (valid.length === 0) {
      this.dynamicContainer.innerHTML = `
        <div class="web-empty-state">
          <h3>Tidak Ada Konten Ditemukan</h3>
          <p>Silakan muat ulang atau periksa koneksi internet Anda.</p>
        </div>
      `;
      return;
    }

    valid.forEach(sec => this.appendRowSection(sec));
  }

  appendRowSection(sec) {
    if (!this.dynamicContainer || !sec.items || sec.items.length === 0) return;

    const rowSection = document.createElement('div');
    rowSection.className = 'netflix-row-section';

    const headerEl = document.createElement('div');
    headerEl.className = 'netflix-row-header';

    const titleWrap = document.createElement('div');
    titleWrap.className = 'netflix-row-title-wrap';

    const heading = document.createElement('h2');
    heading.className = 'netflix-row-heading netflix-row-title';
    heading.textContent = sec.title;
    titleWrap.appendChild(heading);

    const exploreLink = document.createElement('span');
    exploreLink.className = 'netflix-row-explore';
    if (sec.isContinueWatching) {
      exploreLink.textContent = `${sec.items.length} Judul`;
    } else {
      exploreLink.textContent = 'Jelajahi Semua ›';
      exploreLink.addEventListener('click', () => {
        if (sec.gridType) {
          this.switchSubTab(sec.gridType);
        } else {
          this.renderMediaGrid(sec.items, sec.title, 'movies', false);
        }
      });
    }
    titleWrap.appendChild(exploreLink);
    headerEl.appendChild(titleWrap);
    rowSection.appendChild(headerEl);

    const sliderWrap = document.createElement('div');
    sliderWrap.className = 'netflix-slider-wrap';

    const track = document.createElement('div');
    track.className = 'netflix-slider-track';

    sec.items.forEach(item => {
      if (sec.isContinueWatching) {
        track.appendChild(this.createContinueWatchingCard(item));
      } else {
        const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined);
        track.appendChild(this.createMediaCard(item, isSeries));
      }
    });

    const btnLeft = document.createElement('button');
    btnLeft.className = 'netflix-slider-arrow left hidden';
    btnLeft.setAttribute('aria-label', `Geser ${sec.title} ke kiri`);
    btnLeft.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M15.41 7.41L14 6l-6 6 6 6 1.41-1.41L10.83 12z"/></svg>';

    const btnRight = document.createElement('button');
    btnRight.className = 'netflix-slider-arrow right';
    btnRight.setAttribute('aria-label', `Geser ${sec.title} ke kanan`);
    btnRight.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M10 6L8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z"/></svg>';

    btnLeft.addEventListener('click', () => track.scrollBy({ left: -720, behavior: 'smooth' }));
    btnRight.addEventListener('click', () => track.scrollBy({ left: 720, behavior: 'smooth' }));

    const updateArrows = () => {
      btnLeft.classList.toggle('hidden', track.scrollLeft <= 10);
      const isEnd = track.scrollLeft + track.clientWidth >= track.scrollWidth - 15;
      btnRight.classList.toggle('hidden', isEnd);
    };
    track.addEventListener('scroll', updateArrows, { passive: true });
    setTimeout(updateArrows, 150);

    sliderWrap.appendChild(btnLeft);
    sliderWrap.appendChild(track);
    sliderWrap.appendChild(btnRight);
    rowSection.appendChild(sliderWrap);

    this.dynamicContainer.appendChild(rowSection);
  }

  renderLoading(message = 'Memuat konten LK21...') {
    if (!this.dynamicContainer) return;
    this.dynamicContainer.innerHTML = `
      <div class="web-loading-spinner">
        <div class="yt-spinner"></div>
        <span>${this.escapeHtml(message)}</span>
      </div>
    `;
  }

  renderError(message, retryCallback) {
    if (!this.dynamicContainer) return;
    this.dynamicContainer.innerHTML = `
      <div class="web-empty-state">
        <div class="empty-icon">⚠️</div>
        <h3>Gagal Memuat Konten LK21</h3>
        <p>${this.escapeHtml(message)}</p>
        <button id="btnLk21Retry" class="btn-primary" style="margin-top: 16px;">Coba Lagi</button>
      </div>
    `;
    const btnRetry = document.getElementById('btnLk21Retry');
    if (btnRetry && typeof retryCallback === 'function') {
      btnRetry.addEventListener('click', retryCallback);
    }
  }

  renderMediaGrid(items, sectionTitle = '', gridType = 'movies', hasMore = true) {
    if (!this.dynamicContainer) return;
    this.isMediaGridActive = true;
    this.gridCategoryType = gridType;
    this.gridPage = 1;
    this.gridHasMore = hasMore;
    this.gridIsLoadingMore = false;

    if (!items || items.length === 0) {
      this.dynamicContainer.innerHTML = `
        <div class="web-empty-state">
          <h3>Tidak Ada Konten Ditemukan</h3>
          <p>Coba kata kunci pencarian lain atau pilih kategori berbeda.</p>
        </div>
      `;
      return;
    }

    const gridWrapper = document.createElement('div');
    gridWrapper.className = 'netflix-row-section idlix-full-grid-section';

    const headerEl = document.createElement('div');
    headerEl.className = 'netflix-row-header';
    headerEl.style.display = 'flex';
    headerEl.style.alignItems = 'center';
    headerEl.style.justifyContent = 'space-between';
    headerEl.style.marginBottom = '16px';

    const leftWrap = document.createElement('div');
    leftWrap.style.display = 'flex';
    leftWrap.style.alignItems = 'center';
    leftWrap.style.gap = '14px';

    const backBtn = document.createElement('button');
    backBtn.className = 'btn-secondary';
    backBtn.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/></svg> <span>Kembali</span>';
    backBtn.onclick = () => {
      this.isMediaGridActive = false;
      this.currentGenre = '';
      if (this.genreSelect) this.genreSelect.value = '';
      this.searchQuery = '';
      this.switchSubTab('all');
    };
    leftWrap.appendChild(backBtn);

    if (sectionTitle) {
      const titleEl = document.createElement('h2');
      titleEl.className = 'netflix-row-heading netflix-row-title';
      titleEl.textContent = sectionTitle;
      leftWrap.appendChild(titleEl);
    }
    headerEl.appendChild(leftWrap);
    gridWrapper.appendChild(headerEl);

    const cardGrid = document.createElement('div');
    cardGrid.id = 'lk21MediaCardGrid';
    cardGrid.className = 'idlix-media-grid netflix-card-grid';

    items.forEach(item => {
      const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined || item.type === 'series');
      cardGrid.appendChild(this.createMediaCard(item, isSeries));
    });

    gridWrapper.appendChild(cardGrid);

    const loaderEl = document.createElement('div');
    loaderEl.id = 'lk21InfiniteLoader';
    loaderEl.className = 'infinite-scroll-trigger hidden';
    loaderEl.innerHTML = '<div class="infinite-spinner"></div><span>Memuat judul berikutnya...</span>';
    gridWrapper.appendChild(loaderEl);

    this.dynamicContainer.innerHTML = '';
    this.dynamicContainer.appendChild(gridWrapper);

    this.setupMediaGridInfiniteScroll();
  }

  setupMediaGridInfiniteScroll() {
    if (this._mediaGridScrollBound) return;
    this._mediaGridScrollBound = true;

    const scrollContainer = this.section || document.getElementById('appMainViewport');
    if (!scrollContainer) return;

    scrollContainer.addEventListener('scroll', async () => {
      if (this.library?.activeFilmSource !== 'lk21') return;
      if (!this.isMediaGridActive || this.gridIsLoadingMore || !this.gridHasMore) return;

      const distanceFromBottom = scrollContainer.scrollHeight - scrollContainer.scrollTop - scrollContainer.clientHeight;
      if (distanceFromBottom <= 350) {
        await this.loadMoreMediaGrid();
      }
    });
  }

  async loadMoreMediaGrid() {
    if (this.gridIsLoadingMore || !this.gridHasMore || this.gridCategoryType === 'search') return;
    this.gridIsLoadingMore = true;

    const loaderEl = document.getElementById('lk21InfiniteLoader');
    if (loaderEl) loaderEl.classList.remove('hidden');

    try {
      const nextPage = this.gridPage + 1;
      let res = null;
      if (this.gridCategoryType === 'series') {
        res = await window.electronAPI.lk21GetSeries({ page: nextPage, genre: this.currentGenre || '' });
      } else if (this.gridCategoryType === 'trending') {
        res = await window.electronAPI.lk21GetTrending({ page: nextPage });
      } else {
        res = await window.electronAPI.lk21GetMovies({ page: nextPage, genre: this.currentGenre || '' });
      }

      const newItems = res?.data || [];
      if (newItems.length > 0) {
        this.gridPage = nextPage;
        this.gridHasMore = Boolean(res?.hasMore);
        const cardGrid = document.getElementById('lk21MediaCardGrid');
        if (cardGrid) {
          newItems.forEach(item => {
            const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined);
            cardGrid.appendChild(this.createMediaCard(item, isSeries));
          });
        }
      } else {
        this.gridHasMore = false;
      }
    } catch (err) {
      console.warn('Gagal memuat halaman LK21 berikutnya:', err);
      this.gridHasMore = false;
    } finally {
      this.gridIsLoadingMore = false;
      if (loaderEl && this.gridHasMore) {
        loaderEl.classList.add('hidden');
      } else if (loaderEl && !this.gridHasMore) {
        loaderEl.innerHTML = '<span style="color:var(--text-muted);">Semua judul telah dimuat</span>';
      }
    }
  }

  createMediaCard(item, isSeries) {
    const card = document.createElement('div');
    card.className = 'idlix-card netflix-card netflix-popout-card';
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', `${item.title} (${isSeries ? 'Serial TV' : 'Film'})`);

    const posterUrl = item.poster || item.posterPath || 'styles/placeholder-poster.png';
    const ratingNum = item.voteAverage ? parseFloat(item.voteAverage).toFixed(1) : '-';
    const rating = item.voteAverage ? `★ ${ratingNum}` : '★ -';
    const matchPct = item.voteAverage ? Math.min(99, Math.round(parseFloat(item.voteAverage) * 10 + 10)) : 90;
    const quality = item.quality || 'HD';
    const year = item.year || (item.releaseDate || item.firstAirDate || '').slice(0, 4);
    const metaText = isSeries
      ? `${year ? year + ' • ' : ''}${item.numberOfSeasons ? 'S.' + item.numberOfSeasons : 'Series'}`
      : `${year ? year + ' • ' : ''}${item.runtimeText || 'Film'}`;
    const epBadge = isSeries && item.episodeCount ? `<div class="idlix-badge-ep">Ep ${item.episodeCount}</div>` : '';
    const isBookmarked = this.bookmarks.has(String(item.slug || item.id));

    let genresText = '';
    if (Array.isArray(item.genres) && item.genres.length > 0) {
      genresText = item.genres.map(g => g.name || g).slice(0, 3).join(' <span class="popout-dot">•</span> ');
    }

    card.innerHTML = `
      <div class="idlix-poster-wrap">
        <img src="${this.escapeHtml(posterUrl)}" alt="${this.escapeHtml(item.title)}" class="idlix-poster-img" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
        <div class="idlix-badge-rating">${rating}</div>
        <div class="idlix-badge-quality">${this.escapeHtml(quality)}</div>
        <span class="film-source-badge is-lk21">LK21</span>
        ${epBadge}
        <div class="idlix-poster-hover-overlay">
          <div class="idlix-hover-play-icon">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
      </div>
      <div class="idlix-card-info">
        <h4 class="idlix-card-title card-title-text" title="${this.escapeHtml(item.title)}">${this.escapeHtml(item.title)}</h4>
        <div class="idlix-card-meta">
          <span>${this.escapeHtml(metaText)}</span>
        </div>
      </div>
      <div class="netflix-card-popout-panel">
        <div class="popout-actions-row">
          <div class="popout-actions-left">
            <button class="btn-popout-play" title="Putar Sekarang" aria-label="Putar sekarang">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            </button>
            <button class="btn-popout-action btn-popout-bookmark ${isBookmarked ? 'bookmarked' : ''}" title="${isBookmarked ? 'Hapus dari Daftar Saya' : 'Tambah ke Daftar Saya'}" aria-label="Daftar Saya">
              ${isBookmarked
                ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/></svg>'
                : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/></svg>'
              }
            </button>
          </div>
          <button class="btn-popout-action btn-popout-info" title="Detail & Info Lengkap" aria-label="Detail dan info lengkap">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M7.41 8.59L12 13.17l4.59-4.58L18 10l-6 6-6-6 1.41-1.41z"/></svg>
          </button>
        </div>
        <h4 class="popout-title" title="${this.escapeHtml(item.title)}">${this.escapeHtml(item.title)}</h4>
        <div class="popout-meta-row">
          <span class="popout-match">${matchPct}% Cocok</span>
          <span class="popout-badge">LK21</span>
          <span class="popout-year">${this.escapeHtml(metaText)}</span>
        </div>
        ${genresText ? `<div class="popout-genres-row">${genresText}</div>` : ''}
      </div>
    `;

    card.querySelector('.btn-popout-play')?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (isSeries) {
        this.openDetail(item);
      } else {
        this.playContent(item);
      }
    });

    const btnBookmark = card.querySelector('.btn-popout-bookmark');
    btnBookmark?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggleBookmark(item, btnBookmark);
    });

    card.querySelector('.btn-popout-info')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.openDetail(item);
    });

    card.addEventListener('click', () => this.openDetail(item));
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.openDetail(item);
    });

    return card;
  }

  createContinueWatchingCard(hist) {
    const card = document.createElement('div');
    card.className = 'idlix-card netflix-card continue-watching-card';
    card.setAttribute('tabindex', '0');
    card.setAttribute('role', 'button');
    const title = hist.animeTitle || 'Film/Serial';
    const epTitle = hist.lastEpisodeTitle || '';
    card.setAttribute('aria-label', `Lanjutkan ${title} - ${epTitle}`);

    const cur = hist.currentTime || 0;
    const dur = hist.duration || 0;
    const progressPercent = dur > 0 ? Math.min(100, Math.round((cur / dur) * 100)) : 0;
    const remainingSec = Math.max(0, dur - cur);
    const remainingText = remainingSec > 0
      ? (remainingSec >= 3600
        ? `Sisa ${Math.floor(remainingSec / 3600)}j ${Math.floor((remainingSec % 3600) / 60)}m`
        : `Sisa ${Math.floor(remainingSec / 60)} mnt`)
      : `${progressPercent}% ditonton`;

    const posterUrl = hist.poster || hist.mediaObj?.poster || 'styles/placeholder-poster.png';

    card.innerHTML = `
      <button class="btn-remove-continue" title="Hapus dari Lanjutkan Menonton" aria-label="Hapus">&times;</button>
      <div class="idlix-poster-wrap">
        <img src="${this.escapeHtml(posterUrl)}" alt="${this.escapeHtml(title)}" class="idlix-poster-img" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
        <div class="idlix-badge-rating">▶ Lanjutkan</div>
        <span class="film-source-badge is-lk21">LK21</span>
        <div class="card-progress-bar-bg">
          <div class="card-progress-bar-fill" style="width: ${progressPercent}%;"></div>
        </div>
        <div class="idlix-poster-hover-overlay">
          <div class="idlix-hover-play-icon">
            <svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
        </div>
      </div>
      <div class="idlix-card-info">
        <h4 class="idlix-card-title card-title-text" title="${this.escapeHtml(title)}">${this.escapeHtml(title)}</h4>
        <div class="idlix-card-meta">
          <span class="continue-ep-title">${this.escapeHtml(epTitle)}</span>
          <span class="continue-remaining">${remainingText}</span>
        </div>
      </div>
    `;

    card.querySelector('.btn-remove-continue')?.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (hist.animeSlug && window.electronAPI?.deleteOnlineProgress) {
        await window.electronAPI.deleteOnlineProgress(hist.animeSlug);
        this.loadCatalog(this.currentSubTab);
      }
    });

    card.addEventListener('click', (e) => {
      if (e.target.closest('.btn-remove-continue')) return;
      this.resumePlayback(hist);
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.resumePlayback(hist);
    });

    return card;
  }

  async resumePlayback(hist) {
    if (!hist) return;
    const isSeries = Boolean(hist.episodeObj || hist.seasonNumber || hist.mediaObj?.isSeries);
    const startTime = hist.currentTime || 0;
    if (isSeries && hist.mediaObj && hist.episodeObj) {
      this.activeSeasonNumber = hist.seasonNumber || hist.episodeObj.seasonNumber || 1;
      await this.playEpisode(hist.episodeObj, hist.mediaObj, startTime);
    } else if (hist.mediaObj) {
      await this.playContent(hist.mediaObj, startTime);
    }
  }

  toggleBookmark(item, btnEl = null) {
    const idStr = String(item.slug || item.id);
    if (this.bookmarks.has(idStr)) {
      this.bookmarks.delete(idStr);
    } else {
      this.bookmarks.add(idStr);
    }

    try {
      localStorage.setItem('vidplayer_lk21_bookmarks', JSON.stringify(Array.from(this.bookmarks)));
      let wl = [];
      try {
        wl = JSON.parse(localStorage.getItem('vidplayer_watchlist') || '[]');
        if (!Array.isArray(wl)) wl = [];
      } catch (e) { wl = []; }

      const wlId = `lk21:${idStr}`;
      if (this.bookmarks.has(idStr)) {
        if (!wl.some(w => String(w.id) === wlId)) {
          const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series');
          wl.unshift({
            id: wlId,
            slug: idStr,
            source: 'lk21',
            type: isSeries ? 'series' : 'movie',
            contentType: isSeries ? 'tv_series' : 'movie',
            title: item.title,
            poster: item.poster || item.posterPath || '',
            dateAdded: Date.now(),
            mediaObj: {
              id: idStr,
              slug: idStr,
              title: item.title,
              poster: item.poster || item.posterPath || '',
              contentType: isSeries ? 'tv_series' : 'movie',
              isSeries,
              voteAverage: item.voteAverage,
              releaseDate: item.releaseDate,
              genres: item.genres
            }
          });
        }
      } else {
        wl = wl.filter(w => String(w.id) !== wlId);
      }
      localStorage.setItem('vidplayer_watchlist', JSON.stringify(wl));
      if (this.library && typeof this.library.updateWishlistBadge === 'function') {
        this.library.updateWishlistBadge();
      }
    } catch (e) {}

    if (btnEl) {
      const isNow = this.bookmarks.has(idStr);
      btnEl.classList.toggle('bookmarked', isNow);
      const svg = btnEl.querySelector('svg');
      if (svg) {
        svg.innerHTML = isNow
          ? '<path d="M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z"/>'
          : '<path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>';
      }
    }
  }

  async openDetail(item) {
    if (!this.detailContainer) return;
    this.isDetailOpen = true;
    this.pauseBillboard();
    this.activeDetailContent = item;
    if (this.billboardEl) this.billboardEl.classList.add('hidden');
    if (this.dynamicContainer) this.dynamicContainer.classList.add('hidden');

    this.detailContainer.classList.remove('hidden');
    if (this.section) this.section.scrollTop = 0;

    const isSeriesGuess = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined);
    const slug = item.slug || item.id;

    this.detailContainer.innerHTML = `
      <div class="detail-loading-box">
        <div class="yt-spinner"></div>
        <span>Memuat detail ${this.escapeHtml(item.title || slug)} dari LK21...</span>
      </div>
    `;

    try {
      const detail = await window.electronAPI.lk21GetDetail(slug, isSeriesGuess ? 'tv_series' : 'movie');
      this.activeDetailContent = detail;
      this.renderDetailView(detail);
    } catch (err) {
      this.detailContainer.innerHTML = `
        <div class="detail-error-box">
          <button class="btn-close-detail" id="btnCloseLk21DetailErr">&times;</button>
          <h3>Gagal Memuat Detail</h3>
          <p>${this.escapeHtml(err.message)}</p>
        </div>
      `;
      document.getElementById('btnCloseLk21DetailErr')?.addEventListener('click', () => this.closeDetail());
    }
  }

  closeDetail() {
    this.isDetailOpen = false;
    if (this.detailContainer) {
      this.detailContainer.classList.add('hidden');
      this.detailContainer.innerHTML = '';
    }
    if (this.dynamicContainer) {
      this.dynamicContainer.classList.remove('hidden');
    }
    if (this.billboardEl && this.billboardItems.length > 0 && !this.searchQuery && !this.isMediaGridActive && !this.currentGenre) {
      this.billboardEl.classList.remove('hidden');
      this.resumeBillboard();
    }
    this.activeDetailContent = null;
  }

  renderDetailView(detail) {
    if (!this.detailContainer) return;

    const isSeries = Boolean(detail.isSeries);
    const posterUrl = detail.poster || 'styles/placeholder-poster.png';
    const rating = detail.voteAverage ? `★ ${parseFloat(detail.voteAverage).toFixed(1)}` : '★ -';
    const genres = (detail.genres || []).map(g => g.name).join(' • ');
    const countries = (detail.countries || []).join(', ');
    const metaLine = [detail.year, detail.quality, detail.runtimeText, rating, countries, genres].filter(Boolean).join('  |  ');
    const isBookmarked = this.bookmarks.has(String(detail.slug || detail.id));

    const castList = (detail.cast || []).slice(0, 8);
    const castHtml = castList.length > 0 ? `
      <div class="detail-cast-section">
        <h3 class="detail-subheading">Pemeran</h3>
        <div class="detail-cast-grid">
          ${castList.map(c => `
            <div class="cast-card">
              <div class="cast-name">${this.escapeHtml(c.name)}</div>
              <div class="cast-character">${this.escapeHtml(c.character || '')}</div>
            </div>
          `).join('')}
        </div>
      </div>
    ` : '';

    const servers = Array.isArray(detail.servers) && detail.servers.length > 0
      ? detail.servers
      : [
          { name: 'p2p', label: 'P2P' },
          { name: 'cast', label: 'CAST' },
          { name: 'hydrax', label: 'HYDRAX' }
        ];
    this.selectedDetailServer = servers.some(s => s.name === 'p2p') ? 'p2p' : servers[0].name;
    const serverControlsHtml = servers.length > 0 ? `
      <div class="lk21-server-selector">
        <span class="lk21-server-label">Server:</span>
        <select id="selectLk21DetailServer" class="sidebar-genre-select" aria-label="Pilih server pemutar">
          ${servers.map(s => `<option value="${this.escapeHtml(s.name)}" ${s.name === this.selectedDetailServer ? 'selected' : ''}>${this.escapeHtml(this.formatServerOptionLabel(s.name, s.label))}</option>`).join('')}
        </select>
      </div>
    ` : '';

    this.detailContainer.innerHTML = `
      <div class="detail-backdrop-header" style="background-image: url('${this.escapeHtml(posterUrl)}')">
        <div class="detail-backdrop-overlay"></div>
        <button class="btn-close-detail" id="btnCloseLk21Detail" title="Tutup Detail" aria-label="Tutup Detail">&times;</button>

        <div class="detail-hero-content">
          <div class="detail-poster-col">
            <img src="${this.escapeHtml(posterUrl)}" alt="${this.escapeHtml(detail.title)}" class="detail-poster-img" onerror="this.src='styles/placeholder-poster.png'">
          </div>
          <div class="detail-info-col">
            <div class="detail-badge-type">LK21 • ${isSeries ? 'SERIAL TV' : 'FILM'}</div>
            <h1 class="detail-title">${this.escapeHtml(detail.title)}</h1>
            <div class="detail-meta-line">${this.escapeHtml(metaLine)}</div>
            <p class="detail-synopsis">${this.escapeHtml(detail.overview || 'Sinopsis tidak tersedia.')}</p>

            <div class="detail-actions">
              ${!isSeries ? `
                <button id="btnLk21DetailPlayMovie" class="btn-netflix-play">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                  <span>Putar Film Sekarang</span>
                </button>
                ${serverControlsHtml}
              ` : `
                <button id="btnLk21DetailScrollEpisodes" class="btn-netflix-play">
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><path d="M4 6h16v2H4zm0 5h16v2H4zm0 5h16v2H4z"/></svg>
                  <span>Pilih Episode</span>
                </button>
              `}
              <button id="btnLk21DetailBookmark" class="btn-netflix-info ${isBookmarked ? 'bookmarked' : ''}" title="${isBookmarked ? 'Hapus dari Daftar Saya' : 'Tambah ke Daftar Saya'}">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor">
                  <path d="${isBookmarked ? 'M9 16.2L4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4L9 16.2z' : 'M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z'}"/>
                </svg>
                <span>${isBookmarked ? 'Tersimpan di Daftar' : 'Daftar Saya'}</span>
              </button>
              ${detail.trailerUrl ? `
                <a href="${this.escapeHtml(detail.trailerUrl)}" target="_blank" class="btn-netflix-info btn-trailer" title="Tonton Trailer di YouTube">
                  <span>Trailer</span>
                </a>
              ` : ''}
              <button id="btnLk21DetailOpenWeb" class="btn-netflix-info btn-open-web" title="Buka Halaman Sumber">
                <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M19 19H5V5h7V3H5c-1.11 0-2 .9-2 2v14c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z"/></svg>
                <span>Tonton di Web</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="detail-body-container">
        ${castHtml}

        ${isSeries ? `
          <div class="detail-episodes-section" id="lk21DetailEpisodesSection">
            <div class="episodes-header-bar">
              <h3 class="detail-subheading">Daftar Episode</h3>
              ${serverControlsHtml}
              <div class="season-pills-bar" id="lk21SeasonPillsBar"></div>
            </div>
            <div class="episodes-grid" id="lk21EpisodesGrid"></div>
          </div>
        ` : ''}
      </div>
    `;

    document.getElementById('btnCloseLk21Detail')?.addEventListener('click', () => this.closeDetail());

    const btnBookmark = document.getElementById('btnLk21DetailBookmark');
    btnBookmark?.addEventListener('click', () => {
      this.toggleBookmark(detail, btnBookmark);
      const isNow = this.bookmarks.has(String(detail.slug || detail.id));
      const span = btnBookmark.querySelector('span');
      if (span) span.textContent = isNow ? 'Tersimpan di Daftar' : 'Daftar Saya';
    });

    document.getElementById('btnLk21DetailOpenWeb')?.addEventListener('click', () => {
      if (detail.webUrl && window.electronAPI?.openExternal) {
        window.electronAPI.openExternal(detail.webUrl);
      }
    });

    const serverSelect = document.getElementById('selectLk21DetailServer');
    if (serverSelect) {
      serverSelect.addEventListener('change', () => {
        this.selectedDetailServer = serverSelect.value || 'p2p';
      });
    }

    if (!isSeries) {
      document.getElementById('btnLk21DetailPlayMovie')?.addEventListener('click', () => {
        const srv = serverSelect?.value || this.selectedDetailServer || 'p2p';
        this.playContent(detail, 0, srv);
      });
    } else {
      document.getElementById('btnLk21DetailScrollEpisodes')?.addEventListener('click', () => {
        document.getElementById('lk21DetailEpisodesSection')?.scrollIntoView({ behavior: 'smooth' });
      });
      this.renderSeasonPills(detail);
    }
  }

  formatServerOptionLabel(name, label) {
    const cleanName = String(name || '').toLowerCase();
    const display = label || cleanName.toUpperCase() || 'SERVER';
    if (cleanName === 'p2p') return `${display} • 360p/480p (Cepat)`;
    if (cleanName === 'cast') return `${display} • HD s/d 1080p (Captcha)`;
    if (cleanName === 'hydrax') return `${display} • HD 480p–1080p`;
    return display;
  }

  renderSeasonPills(seriesDetail) {
    const pillsBar = document.getElementById('lk21SeasonPillsBar');
    const episodesGrid = document.getElementById('lk21EpisodesGrid');
    if (!pillsBar || !episodesGrid) return;

    const seasons = seriesDetail.seasons || [];
    if (seasons.length === 0) {
      episodesGrid.innerHTML = '<div class="empty-text">Episode belum tersedia untuk serial ini.</div>';
      return;
    }

    pillsBar.innerHTML = '';
    seasons.forEach((season, idx) => {
      const btn = document.createElement('button');
      btn.className = `season-pill-btn ${idx === 0 ? 'active' : ''}`;
      btn.textContent = season.name || `Season ${season.seasonNumber || idx + 1}`;
      btn.addEventListener('click', () => {
        pillsBar.querySelectorAll('.season-pill-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeSeasonNumber = season.seasonNumber || idx + 1;
        this.renderSeasonEpisodes(seriesDetail, this.activeSeasonNumber);
      });
      pillsBar.appendChild(btn);
    });

    this.activeSeasonNumber = seasons[0].seasonNumber || 1;
    this.renderSeasonEpisodes(seriesDetail, this.activeSeasonNumber);
  }

  renderSeasonEpisodes(seriesDetail, seasonNumber) {
    const episodesGrid = document.getElementById('lk21EpisodesGrid');
    if (!episodesGrid) return;

    const episodes = seriesDetail.episodesBySeason?.[seasonNumber] || [];
    if (episodes.length === 0) {
      episodesGrid.innerHTML = '<div class="empty-text">Belum ada episode di season ini.</div>';
      return;
    }

    episodesGrid.innerHTML = '';
    episodes.forEach(ep => {
      const epCard = document.createElement('div');
      epCard.className = 'episode-card';
      epCard.setAttribute('tabindex', '0');
      epCard.setAttribute('role', 'button');
      epCard.setAttribute('aria-label', `Putar Episode ${ep.episodeNumber}`);

      epCard.innerHTML = `
        <div class="episode-thumbnail-wrapper">
          <img src="${this.escapeHtml(seriesDetail.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(ep.name)}" class="episode-thumbnail-img" loading="lazy">
          <div class="episode-play-icon">
            <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
          <span class="episode-num-badge">Eps ${ep.episodeNumber}</span>
        </div>
        <div class="episode-card-body">
          <h4 class="episode-card-title">${this.escapeHtml(ep.name)}</h4>
          <p class="episode-card-overview">Season ${seasonNumber} • Episode ${ep.episodeNumber} (LK21)</p>
        </div>
      `;

      epCard.addEventListener('click', () => {
        const srv = document.getElementById('selectLk21DetailServer')?.value || this.selectedDetailServer || 'p2p';
        this.playEpisode(ep, seriesDetail, 0, srv);
      });
      epCard.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const srv = document.getElementById('selectLk21DetailServer')?.value || this.selectedDetailServer || 'p2p';
          this.playEpisode(ep, seriesDetail, 0, srv);
        }
      });

      episodesGrid.appendChild(epCard);
    });
  }

  async playContent(item, startTime = 0, preferredServer = 'p2p') {
    const slug = item?.slug || item?.id;
    if (!slug) return;
    const yearStr = item.year || (item.releaseDate || '').slice(0, 4) || 'Film';
    const mediaTitle = `${item.title} (${yearStr})`;
    await this.startStreamPlayback(slug, 'movie', mediaTitle, item, null, startTime, preferredServer);
  }

  async playEpisode(episode, series, startTime = 0, preferredServer = 'p2p') {
    const slug = episode?.slug || episode?.id;
    if (!slug) return;
    const seriesTitle = series?.title || 'Serial TV';
    const seasonNum = this.activeSeasonNumber || episode.seasonNumber || 1;
    const mediaTitle = `${seriesTitle} - S${seasonNum}E${episode.episodeNumber}`;
    await this.startStreamPlayback(slug, 'tv_series', mediaTitle, series, episode, startTime, preferredServer);
  }

  buildProxiedStreamUrl(streamResult) {
    if (!streamResult || !streamResult.streamUrl) return '';
    if (streamResult.isHls === false && !streamResult.streamUrl.includes('.m3u8')) {
      return streamResult.streamUrl;
    }
    const ref = encodeURIComponent(streamResult.referer || 'https://playcdn.de/');
    const org = encodeURIComponent(streamResult.origin || 'https://playcdn.de');
    return `http://127.0.0.1:${this.serverPort}/lk21-hls/playlist.m3u8?url=${encodeURIComponent(streamResult.streamUrl)}&ref=${ref}&org=${org}`;
  }

  async startStreamPlayback(slug, contentType, title, mediaObj, episodeObj = null, startTime = 0, preferredServer = 'p2p') {
    const playbackSeq = (this.activePlaybackSeq = (this.activePlaybackSeq || 0) + 1);
    const isCancelled = () => this.activePlaybackSeq !== playbackSeq;

    if (this.library) {
      this.library.showPlayerView();
    }

    window.dispatchEvent(new CustomEvent('player:loading', {
      detail: {
        isLoading: true,
        message: `Menghubungkan stream LK21: ${title}...`
      }
    }));

    try {
      let streamResult = await window.electronAPI.lk21ResolveStream(slug, {
        contentType,
        preferredServer
      });

      if (isCancelled()) return;

      if (streamResult?.error && streamResult.code === 'LK21_VERIFICATION_REQUIRED') {
        window.dispatchEvent(new CustomEvent('player:loading', {
          detail: {
            isLoading: true,
            message: 'Selesaikan verifikasi CAPTCHA & klik Play pada jendela yang muncul...'
          }
        }));

        const verifyRes = await window.electronAPI.lk21OpenVerification(
          streamResult.targetUrl || streamResult.webUrl,
          {
            pageReferer: streamResult.embedOrigin ? `${streamResult.embedOrigin}/` : (streamResult.webUrl || ''),
            embedOrigin: streamResult.embedOrigin || 'https://videonode.de',
            embedParent: streamResult.embedParent || '',
            serverName: streamResult.serverName || preferredServer
          }
        );

        if (isCancelled()) return;

        if (verifyRes?.verified && verifyRes.streamUrl) {
          streamResult = {
            streamUrl: verifyRes.streamUrl,
            referer: verifyRes.referer,
            origin: verifyRes.origin,
            isHls: verifyRes.isHls,
            server: streamResult.serverName || preferredServer,
            availableQualities: Array.isArray(verifyRes.availableQualities) ? verifyRes.availableQualities : [],
            servers: streamResult.servers || [],
            webUrl: streamResult.webUrl
          };
        } else if (verifyRes?.verified) {
          streamResult = await window.electronAPI.lk21ResolveStream(slug, {
            contentType,
            preferredServer
          });
          if (isCancelled()) return;
        } else {
          throw new Error(streamResult.message || 'Verifikasi dibatalkan atau stream tidak ditemukan.');
        }
      }

      if (!streamResult || streamResult.error || (!streamResult.streamUrl && !streamResult.rawEmbedUrl)) {
        throw new Error(streamResult?.message || 'Tautan streaming LK21 tidak tersedia.');
      }

      const activeServerName = (streamResult.server || preferredServer || 'p2p').toLowerCase();
      const rawServers = Array.isArray(streamResult.servers) && streamResult.servers.length > 0
        ? streamResult.servers
        : [
            { name: 'p2p', label: 'P2P' },
            { name: 'cast', label: 'CAST' },
            { name: 'hydrax', label: 'HYDRAX' }
          ];
      const availableServers = rawServers.map(s => ({
        id: s.name,
        name: this.formatServerOptionLabel(s.name, s.label),
        serverName: s.name,
        source: 'lk21',
        slug,
        contentType,
        title,
        mediaObj,
        episodeObj,
        isDefault: s.name === activeServerName
      }));
      const activeServerLabel = availableServers.find(s => s.isDefault)?.name || this.formatServerOptionLabel(activeServerName);

      this.currentPlaying = {
        mediaObj,
        episodeObj,
        title,
        contentType,
        slug,
        estDuration: 0
      };

      if (streamResult.isIframe || streamResult.streamType === 'iframe') {
        const rawEmbed = streamResult.rawEmbedUrl || streamResult.streamUrl;
        const localEmbedUrl = `http://127.0.0.1:${this.serverPort}/lk21-embed?url=${encodeURIComponent(rawEmbed)}`;
        await this.player.loadRemoteStream(localEmbedUrl, {
          title,
          streamType: 'iframe',
          embedUrl: localEmbedUrl,
          isHls: false,
          startTime: startTime || 0,
          source: 'lk21',
          contentType,
          slug,
          availableServers,
          currentServer: activeServerLabel
        });
      } else {
        const proxyUrl = this.buildProxiedStreamUrl(streamResult);
        const mappedQualities = Array.isArray(streamResult.availableQualities)
          ? streamResult.availableQualities.map(q => ({
              ...q,
              streamUrl: this.buildProxiedStreamUrl({
                streamUrl: q.streamUrl,
                referer: streamResult.referer,
                origin: streamResult.origin,
                isHls: q.streamType === 'hls'
              })
            }))
          : [];

        await this.player.loadRemoteStream(proxyUrl, {
          title,
          isHls: streamResult.isHls !== false,
          startTime: startTime || 0,
          source: 'lk21',
          contentType,
          slug,
          availableQualities: mappedQualities,
          currentQuality: mappedQualities.find(q => q.isDefault)?.quality || streamResult.quality || 'Auto',
          availableServers,
          currentServer: activeServerLabel
        });
      }

      if (window.controlsManager && typeof window.controlsManager.showControls === 'function') {
        window.controlsManager.showControls();
      }

      this.saveHistoryProgress(mediaObj, episodeObj, title, startTime, 0);
      return true;
    } catch (err) {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
      console.error('[LK21] Playback error:', err);
      const baseWeb = (contentType === 'tv_series' || episodeObj) ? 'https://tv1.nontondrama.vip' : 'https://tv13.lk21official.cc';
      window.dispatchEvent(new CustomEvent('player:error', {
        detail: {
          message: `Gagal memutar streaming LK21: ${err.message}`,
          codeName: 'LK21_STREAM_ERROR',
          webUrl: mediaObj?.webUrl || `${baseWeb}/${slug}`
        }
      }));
      return false;
    }
  }

  onTabActivated() {
    const searchInput = document.getElementById('inputSearchAnime');
    if (searchInput) {
      searchInput.placeholder = 'Cari Film & Serial TV LK21 (cth: Batman, Clayface)...';
      searchInput.value = this.searchQuery || '';
    }
    this.resumeBillboard();
    if (!this.searchQuery && !this.currentGenre && (!this.detailContainer || this.detailContainer.classList.contains('hidden'))) {
      if (this.currentRenderedSubTab !== this.currentSubTab || !this._catalogInitialized) {
        this.loadCatalog(this.currentSubTab);
      }
    } else {
      this.loadGenreOptions();
    }
  }

  onTabDeactivated() {
    const searchInput = document.getElementById('inputSearchAnime');
    if (searchInput) {
      searchInput.placeholder = 'Cari video lokal, anime, donghua, film, series, komik...';
    }
    this.pauseBillboard();
  }

  saveHistoryProgress(mediaObj, episodeObj, displayTitle, currentTime = 0, duration = 0) {
    if (!window.electronAPI?.saveOnlineProgress || !mediaObj) return;
    const isSeries = Boolean(episodeObj || mediaObj.isSeries);
    const seasonNum = this.activeSeasonNumber || episodeObj?.seasonNumber || 1;
    const mediaSlug = mediaObj.slug || mediaObj.id;
    const historySlug = `lk21:${mediaSlug}`;
    const title = mediaObj.title || displayTitle;
    const episodeTitle = episodeObj ? `S${seasonNum} Ep ${episodeObj.episodeNumber}` : 'Film';
    const streamUrl = `lk21://${episodeObj ? episodeObj.slug : mediaSlug}`;
    const poster = mediaObj.poster || mediaObj.posterPath || '';
    const finalDur = duration > 0 ? duration : 5400;

    const extra = {
      source: 'lk21',
      mediaObj: {
        id: mediaSlug,
        slug: mediaSlug,
        title: mediaObj.title,
        poster,
        contentType: isSeries ? 'tv_series' : 'movie',
        isSeries,
        voteAverage: mediaObj.voteAverage,
        year: mediaObj.year,
        releaseDate: mediaObj.releaseDate,
        numberOfSeasons: mediaObj.numberOfSeasons
      },
      episodeObj: episodeObj ? {
        id: episodeObj.slug || episodeObj.id,
        slug: episodeObj.slug || episodeObj.id,
        episodeNumber: episodeObj.episodeNumber,
        seasonNumber: seasonNum,
        name: episodeObj.name
      } : null,
      seasonNumber: seasonNum
    };

    window.electronAPI.saveOnlineProgress(
      historySlug,
      title,
      episodeTitle,
      streamUrl,
      currentTime,
      finalDur,
      poster,
      extra
    ).catch(() => {});
  }
}

window.initLk21 = function(player, library) {
  const manager = new Lk21Manager();
  window.lk21Manager = manager;
  manager.init(player, library);
};
