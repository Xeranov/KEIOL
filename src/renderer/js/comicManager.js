/**
 * Comic Library & Webtoon Reader Manager
 * Mengelola antarmuka perpustakaan komik, fitur rahasia Komiktap 18+ (10x klik easter egg),
 * detail komik, bookmark, pelacakan riwayat membaca, dan infinite scroll reader
 * dengan memory virtualization windowing 2 episode.
 */

class ComicManager {
  constructor() {
    this.api = window.electronAPI;
    this.currentSource = "bacakomik"; // 'bacakomik' | 'komiktap'
    this.currentTypeFilter = ""; // '' | 'manga' | 'manhwa' | 'manhua'

    // Data cache
    this.popularComics = [];
    this.latestComics = [];
    this.currentDetailComic = null;

    // Reader state
    this.isReaderActive = false;
    this.currentReadingComic = null; // { title, slug, url, poster, source }
    this.activeChapters = []; // [ { num, url, title, totalPages, el, separatorEl } ]
    this.loadedChapterUrls = new Set();
    this.isLoadingNextChapter = false;
    this.isLoadingPrevChapter = false;
    this.hudHideTimer = null;
    this.widthModes = [
      "width-compact",
      "width-standard",
      "width-wide",
      "width-full",
    ];
    this.widthLabels = [
      "Ringkas (720px)",
      "Standar (900px)",
      "Lebar (1140px)",
      "Layar Penuh",
    ];
    this.currentWidthIndex = 1; // standard by default

    // Easter egg state
    this.comicTabClickCount = 0;
    this.comicTabClickTimer = null;

    // Observer untuk tracking halaman aktif
    this.pageIntersectionObserver = null;
    this.activePageTracker = { chapterNum: "", pageIndex: 1, totalPages: 1 };
  }

  async init() {
    this.bindDOMElements();
    this.bindEvents();
    this.onTabDeactivated();
    this.renderContinueReadingShelf();
  }

  bindDOMElements() {
    // Nav & Section
    this.tabComic = document.getElementById("tabComic");
    this.comicSection = document.getElementById("comicSection");
    this.comicHeaderTitle = document.getElementById("comicHeaderTitle");
    this.comicHeaderSubtitle = document.getElementById("comicHeaderSubtitle");
    this.tabSourceBacaKomik = document.getElementById("tabSourceBacaKomik");
    this.tabSourceKomiktap = document.getElementById("tabSourceKomiktap");

    // Filters & Search
    this.comicTypeFilterPills = document.getElementById("comicTypeFilterPills");
    this.comicSearchBox18 = document.getElementById("comicSearchBox18");
    this.inputComicSearch18 = document.getElementById("inputComicSearch18");

    // Shelves & Containers
    this.comicLoadingSpinner = document.getElementById("comicLoadingSpinner");
    this.shelfContinueReading = document.getElementById("shelfContinueReading");
    this.comicContinueCount = document.getElementById("comicContinueCount");
    this.comicContinueGrid = document.getElementById("comicContinueGrid");

    this.shelfPopularComic = document.getElementById("shelfPopularComic");
    this.comicSliderPopular = document.getElementById("comicSliderPopular");
    this.btnSlideComicPopLeft = document.getElementById("btnSlideComicPopLeft");
    this.btnSlideComicPopRight = document.getElementById(
      "btnSlideComicPopRight",
    );

    this.shelfLatestComic = document.getElementById("shelfLatestComic");
    this.comicLatestTitle = document.getElementById("comicLatestTitle");
    this.comicLatestBadge = document.getElementById("comicLatestBadge");
    this.comicGridLatest = document.getElementById("comicGridLatest");

    // Detail Modal
    this.comicDetailModalOverlay = document.getElementById(
      "comicDetailModalOverlay",
    );
    this.btnComicDetailClose = document.getElementById("btnComicDetailClose");
    this.comicDetailPoster = document.getElementById("comicDetailPoster");
    this.comicDetailTitle = document.getElementById("comicDetailTitle");
    this.comicDetailBadges = document.getElementById("comicDetailBadges");
    this.comicDetailSynopsis = document.getElementById("comicDetailSynopsis");
    this.btnComicStartRead = document.getElementById("btnComicStartRead");
    this.labelComicReadBtn = document.getElementById("labelComicReadBtn");
    this.comicChaptersCountLabel = document.getElementById(
      "comicChaptersCountLabel",
    );
    this.inputFilterChapters = document.getElementById("inputFilterChapters");
    this.comicChaptersGrid = document.getElementById("comicChaptersGrid");

    // Age Verification Modal
    this.comicAgeModalOverlay = document.getElementById("comicAgeModalOverlay");
    this.checkAgeConfirm = document.getElementById("checkAgeConfirm");
    this.btnAgeCancel = document.getElementById("btnAgeCancel");
    this.btnAgeConfirm = document.getElementById("btnAgeConfirm");

    // Webtoon Reader View
    this.comicReaderView = document.getElementById("comicReaderView");
    this.comicReaderProgressFill = document.getElementById(
      "comicReaderProgressFill",
    );
    this.comicReaderHud = document.getElementById("comicReaderHud");
    this.btnComicReaderBack = document.getElementById("btnComicReaderBack");
    this.comicReaderHudTitle = document.getElementById("comicReaderHudTitle");
    this.comicReaderHudChapter = document.getElementById(
      "comicReaderHudChapter",
    );
    this.comicReaderChapterSelect = document.getElementById(
      "comicReaderChapterSelect",
    );
    this.btnComicReaderWidth = document.getElementById("btnComicReaderWidth");
    this.labelComicWidth = document.getElementById("labelComicWidth");
    this.btnComicReaderFullscreen = document.getElementById(
      "btnComicReaderFullscreen",
    );

    this.comicReaderCanvas = document.getElementById("comicReaderCanvas");
    this.comicPrevLoaderBar = document.getElementById("comicPrevLoaderBar");
    this.btnLoadPrevChapter = document.getElementById("btnLoadPrevChapter");
    this.labelPrevChapterText = document.getElementById("labelPrevChapterText");
    this.comicImagesContainer = document.getElementById("comicImagesContainer");
    this.comicNextLoader = document.getElementById("comicNextLoader");
  }

  bindEvents() {
    // 1. Easter egg 10x klik pada tab navigasi Komik di sidebar
    if (this.tabComic) {
      this.tabComic.addEventListener("click", () => {
        this.handleComicTabEasterEgg();
      });
    }

    // 2. Switcher Sumber (BacaKomik vs Komiktap)
    if (this.tabSourceBacaKomik) {
      this.tabSourceBacaKomik.addEventListener("click", () => {
        this.switchSource("bacakomik");
      });
    }

    if (this.tabSourceKomiktap) {
      this.tabSourceKomiktap.addEventListener("click", () => {
        this.handleKomiktapTabClick();
      });
    }

    // 3. Konfirmasi Usia 18+
    if (this.checkAgeConfirm) {
      this.checkAgeConfirm.addEventListener("change", () => {
        if (this.btnAgeConfirm) {
          this.btnAgeConfirm.disabled = !this.checkAgeConfirm.checked;
        }
      });
    }

    if (this.btnAgeCancel) {
      this.btnAgeCancel.addEventListener("click", () => {
        if (this.comicAgeModalOverlay)
          this.comicAgeModalOverlay.classList.add("hidden");
        this.switchSource("bacakomik");
      });
    }

    if (this.btnAgeConfirm) {
      this.btnAgeConfirm.addEventListener("click", () => {
        localStorage.setItem("keiol_comic_18_confirmed", "true");
        if (this.comicAgeModalOverlay)
          this.comicAgeModalOverlay.classList.add("hidden");
        this.switchSource("komiktap");
      });
    }

    // 4. Filter Kategori Pills
    if (this.comicTypeFilterPills) {
      this.comicTypeFilterPills.addEventListener("click", (e) => {
        const pill = e.target.closest(".comic-pill");
        if (!pill) return;
        this.comicTypeFilterPills
          .querySelectorAll(".comic-pill")
          .forEach((p) => p.classList.remove("active"));
        pill.classList.add("active");
        this.currentTypeFilter = pill.getAttribute("data-type") || "";
        this.loadFilteredCatalog();
      });
    }

    // 5. Pencarian Khusus Komiktap 18+
    if (this.inputComicSearch18) {
      let debounceTimer;
      this.inputComicSearch18.addEventListener("input", () => {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => {
          const q = this.inputComicSearch18.value.trim();
          if (q) {
            this.searchKomiktap(q);
          } else {
            this.loadCatalog();
          }
        }, 350);
      });
    }

    // 6. Slider Populer Geser Kiri / Kanan
    if (this.btnSlideComicPopLeft && this.comicSliderPopular) {
      this.btnSlideComicPopLeft.addEventListener("click", () => {
        this.comicSliderPopular.scrollBy({ left: -450, behavior: "smooth" });
      });
    }

    if (this.btnSlideComicPopRight && this.comicSliderPopular) {
      this.btnSlideComicPopRight.addEventListener("click", () => {
        this.comicSliderPopular.scrollBy({ left: 450, behavior: "smooth" });
      });
    }

    // 7. Detail Modal Events
    if (this.btnComicDetailClose) {
      this.btnComicDetailClose.addEventListener("click", () => {
        this.closeDetailModal();
      });
    }

    if (this.comicDetailModalOverlay) {
      this.comicDetailModalOverlay.addEventListener("click", (e) => {
        if (e.target === this.comicDetailModalOverlay) this.closeDetailModal();
      });
    }

    if (this.inputFilterChapters) {
      this.inputFilterChapters.addEventListener("input", () => {
        const query = this.inputFilterChapters.value.toLowerCase().trim();
        this.filterDetailChapters(query);
      });
    }

    // 8. Webtoon Reader HUD & Kontrol
    if (this.btnComicReaderBack) {
      this.btnComicReaderBack.addEventListener("click", () => {
        this.closeReader();
      });
    }

    if (this.comicReaderChapterSelect) {
      this.comicReaderChapterSelect.addEventListener("change", () => {
        const selectedUrl = this.comicReaderChapterSelect.value;
        if (selectedUrl) {
          const selectedText =
            this.comicReaderChapterSelect.options[
              this.comicReaderChapterSelect.selectedIndex
            ]?.text || "";
          this.openChapterInReader(selectedUrl, selectedText, false);
        }
      });
    }

    if (this.btnComicReaderWidth) {
      this.btnComicReaderWidth.addEventListener("click", () => {
        this.toggleReaderWidth();
      });
    }

    if (this.btnComicReaderFullscreen) {
      this.btnComicReaderFullscreen.addEventListener("click", () => {
        this.toggleReaderFullscreen();
      });
    }

    if (this.btnLoadPrevChapter) {
      this.btnLoadPrevChapter.addEventListener("click", () => {
        this.loadPreviousChapter();
      });
    }

    // 9. Keyboard Shortcuts untuk Webtoon Reader
    window.addEventListener("keydown", (e) => {
      if (!this.isReaderActive) return;

      // Escape untuk keluar dari reader
      if (e.key === "Escape") {
        e.preventDefault();
        this.closeReader();
        return;
      }

      // 'F' untuk toggle Fullscreen
      if (e.key === "f" || e.key === "F") {
        if (
          document.activeElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            document.activeElement.tagName,
          )
        )
          return;
        e.preventDefault();
        this.toggleReaderFullscreen();
        return;
      }

      // Panah Bawah / J untuk scroll halus ke bawah
      if (e.key === "ArrowDown" || e.key === "j" || e.key === "J") {
        if (
          document.activeElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            document.activeElement.tagName,
          )
        )
          return;
        e.preventDefault();
        if (this.comicReaderView)
          this.comicReaderView.scrollBy({ top: 160, behavior: "smooth" });
        this.wakeUpHud();
        return;
      }

      // Panah Atas / K untuk scroll halus ke atas
      if (e.key === "ArrowUp" || e.key === "k" || e.key === "K") {
        if (
          document.activeElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            document.activeElement.tagName,
          )
        )
          return;
        e.preventDefault();
        if (this.comicReaderView)
          this.comicReaderView.scrollBy({ top: -160, behavior: "smooth" });
        this.wakeUpHud();
        return;
      }

      // Spasi untuk scroll satu halaman layar
      if (e.key === " " || e.code === "Space") {
        if (
          document.activeElement &&
          ["INPUT", "TEXTAREA", "SELECT"].includes(
            document.activeElement.tagName,
          )
        )
          return;
        e.preventDefault();
        const pageStep = Math.round(window.innerHeight * 0.78);
        const direction = e.shiftKey ? -pageStep : pageStep;
        if (this.comicReaderView)
          this.comicReaderView.scrollBy({ top: direction, behavior: "smooth" });
        this.wakeUpHud();
      }
    });

    // 10. Mouse move & scroll listener di Reader View
    if (this.comicReaderView) {
      this.comicReaderView.addEventListener("mousemove", () => {
        this.wakeUpHud();
      });

      this.comicReaderView.addEventListener("scroll", () => {
        this.handleReaderScroll();
      });
    }
  }

  /* ==========================================================================
     Easter Egg 10x Klik Komiktap (18+)
     ========================================================================== */
  handleComicTabEasterEgg() {
    this.comicTabClickCount++;
    clearTimeout(this.comicTabClickTimer);

    // Reset hitungan jika jeda lebih dari 3.5 detik
    this.comicTabClickTimer = setTimeout(() => {
      this.comicTabClickCount = 0;
    }, 3500);

    // Jika telah mencapai 10x ketukan berturut-turut
    if (this.comicTabClickCount >= 10) {
      this.comicTabClickCount = 0;
      if (this.tabSourceKomiktap) {
        this.tabSourceKomiktap.classList.remove("hidden");
        this.tabSourceKomiktap.style.animation = "comicModalIn 0.35s ease";
      }
    }
  }

  onTabDeactivated() {
    this.comicTabClickCount = 0;
    clearTimeout(this.comicTabClickTimer);
    localStorage.removeItem("keiol_comic_18_unlocked");
    localStorage.removeItem("keiol_comic_18_confirmed");

    // Sembunyikan kembali tab Komiktap saat keluar dari tab Komik
    if (this.tabSourceKomiktap) {
      this.tabSourceKomiktap.classList.add("hidden");
      this.tabSourceKomiktap.classList.remove("active");
    }

    if (this.tabSourceBacaKomik) {
      this.tabSourceBacaKomik.classList.add("active");
    }

    this.currentSource = "bacakomik";
    if (this.comicHeaderTitle)
      this.comicHeaderTitle.textContent = "Perpustakaan Komik";
    if (this.comicHeaderSubtitle)
      this.comicHeaderSubtitle.textContent =
        "Baca ribuan koleksi Manga, Manhwa, dan Manhua terupdate";
    if (this.comicTypeFilterPills)
      this.comicTypeFilterPills.classList.remove("hidden");
    if (this.comicSearchBox18) this.comicSearchBox18.classList.add("hidden");

    this.closeDetailModal();
    if (this.comicAgeModalOverlay)
      this.comicAgeModalOverlay.classList.add("hidden");
  }

  checkSecret18UnlockStatus() {
    // Sesuai instruksi: selalu reset dan sembunyikan Komiktap kecuali dibuka dengan 10x klik
    this.onTabDeactivated();
  }

  handleKomiktapTabClick() {
    const isConfirmed =
      localStorage.getItem("keiol_comic_18_confirmed") === "true";
    if (!isConfirmed) {
      if (this.comicAgeModalOverlay) {
        this.comicAgeModalOverlay.classList.remove("hidden");
        if (this.checkAgeConfirm) this.checkAgeConfirm.checked = false;
        if (this.btnAgeConfirm) this.btnAgeConfirm.disabled = true;
      }
    } else {
      this.switchSource("komiktap");
    }
  }

  /* ==========================================================================
     Katalog & Sumber Perpustakaan Komik
     ========================================================================== */
  async switchSource(sourceName) {
    if (this.currentSource === sourceName) return;
    this.currentSource = sourceName;

    // Update active tab buttons
    if (this.tabSourceBacaKomik)
      this.tabSourceBacaKomik.classList.toggle(
        "active",
        sourceName === "bacakomik",
      );
    if (this.tabSourceKomiktap)
      this.tabSourceKomiktap.classList.toggle(
        "active",
        sourceName === "komiktap",
      );

    // Atur tampilan filter vs search box
    if (sourceName === "komiktap") {
      if (this.comicHeaderTitle)
        this.comicHeaderTitle.textContent = "Koleksi Manhwa 18+";
      if (this.comicHeaderSubtitle)
        this.comicHeaderSubtitle.textContent =
          "Koleksi komik dan manhwa dewasa terupdate dari Komiktap";
      if (this.comicTypeFilterPills)
        this.comicTypeFilterPills.classList.add("hidden");
      if (this.comicSearchBox18)
        this.comicSearchBox18.classList.remove("hidden");
    } else {
      if (this.comicHeaderTitle)
        this.comicHeaderTitle.textContent = "Perpustakaan Komik";
      if (this.comicHeaderSubtitle)
        this.comicHeaderSubtitle.textContent =
          "Baca ribuan koleksi Manga, Manhwa, dan Manhua terupdate";
      if (this.comicTypeFilterPills)
        this.comicTypeFilterPills.classList.remove("hidden");
      if (this.comicSearchBox18) this.comicSearchBox18.classList.add("hidden");
    }

    this.renderContinueReadingShelf();
    await this.loadCatalog();
  }

  async loadCatalog() {
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");
    if (this.comicSliderPopular) this.comicSliderPopular.innerHTML = "";
    if (this.comicGridLatest) this.comicGridLatest.innerHTML = "";

    try {
      if (this.currentSource === "bacakomik") {
        const data = await this.api.bacakomikGetHome();
        this.popularComics = data.popular || [];
        this.latestComics = data.latest || [];
        this.renderPopularSlider(this.popularComics);
        this.renderLatestGrid(this.latestComics);
      } else {
        const data = await this.api.komiktapGetHome();
        this.popularComics = data.popular || [];
        this.latestComics = data.latest || [];
        this.renderPopularSlider(this.popularComics);
        this.renderLatestGrid(this.latestComics);
      }
    } catch (err) {
      console.error("Gagal memuat katalog komik:", err);
      if (this.comicGridLatest) {
        this.comicGridLatest.innerHTML = `
          <div style="grid-column: 1 / -1; padding: 40px; text-align: center; color: var(--text-muted);">
            <p>Gagal menghubungkan ke server komik (${err.message}).</p>
            <button class="btn-comic-primary" onclick="window.comicManager.loadCatalog()">Coba Lagi</button>
          </div>
        `;
      }
    } finally {
      if (this.comicLoadingSpinner)
        this.comicLoadingSpinner.classList.add("hidden");
    }
  }

  async loadFilteredCatalog() {
    if (this.currentSource !== "bacakomik") return;
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");

    try {
      if (!this.currentTypeFilter) {
        if (this.comicLatestTitle)
          this.comicLatestTitle.textContent = "Rilis Episode Terbaru";
        this.renderLatestGrid(this.latestComics);
      } else {
        if (this.comicLatestTitle)
          this.comicLatestTitle.textContent = `Daftar ${this.currentTypeFilter.toUpperCase()}`;
        const res = await this.api.bacakomikGetList({
          type: this.currentTypeFilter,
        });
        this.renderLatestGrid(res.items || []);
      }
    } catch (err) {
      console.error("Gagal memfilter katalog komik:", err);
    } finally {
      if (this.comicLoadingSpinner)
        this.comicLoadingSpinner.classList.add("hidden");
    }
  }

  async searchKomiktap(query) {
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");
    try {
      const res = await this.api.komiktapSearch(query);
      if (this.comicLatestTitle)
        this.comicLatestTitle.textContent = `Hasil Pencarian 18+: "${query}"`;
      this.renderLatestGrid(res.items || []);
    } catch (err) {
      console.error("Gagal mencari di Komiktap:", err);
    } finally {
      if (this.comicLoadingSpinner)
        this.comicLoadingSpinner.classList.add("hidden");
    }
  }

  renderPopularSlider(items) {
    if (!this.comicSliderPopular) return;
    this.comicSliderPopular.innerHTML = "";

    if (!items || items.length === 0) {
      if (this.shelfPopularComic)
        this.shelfPopularComic.classList.add("hidden");
      return;
    }

    if (this.shelfPopularComic)
      this.shelfPopularComic.classList.remove("hidden");
    items.forEach((item) => {
      const card = this.createComicCard(item);
      this.comicSliderPopular.appendChild(card);
    });
  }

  renderLatestGrid(items) {
    if (!this.comicGridLatest) return;
    this.comicGridLatest.innerHTML = "";

    if (!items || items.length === 0) {
      this.comicGridLatest.innerHTML = `
        <div style="grid-column: 1 / -1; padding: 40px; text-align: center; color: var(--text-muted);">
          <p>Tidak ada komik yang ditemukan.</p>
        </div>
      `;
      return;
    }

    items.forEach((item) => {
      const card = this.createComicCard(item);
      this.comicGridLatest.appendChild(card);
    });
  }

  createComicCard(item) {
    const card = document.createElement("div");
    card.className = "comic-card";
    card.setAttribute("data-url", item.url);
    card.setAttribute("data-slug", item.slug);

    const typeClass = (item.type || "manga").toLowerCase();
    const typeLabel =
      item.type || (this.currentSource === "komiktap" ? "18+" : "Manga");
    const poster = item.poster || "styles/placeholder-poster.png";
    const latestCh = item.latestChapter ? item.latestChapter : "";

    card.innerHTML = `
      <div class="comic-card-cover-wrap">
        <img class="comic-card-cover" src="${poster}" alt="${this.escapeHtml(item.title)}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
        <span class="comic-card-type-tag ${typeClass}">${typeLabel}</span>
        ${latestCh ? `<div class="comic-card-latest-ch"><span>${latestCh}</span></div>` : ""}
      </div>
      <div class="comic-card-info">
        <h4 class="comic-card-title" title="${this.escapeHtml(item.title)}">${this.escapeHtml(item.title)}</h4>
        <div class="comic-card-subtitle">
          <span>${item.source === "komiktap" ? "Komiktap" : "BacaKomik"}</span>
          <span>${item.updatedAt || ""}</span>
        </div>
      </div>
    `;

    card.addEventListener("click", () => {
      this.openDetailModal(item);
    });

    return card;
  }

  /* ==========================================================================
     Rak Lanjutkan Membaca (Resume Reading Shelf)
     ========================================================================== */
  renderContinueReadingShelf() {
    if (!this.shelfContinueReading || !this.comicContinueGrid) return;

    const list = this.getContinueReadingList();
    // Filter sesuai sumber yang sedang aktif
    const filtered = list.filter((item) => item.source === this.currentSource);

    if (filtered.length === 0) {
      this.shelfContinueReading.classList.add("hidden");
      return;
    }

    this.shelfContinueReading.classList.remove("hidden");
    if (this.comicContinueCount) {
      this.comicContinueCount.textContent = `${filtered.length} komik`;
    }

    this.comicContinueGrid.innerHTML = "";
    filtered.slice(0, 4).forEach((item) => {
      const card = document.createElement("div");
      card.className = "comic-continue-card";

      const progressPercent =
        item.totalPages > 0
          ? Math.min(100, Math.round((item.pageIndex / item.totalPages) * 100))
          : 10;

      card.innerHTML = `
        <div class="comic-continue-thumb-wrap">
          <img class="comic-continue-thumb" src="${item.cover || "styles/placeholder-poster.png"}" alt="${this.escapeHtml(item.mangaTitle)}" onerror="this.src='styles/placeholder-poster.png'">
        </div>
        <div class="comic-continue-info">
          <div>
            <h4 class="comic-continue-title" title="${this.escapeHtml(item.mangaTitle)}">${this.escapeHtml(item.mangaTitle)}</h4>
            <div class="comic-continue-chapter">${item.chapterTitle || `Chapter ${item.chapterNum}`}</div>
            <div class="comic-continue-page-text">Halaman ${item.pageIndex} dari ${item.totalPages || "?"}</div>
          </div>
          <div class="comic-continue-progress-bg">
            <div class="comic-continue-progress-fill" style="width: ${progressPercent}%;"></div>
          </div>
          <button class="btn-resume-reading">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            <span>Lanjut Membaca</span>
          </button>
        </div>
      `;

      card.addEventListener("click", () => {
        this.resumeReading(item);
      });

      this.comicContinueGrid.appendChild(card);
    });
  }

  getContinueReadingList() {
    try {
      const raw = localStorage.getItem("keiol_comic_reading_progress");
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      return [];
    }
  }

  saveReadingProgress(data) {
    try {
      let list = this.getContinueReadingList();
      // Hapus data lama untuk komik ini
      list = list.filter(
        (item) =>
          !(item.mangaSlug === data.mangaSlug && item.source === data.source),
      );
      // Masukkan ke posisi paling awal
      list.unshift({
        mangaTitle: data.mangaTitle,
        mangaSlug: data.mangaSlug,
        mangaUrl: data.mangaUrl,
        cover: data.cover,
        source: data.source,
        chapterNum: data.chapterNum,
        chapterUrl: data.chapterUrl,
        chapterTitle: data.chapterTitle,
        pageIndex: data.pageIndex,
        totalPages: data.totalPages,
        updatedAt: Date.now(),
      });
      // Batasi simpan 20 komik terakhir
      if (list.length > 20) list = list.slice(0, 20);
      localStorage.setItem(
        "keiol_comic_reading_progress",
        JSON.stringify(list),
      );
    } catch (e) {
      console.warn("Gagal menyimpan progress komik:", e.message);
    }
  }

  resumeReading(item) {
    this.currentReadingComic = {
      title: item.mangaTitle,
      slug: item.mangaSlug,
      url: item.mangaUrl,
      poster: item.cover,
      source: item.source,
    };
    this.openChapterInReader(
      item.chapterUrl,
      item.chapterTitle,
      true,
      item.pageIndex,
    );
  }

  /* ==========================================================================
     Detail Modal Komik
     ========================================================================== */
  async openDetailModal(item) {
    if (!this.comicDetailModalOverlay) return;
    this.currentDetailComic = item;

    // Reset isi modal sementara memuat
    if (this.comicDetailTitle) this.comicDetailTitle.textContent = item.title;
    if (this.comicDetailPoster)
      this.comicDetailPoster.src =
        item.poster || "styles/placeholder-poster.png";
    if (this.comicDetailBadges)
      this.comicDetailBadges.innerHTML =
        '<span class="comic-badge-item">Memuat...</span>';
    if (this.comicDetailSynopsis)
      this.comicDetailSynopsis.textContent =
        "Memuat informasi detail dan daftar episode...";
    if (this.comicChaptersGrid)
      this.comicChaptersGrid.innerHTML =
        '<div style="padding: 20px; color: var(--text-muted);">Mengambil daftar chapter...</div>';
    if (this.inputFilterChapters) this.inputFilterChapters.value = "";

    this.comicDetailModalOverlay.classList.remove("hidden");

    try {
      const isKomiktap =
        item.source === "komiktap" || this.currentSource === "komiktap";
      const detail = isKomiktap
        ? await this.api.komiktapGetDetail(item.slug || item.url)
        : await this.api.bacakomikGetDetail(item.slug || item.url);

      this.currentDetailComic = { ...item, ...detail };

      if (this.comicDetailTitle)
        this.comicDetailTitle.textContent = detail.title || item.title;
      if (this.comicDetailPoster && detail.poster)
        this.comicDetailPoster.src = detail.poster;
      if (this.comicDetailSynopsis)
        this.comicDetailSynopsis.textContent =
          detail.synopsis || "Tidak ada sinopsis tersedia.";

      // Badges
      if (this.comicDetailBadges) {
        const badgesHtml = [];
        if (detail.type)
          badgesHtml.push(
            `<span class="comic-badge-item" style="color:#60A5FA;">${detail.type}</span>`,
          );
        if (detail.status)
          badgesHtml.push(
            `<span class="comic-badge-item">${detail.status}</span>`,
          );
        if (detail.rating)
          badgesHtml.push(
            `<span class="comic-badge-item" style="color:#FBBF24;">★ ${detail.rating}</span>`,
          );
        if (detail.author && detail.author !== "-")
          badgesHtml.push(
            `<span class="comic-badge-item">${detail.author}</span>`,
          );
        if (detail.genres && detail.genres.length > 0) {
          detail.genres.slice(0, 4).forEach((g) => {
            badgesHtml.push(`<span class="comic-badge-item">${g}</span>`);
          });
        }
        this.comicDetailBadges.innerHTML = badgesHtml.join("");
      }

      // Action Button: Mulai atau Lanjutkan Membaca
      const savedList = this.getContinueReadingList();
      const existing = savedList.find(
        (s) => s.mangaSlug === (detail.slug || item.slug),
      );

      if (existing) {
        if (this.labelComicReadBtn)
          this.labelComicReadBtn.textContent = `Lanjut ${existing.chapterTitle || `Ch. ${existing.chapterNum}`}`;
        if (this.btnComicStartRead) {
          this.btnComicStartRead.onclick = () => {
            this.closeDetailModal();
            this.resumeReading(existing);
          };
        }
      } else if (detail.chapters && detail.chapters.length > 0) {
        const firstChapter = detail.chapters[detail.chapters.length - 1]; // First chapter
        if (this.labelComicReadBtn)
          this.labelComicReadBtn.textContent = `Mulai ${firstChapter.title || "Chapter 1"}`;
        if (this.btnComicStartRead) {
          this.btnComicStartRead.onclick = () => {
            this.closeDetailModal();
            this.currentReadingComic = this.currentDetailComic;
            this.openChapterInReader(firstChapter.url, firstChapter.title);
          };
        }
      }

      // Chapters List
      if (this.comicChaptersCountLabel) {
        this.comicChaptersCountLabel.textContent = `Daftar Chapter (${detail.chaptersCount || (detail.chapters ? detail.chapters.length : 0)})`;
      }
      this.renderDetailChapters(detail.chapters || []);
    } catch (err) {
      console.error("Gagal memuat detail komik:", err);
      if (this.comicDetailSynopsis)
        this.comicDetailSynopsis.textContent =
          "Gagal memuat detail komik dari server.";
    }
  }

  renderDetailChapters(chapters) {
    if (!this.comicChaptersGrid) return;
    this.comicChaptersGrid.innerHTML = "";

    if (!chapters || chapters.length === 0) {
      this.comicChaptersGrid.innerHTML =
        '<div style="padding: 20px; color: var(--text-muted);">Tidak ada daftar chapter yang ditemukan.</div>';
      return;
    }

    chapters.forEach((ch) => {
      const btn = document.createElement("button");
      btn.className = "comic-chapter-btn";
      btn.setAttribute("data-num", ch.number || "");
      btn.setAttribute("data-title", (ch.title || "").toLowerCase());

      btn.innerHTML = `
        <span class="comic-chapter-btn-title">${this.escapeHtml(ch.title || `Chapter ${ch.number}`)}</span>
        <span class="comic-chapter-btn-date">${ch.releaseDate || ""}</span>
      `;

      btn.addEventListener("click", () => {
        this.closeDetailModal();
        this.currentReadingComic = this.currentDetailComic;
        this.openChapterInReader(ch.url, ch.title);
      });

      this.comicChaptersGrid.appendChild(btn);
    });
  }

  filterDetailChapters(query) {
    if (!this.comicChaptersGrid) return;
    const btns = this.comicChaptersGrid.querySelectorAll(".comic-chapter-btn");
    btns.forEach((btn) => {
      const title = btn.getAttribute("data-title") || "";
      const num = btn.getAttribute("data-num") || "";
      if (!query || title.includes(query) || num.includes(query)) {
        btn.style.display = "flex";
      } else {
        btn.style.display = "none";
      }
    });
  }

  closeDetailModal() {
    if (this.comicDetailModalOverlay)
      this.comicDetailModalOverlay.classList.add("hidden");
  }

  /* ==========================================================================
     Webtoon Reader View (Infinite Scroll, 2-Episode Memory Window)
     ========================================================================== */
  async openChapterInReader(
    chapterUrl,
    chapterTitle = "",
    isResume = false,
    targetPageIndex = 1,
  ) {
    if (!this.comicReaderView) return;

    this.isReaderActive = true;
    this.activeChapters = [];
    this.loadedChapterUrls.clear();
    this.isLoadingNextChapter = false;
    this.isLoadingPrevChapter = false;

    // Tampilkan View Reader Layar Penuh
    this.comicReaderView.classList.remove("hidden");
    this.comicReaderView.scrollTop = 0;
    this.wakeUpHud();

    if (this.comicImagesContainer) this.comicImagesContainer.innerHTML = "";
    if (this.comicPrevLoaderBar)
      this.comicPrevLoaderBar.classList.add("hidden");
    if (this.comicNextLoader) this.comicNextLoader.classList.remove("hidden");

    // Inisialisasi IntersectionObserver untuk melacak halaman aktif
    this.initPageIntersectionObserver();

    // Muat chapter pertama
    await this.appendChapterBlock(
      chapterUrl,
      chapterTitle,
      isResume ? targetPageIndex : 1,
    );
  }

  async appendChapterBlock(chapterUrl, chapterTitle = "", targetPageIndex = 1) {
    if (this.loadedChapterUrls.has(chapterUrl)) return;
    this.loadedChapterUrls.add(chapterUrl);
    this.isLoadingNextChapter = true;
    if (this.comicNextLoader) this.comicNextLoader.classList.remove("hidden");

    try {
      const isKomiktap =
        (this.currentReadingComic &&
          this.currentReadingComic.source === "komiktap") ||
        this.currentSource === "komiktap";
      const data = isKomiktap
        ? await this.api.komiktapGetChapter(chapterUrl)
        : await this.api.bacakomikGetChapter(chapterUrl);

      // Simpan metadata komik jika belum ada
      if (!this.currentReadingComic) {
        this.currentReadingComic = {
          title: data.comicTitle || "Komik",
          slug: data.comicSlug,
          url: data.comicUrl,
          poster: "",
          source: isKomiktap ? "komiktap" : "bacakomik",
        };
      }

      // Update HUD Info
      if (this.comicReaderHudTitle)
        this.comicReaderHudTitle.textContent =
          this.currentReadingComic.title || data.comicTitle || "Komik";
      if (this.comicReaderHudChapter)
        this.comicReaderHudChapter.textContent = data.title || chapterTitle;

      // Update Dropdown Selector jika chapterList tersedia
      this.populateChapterSelect(data.chapterList || [], chapterUrl);

      // Buat Block Kontainer Chapter
      const chapterBlock = document.createElement("div");
      chapterBlock.className = "comic-chapter-block";
      chapterBlock.setAttribute("data-chapter-url", chapterUrl);
      chapterBlock.setAttribute("data-chapter-num", data.number || "");
      chapterBlock.setAttribute(
        "data-chapter-title",
        data.title || chapterTitle,
      );

      const totalPages = data.images.length;

      // Render setiap gambar halaman
      data.images.forEach((imgSrc, idx) => {
        const pageIndex = idx + 1;
        const img = document.createElement("img");
        img.className = "comic-page-img";
        img.setAttribute("data-chapter-url", chapterUrl);
        img.setAttribute("data-chapter-num", data.number || "");
        img.setAttribute("data-chapter-title", data.title || chapterTitle);
        img.setAttribute("data-page-index", String(pageIndex));
        img.setAttribute("data-total-pages", String(totalPages));
        img.alt = `${data.title || "Halaman"} - ${pageIndex}`;
        img.loading = idx < 4 ? "eager" : "lazy";
        img.src = imgSrc;

        chapterBlock.appendChild(img);

        // Daftarkan ke observer
        if (this.pageIntersectionObserver) {
          this.pageIntersectionObserver.observe(img);
        }
      });

      // Simpan reference block
      const chapterRecord = {
        num: data.number || "",
        url: chapterUrl,
        title: data.title || chapterTitle,
        totalPages,
        nextChapterUrl: data.nextChapterUrl,
        prevChapterUrl: data.prevChapterUrl,
        el: chapterBlock,
        separatorEl: null,
      };

      // Tambahkan separator garis tipis jika ini chapter berikutnya (bukan chapter pertama)
      if (this.activeChapters.length > 0) {
        const separator = document.createElement("div");
        separator.className = "comic-chapter-separator";
        separator.innerHTML = `
          <span class="comic-separator-line"></span>
          <span class="comic-separator-text">Next Episode • ${this.escapeHtml(data.title || `Chapter ${data.number}`)}</span>
          <span class="comic-separator-line"></span>
        `;
        this.comicImagesContainer.appendChild(separator);
        chapterRecord.separatorEl = separator;
      }

      this.comicImagesContainer.appendChild(chapterBlock);
      this.activeChapters.push(chapterRecord);

      // Scroll ke halaman target jika resume reading
      if (targetPageIndex > 1) {
        setTimeout(() => {
          const targetImg = chapterBlock.querySelector(
            `[data-page-index="${targetPageIndex}"]`,
          );
          if (targetImg) {
            targetImg.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }, 300);
      }

      // Memory Virtualization & Cleanup: Jika chapter di DOM > 2, hapus chapter pertama yang tertua
      this.enforceMemoryWindowing();
    } catch (err) {
      console.error("Gagal memuat gambar chapter:", err);
    } finally {
      this.isLoadingNextChapter = false;
      if (this.comicNextLoader) this.comicNextLoader.classList.add("hidden");
    }
  }

  /* ==========================================================================
     Pembersihan Memori DOM (Windowing Maksimal 2 Episode Aktif)
     ========================================================================== */
  enforceMemoryWindowing() {
    // Pengguna meminta: kalau user sudah ke bawah beda 2 episode, maka episode sebelumnya
    // yang pertama dihapus agar memori tidak berat
    while (this.activeChapters.length > 2) {
      const oldestChapter = this.activeChapters.shift(); // Hapus dari antrean aktif

      // Hentikan observer untuk gambar yang dihapus
      if (oldestChapter.el && this.pageIntersectionObserver) {
        const imgs = oldestChapter.el.querySelectorAll(".comic-page-img");
        imgs.forEach((im) => this.pageIntersectionObserver.unobserve(im));
      }

      // Hapus separator dan elemen DOM
      if (oldestChapter.separatorEl && oldestChapter.separatorEl.parentNode) {
        oldestChapter.separatorEl.parentNode.removeChild(
          oldestChapter.separatorEl,
        );
      }
      if (oldestChapter.el && oldestChapter.el.parentNode) {
        oldestChapter.el.parentNode.removeChild(oldestChapter.el);
      }

      // Berikan tombol elegan di atas untuk memuat kembali jika user scroll naik ke atas
      this.updatePrevChapterLoaderButton();
    }
  }

  updatePrevChapterLoaderButton() {
    if (!this.comicPrevLoaderBar) return;

    if (
      this.activeChapters.length > 0 &&
      this.activeChapters[0].prevChapterUrl
    ) {
      this.comicPrevLoaderBar.classList.remove("hidden");
      if (this.labelPrevChapterText) {
        this.labelPrevChapterText.textContent = `Muat Chapter Sebelumnya`;
      }
    } else {
      this.comicPrevLoaderBar.classList.add("hidden");
    }
  }

  async loadPreviousChapter() {
    if (this.activeChapters.length === 0 || this.isLoadingPrevChapter) return;
    const currentFirst = this.activeChapters[0];
    const prevUrl = currentFirst.prevChapterUrl;
    if (!prevUrl) return;

    this.isLoadingPrevChapter = true;
    if (this.labelPrevChapterText)
      this.labelPrevChapterText.textContent = "Memuat...";

    try {
      const isKomiktap =
        (this.currentReadingComic &&
          this.currentReadingComic.source === "komiktap") ||
        this.currentSource === "komiktap";
      const data = isKomiktap
        ? await this.api.komiktapGetChapter(prevUrl)
        : await this.api.bacakomikGetChapter(prevUrl);

      const chapterBlock = document.createElement("div");
      chapterBlock.className = "comic-chapter-block";
      chapterBlock.setAttribute("data-chapter-url", prevUrl);
      chapterBlock.setAttribute("data-chapter-num", data.number || "");
      chapterBlock.setAttribute("data-chapter-title", data.title || "");

      const totalPages = data.images.length;
      data.images.forEach((imgSrc, idx) => {
        const pageIndex = idx + 1;
        const img = document.createElement("img");
        img.className = "comic-page-img";
        img.setAttribute("data-chapter-url", prevUrl);
        img.setAttribute("data-chapter-num", data.number || "");
        img.setAttribute("data-chapter-title", data.title || "");
        img.setAttribute("data-page-index", String(pageIndex));
        img.setAttribute("data-total-pages", String(totalPages));
        img.alt = `${data.title || "Halaman"} - ${pageIndex}`;
        img.src = imgSrc;
        chapterBlock.appendChild(img);

        if (this.pageIntersectionObserver) {
          this.pageIntersectionObserver.observe(img);
        }
      });

      const separator = document.createElement("div");
      separator.className = "comic-chapter-separator";
      separator.innerHTML = `
        <span class="comic-separator-line"></span>
        <span class="comic-separator-text">Chapter • ${this.escapeHtml(currentFirst.title)}</span>
        <span class="comic-separator-line"></span>
      `;

      // Simpan scroll height sebelum prepend agar viewport tidak meloncat
      const prevScrollTop = this.comicReaderView
        ? this.comicReaderView.scrollTop
        : 0;
      const prevHeight = this.comicImagesContainer
        ? this.comicImagesContainer.scrollHeight
        : 0;

      // Sisipkan di paling atas container
      if (this.comicImagesContainer.firstChild) {
        this.comicImagesContainer.insertBefore(
          separator,
          this.comicImagesContainer.firstChild,
        );
        this.comicImagesContainer.insertBefore(chapterBlock, separator);
      } else {
        this.comicImagesContainer.appendChild(chapterBlock);
      }

      const chapterRecord = {
        num: data.number || "",
        url: prevUrl,
        title: data.title || "",
        totalPages,
        nextChapterUrl: data.nextChapterUrl,
        prevChapterUrl: data.prevChapterUrl,
        el: chapterBlock,
        separatorEl: separator,
      };

      this.activeChapters.unshift(chapterRecord);

      // Kembalikan posisi scroll pengguna
      const newHeight = this.comicImagesContainer
        ? this.comicImagesContainer.scrollHeight
        : 0;
      const heightDiff = newHeight - prevHeight;
      if (this.comicReaderView) {
        this.comicReaderView.scrollTop = prevScrollTop + heightDiff;
      }

      // Update tombol muat sebelumnya
      this.updatePrevChapterLoaderButton();
    } catch (err) {
      console.error("Gagal memuat chapter sebelumnya:", err);
    } finally {
      this.isLoadingPrevChapter = false;
      if (this.labelPrevChapterText)
        this.labelPrevChapterText.textContent = "Muat Chapter Sebelumnya";
    }
  }

  /* ==========================================================================
     Real-Time Page Tracker & IntersectionObserver
     ========================================================================== */
  initPageIntersectionObserver() {
    if (this.pageIntersectionObserver) {
      this.pageIntersectionObserver.disconnect();
    }

    this.pageIntersectionObserver = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            const img = entry.target;
            const chapterNum = img.getAttribute("data-chapter-num") || "";
            const chapterUrl = img.getAttribute("data-chapter-url") || "";
            const chapterTitle = img.getAttribute("data-chapter-title") || "";
            const pageIndex = parseInt(
              img.getAttribute("data-page-index") || "1",
              10,
            );
            const totalPages = parseInt(
              img.getAttribute("data-total-pages") || "1",
              10,
            );

            this.activePageTracker = {
              chapterNum,
              chapterUrl,
              chapterTitle,
              pageIndex,
              totalPages,
            };

            // Perbarui teks chapter di HUD jika berbeda
            if (this.comicReaderHudChapter && chapterTitle) {
              this.comicReaderHudChapter.textContent = `${chapterTitle} • Hlm ${pageIndex}/${totalPages}`;
            }

            // Sinkronkan value dropdown selector chapter jika berbeda
            if (
              this.comicReaderChapterSelect &&
              chapterUrl &&
              this.comicReaderChapterSelect.value !== chapterUrl
            ) {
              this.comicReaderChapterSelect.value = chapterUrl;
            }

            // Simpan progres ke local storage
            if (this.currentReadingComic) {
              this.saveReadingProgress({
                mangaTitle: this.currentReadingComic.title,
                mangaSlug: this.currentReadingComic.slug,
                mangaUrl: this.currentReadingComic.url,
                cover: this.currentReadingComic.poster,
                source: this.currentReadingComic.source,
                chapterNum,
                chapterUrl,
                chapterTitle,
                pageIndex,
                totalPages,
              });
            }
          }
        });
      },
      {
        root: this.comicReaderView,
        threshold: 0.15,
      },
    );
  }

  /* ==========================================================================
     Scroll Handler & Infinite Scroll Trigger
     ========================================================================== */
  handleReaderScroll() {
    if (!this.comicReaderView) return;

    const scrollTop = this.comicReaderView.scrollTop;
    const scrollHeight = this.comicReaderView.scrollHeight;
    const clientHeight = this.comicReaderView.clientHeight;

    // 1. Progress Bar tipis di puncak layar
    if (this.comicReaderProgressFill && scrollHeight > clientHeight) {
      const progress = Math.min(
        100,
        Math.max(0, (scrollTop / (scrollHeight - clientHeight)) * 100),
      );
      this.comicReaderProgressFill.style.width = `${progress}%`;
    }

    // 2. Cek apakah user telah mencapai dasar (threshold 900px dari dasar) untuk muat episode selanjutnya
    const distanceToBottom = scrollHeight - (scrollTop + clientHeight);
    if (
      distanceToBottom < 900 &&
      !this.isLoadingNextChapter &&
      this.activeChapters.length > 0
    ) {
      const latestActive = this.activeChapters[this.activeChapters.length - 1];
      if (
        latestActive &&
        latestActive.nextChapterUrl &&
        !this.loadedChapterUrls.has(latestActive.nextChapterUrl)
      ) {
        this.appendChapterBlock(latestActive.nextChapterUrl);
      }
    }
  }

  populateChapterSelect(chapterList, currentUrl) {
    if (!this.comicReaderChapterSelect) return;
    this.comicReaderChapterSelect.innerHTML = "";

    if (!chapterList || chapterList.length === 0) {
      const opt = document.createElement("option");
      opt.value = currentUrl;
      opt.textContent = "Pilih Chapter";
      this.comicReaderChapterSelect.appendChild(opt);
      return;
    }

    chapterList.forEach((ch) => {
      const opt = document.createElement("option");
      opt.value = ch.url;
      opt.textContent = ch.title;
      if (ch.url === currentUrl) opt.selected = true;
      this.comicReaderChapterSelect.appendChild(opt);
    });
  }

  /* ==========================================================================
     HUD & Viewport Controls (Lebar & Fullscreen)
     ========================================================================== */
  wakeUpHud() {
    if (!this.comicReaderHud) return;
    this.comicReaderHud.classList.remove("hud-hidden");
    clearTimeout(this.hudHideTimer);
    this.hudHideTimer = setTimeout(() => {
      if (this.isReaderActive && this.comicReaderHud) {
        this.comicReaderHud.classList.add("hud-hidden");
      }
    }, 3200);
  }

  toggleReaderWidth() {
    if (!this.comicReaderCanvas) return;
    // Siklus antar mode lebar: compact -> standard -> wide -> full
    this.currentWidthIndex =
      (this.currentWidthIndex + 1) % this.widthModes.length;
    this.widthModes.forEach((cls) =>
      this.comicReaderCanvas.classList.remove(cls),
    );
    const targetClass = this.widthModes[this.currentWidthIndex];
    this.comicReaderCanvas.classList.add(targetClass);

    if (this.labelComicWidth) {
      this.labelComicWidth.textContent =
        this.widthLabels[this.currentWidthIndex];
    }
  }

  toggleReaderFullscreen() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else if (this.comicReaderView) {
      this.comicReaderView.requestFullscreen().catch(() => {});
    }
  }

  closeReader() {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    }

    this.isReaderActive = false;
    clearTimeout(this.hudHideTimer);

    if (this.pageIntersectionObserver) {
      this.pageIntersectionObserver.disconnect();
    }

    if (this.comicReaderView) {
      this.comicReaderView.classList.add("hidden");
    }

    if (this.comicImagesContainer) {
      this.comicImagesContainer.innerHTML = "";
    }

    // Refresh rak Lanjutkan Membaca di perpustakaan
    this.renderContinueReadingShelf();
  }

  escapeHtml(str) {
    if (!str) return "";
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }
}

// Inisialisasi global instance
window.comicManager = new ComicManager();
