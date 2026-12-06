/**
 * Comic Library & Webtoon Reader Manager
 * Mengelola antarmuka perpustakaan komik, fitur rahasia Komiktap 18+ (10x klik easter egg),
 * detail komik, bookmark, pelacakan riwayat membaca, dan infinite scroll reader
 * dengan memory virtualization windowing 2 episode.
 */

class ComicManager {
  constructor() {
    this.api = window.electronAPI;
    this.currentSource = "bacakomik"; // 'bacakomik' | 'comix' | 'komiktap'
    this.currentTypeFilter = ""; // '' | 'manga' | 'manhwa' | 'manhua'
    this.currentPage = 1;
    this.hasNextPage = false;
    this.isLoadingMore = false;
    this.serverPort = 0;
    this.failedPageWrappers = new Set();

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
      "view-page",
    ];
    this.widthLabels = [
      "Ringkas (720px)",
      "Standar (900px)",
      "Lebar (1140px)",
      "Layar Penuh",
      "Satu Halaman (Page)",
    ];
    this.currentWidthIndex = 1; // standard by default
    this.pageStepNavPref = localStorage.getItem("keiol_comic_page_step");
    this._lastWheelPageTurnAt = 0;
    this._detailRequestId = 0;

    // Text-Density Adaptive Auto-Scroll state
    this.autoScrollRunning = false;
    this.autoScrollSpeed = parseFloat(localStorage.getItem("keiol_comic_autoscroll_speed") || "1") || 1;
    this.autoScrollAdaptive = localStorage.getItem("keiol_comic_autoscroll_adaptive") !== "0";
    this._autoScrollRafId = null;
    this._autoScrollLastTs = 0;
    this._autoScrollFracY = 0;
    this._smoothedTextDensity = 0;
    this._autoScrollManualHoldUntil = 0;
    this._autoScrollLastBadge = "";
    this.pageTextProfileCache = new Map();

    // Easter egg state
    this.comicTabClickCount = 0;
    this.comicTabClickTimer = null;

    // Observer untuk tracking halaman aktif
    this.pageIntersectionObserver = null;
    this.activePageTracker = { chapterNum: "", pageIndex: 1, totalPages: 1 };

    // Page image concurrency queue (mencegah SSL/socket starvation pada galeri 100+ halaman)
    this._imgLoadQueue = [];
    this._imgActiveLoads = 0;
    this._imgMaxConcurrency = 4;
    this._imgSessionToken = 0;
  }

  async init() {
    this.ensureServerPort().catch(() => {});
    this.bindDOMElements();
    this.bindEvents();
    this.restoreReaderViewPreferences();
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
    this.tabSourceComix = document.getElementById("tabSourceComix");
    this.tabSourceKomiktap = document.getElementById("tabSourceKomiktap");
    this.tabSourceDoujindesu = document.getElementById("tabSourceDoujindesu");
    this.tabSourceNhentai = document.getElementById("tabSourceNhentai");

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
    this.comicLoadMoreWrap = document.getElementById("comicLoadMoreWrap");
    this.btnComicLoadMore = document.getElementById("btnComicLoadMore");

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
    this.comicDetailBody = this.comicDetailModalOverlay
      ? this.comicDetailModalOverlay.querySelector(".comic-detail-body")
      : null;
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
    this.comicViewModeDropdown = document.getElementById("comicViewModeDropdown");
    this.btnComicReaderWidth = document.getElementById("btnComicReaderWidth");
    this.labelComicWidth = document.getElementById("labelComicWidth");
    this.comicViewModeMenu = document.getElementById("comicViewModeMenu");
    this.chkComicPageStepNav = document.getElementById("chkComicPageStepNav");
    this.comicAutoScrollDropdown = document.getElementById("comicAutoScrollDropdown");
    this.btnComicAutoScroll = document.getElementById("btnComicAutoScroll");
    this.labelComicAutoScroll = document.getElementById("labelComicAutoScroll");
    this.btnComicAutoScrollMenu = document.getElementById("btnComicAutoScrollMenu");
    this.comicAutoScrollMenu = document.getElementById("comicAutoScrollMenu");
    this.chkComicAdaptiveScroll = document.getElementById("chkComicAdaptiveScroll");
    this.btnComicReaderFullscreen = document.getElementById(
      "btnComicReaderFullscreen",
    );
    this.btnComicReloadFailed = document.getElementById("btnComicReloadFailed");
    this.labelComicReloadFailed = document.getElementById(
      "labelComicReloadFailed",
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

    // 2. Switcher Sumber (BacaKomik vs Comix EN vs Komiktap)
    if (this.tabSourceBacaKomik) {
      this.tabSourceBacaKomik.addEventListener("click", () => {
        this.switchSource("bacakomik");
      });
    }

    if (this.tabSourceComix) {
      this.tabSourceComix.addEventListener("click", () => {
        this.switchSource("comix");
      });
    }

    if (this.tabSourceKomiktap) {
      this.tabSourceKomiktap.addEventListener("click", () => {
        this.handle18PlusTabClick("komiktap");
      });
    }

    if (this.tabSourceDoujindesu) {
      this.tabSourceDoujindesu.addEventListener("click", () => {
        this.handle18PlusTabClick("doujindesu");
      });
    }

    if (this.tabSourceNhentai) {
      this.tabSourceNhentai.addEventListener("click", () => {
        this.handle18PlusTabClick("nhentai");
      });
    }

    if (this.btnComicLoadMore) {
      this.btnComicLoadMore.addEventListener("click", () => {
        this.loadMoreCatalog();
      });
    }

    if (this.btnComicReloadFailed) {
      this.btnComicReloadFailed.addEventListener("click", () => {
        this.reloadAllFailedPages();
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
        const target18 = this._pending18Source || "komiktap";
        this._pending18Source = null;
        this.switchSource(target18);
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
        if (e.target === this.comicDetailModalOverlay) {
          // Jika user langsung mengklik kartu komik lain di balik latar popup, langsung muat komik tersebut tanpa perlu tekan X dahulu
          const overlay = this.comicDetailModalOverlay;
          const prevPtr = overlay.style.pointerEvents;
          overlay.style.pointerEvents = "none";
          const underEl = document.elementFromPoint(e.clientX, e.clientY);
          overlay.style.pointerEvents = prevPtr;

          const hitCard = underEl?.closest(".comic-card, .comic-continue-card");
          if (hitCard && hitCard._comicItem) {
            this.openDetailModal(hitCard._comicItem);
            return;
          }
          this.closeDetailModal();
        }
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

    if (this.btnComicReaderWidth && this.comicViewModeMenu) {
      this.btnComicReaderWidth.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleViewModeMenu();
      });

      this.comicViewModeMenu.querySelectorAll(".comic-dropdown-option[data-view-mode]").forEach((optBtn) => {
        optBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const mode = optBtn.getAttribute("data-view-mode");
          if (mode) {
            this.setReaderViewMode(mode, true);
          }
          this.closeViewModeMenu();
        });
      });

      if (this.chkComicPageStepNav) {
        this.chkComicPageStepNav.addEventListener("change", () => {
          this.pageStepNavPref = this.chkComicPageStepNav.checked ? "1" : "0";
          localStorage.setItem("keiol_comic_page_step", this.pageStepNavPref);
          this.syncPageSnapClass();
        });
      }

      document.addEventListener("click", (e) => {
        if (this.comicViewModeDropdown && !this.comicViewModeDropdown.contains(e.target)) {
          this.closeViewModeMenu();
        }
        if (this.comicAutoScrollDropdown && !this.comicAutoScrollDropdown.contains(e.target)) {
          this.closeAutoScrollMenu();
        }
      });
    } else if (this.btnComicReaderWidth) {
      this.btnComicReaderWidth.addEventListener("click", () => {
        this.toggleReaderWidth();
      });
    }

    if (this.btnComicAutoScroll) {
      this.btnComicAutoScroll.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleAutoScroll();
      });
    }

    if (this.btnComicAutoScrollMenu && this.comicAutoScrollMenu) {
      this.btnComicAutoScrollMenu.addEventListener("click", (e) => {
        e.stopPropagation();
        this.toggleAutoScrollMenu();
      });

      this.comicAutoScrollMenu.querySelectorAll(".comic-dropdown-option[data-autoscroll-speed]").forEach((optBtn) => {
        optBtn.addEventListener("click", (e) => {
          e.stopPropagation();
          const speedVal = parseFloat(optBtn.getAttribute("data-autoscroll-speed") || "1");
          this.setAutoScrollSpeed(speedVal, true);
          this.closeAutoScrollMenu();
        });
      });

      if (this.chkComicAdaptiveScroll) {
        this.chkComicAdaptiveScroll.checked = this.autoScrollAdaptive;
        this.chkComicAdaptiveScroll.addEventListener("change", () => {
          this.autoScrollAdaptive = this.chkComicAdaptiveScroll.checked;
          localStorage.setItem("keiol_comic_autoscroll_adaptive", this.autoScrollAdaptive ? "1" : "0");
          this.updateAutoScrollHudState(this._smoothedTextDensity);
        });
      }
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

    // 9. Keyboard Shortcuts untuk Detail Modal & Webtoon Reader
    window.addEventListener("keydown", (e) => {
      if (!this.isReaderActive) {
        if (
          e.key === "Escape" &&
          this.comicDetailModalOverlay &&
          !this.comicDetailModalOverlay.classList.contains("hidden")
        ) {
          e.preventDefault();
          this.closeDetailModal();
        }
        return;
      }

      // Escape untuk menutup dropdown menu terlebih dahulu, atau keluar dari reader
      if (e.key === "Escape") {
        e.preventDefault();
        if (this.comicViewModeMenu && !this.comicViewModeMenu.classList.contains("hidden")) {
          this.closeViewModeMenu();
          return;
        }
        if (this.comicAutoScrollMenu && !this.comicAutoScrollMenu.classList.contains("hidden")) {
          this.closeAutoScrollMenu();
          return;
        }
        this.closeReader();
        return;
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag && ["INPUT", "TEXTAREA", "SELECT"].includes(activeTag)) {
        return;
      }

      // 'A' untuk toggle Auto-Scroll Adaptif
      if (e.key === "a" || e.key === "A") {
        e.preventDefault();
        this.toggleAutoScroll();
        this.wakeUpHud();
        return;
      }

      // 'F' untuk toggle Fullscreen
      if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        this.toggleReaderFullscreen();
        return;
      }

      const isStepNav = this.isPageStepNavigationEnabled();

      if (
        e.key === "ArrowDown" ||
        e.key === "j" ||
        e.key === "J" ||
        e.key === "PageDown" ||
        (isStepNav && e.key === "ArrowRight")
      ) {
        e.preventDefault();
        if (isStepNav) {
          this.stepComicPage(1);
        } else if (this.comicReaderView) {
          this.comicReaderView.scrollBy({ top: 160, behavior: "smooth" });
        }
        this.wakeUpHud();
        return;
      }

      if (
        e.key === "ArrowUp" ||
        e.key === "k" ||
        e.key === "K" ||
        e.key === "PageUp" ||
        (isStepNav && e.key === "ArrowLeft")
      ) {
        e.preventDefault();
        if (isStepNav) {
          this.stepComicPage(-1);
        } else if (this.comicReaderView) {
          this.comicReaderView.scrollBy({ top: -160, behavior: "smooth" });
        }
        this.wakeUpHud();
        return;
      }

      // Spasi: berpindah per 1 halaman saat mode Page/step aktif, atau scroll viewport
      if (e.key === " " || e.code === "Space") {
        e.preventDefault();
        if (isStepNav) {
          this.stepComicPage(e.shiftKey ? -1 : 1);
        } else {
          const pageStep = Math.round(window.innerHeight * 0.78);
          const direction = e.shiftKey ? -pageStep : pageStep;
          if (this.comicReaderView)
            this.comicReaderView.scrollBy({ top: direction, behavior: "smooth" });
        }
        this.wakeUpHud();
      }
    });

    // 10. Mouse move, wheel (1 halaman per scroll), & scroll listener di Reader View
    if (this.comicReaderView) {
      this.comicReaderView.addEventListener("mousemove", () => {
        this.wakeUpHud();
      });

      this.comicReaderView.addEventListener(
        "wheel",
        (e) => {
          if (!this.isReaderActive) return;
          if (this.autoScrollRunning && !this.isPageStepNavigationEnabled()) {
            this._autoScrollManualHoldUntil = performance.now() + 750;
          }
          if (!this.isPageStepNavigationEnabled()) return;
          if (Math.abs(e.deltaY) < 8) return;
          e.preventDefault();
          const now = Date.now();
          if (now - (this._lastWheelPageTurnAt || 0) < 220) return;
          this._lastWheelPageTurnAt = now;
          this.stepComicPage(e.deltaY > 0 ? 1 : -1);
          this.wakeUpHud();
        },
        { passive: false },
      );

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
      [this.tabSourceKomiktap, this.tabSourceDoujindesu, this.tabSourceNhentai].forEach((tabEl) => {
        if (tabEl) {
          tabEl.classList.remove("hidden");
          tabEl.style.animation = "comicModalIn 0.35s ease";
        }
      });
    }
  }

  isAdultSource(sourceName) {
    return ["komiktap", "doujindesu", "nhentai"].includes(sourceName);
  }

  onTabDeactivated() {
    this.comicTabClickCount = 0;
    clearTimeout(this.comicTabClickTimer);
    localStorage.removeItem("keiol_comic_18_unlocked");
    localStorage.removeItem("keiol_comic_18_confirmed");
    this._pending18Source = null;

    // Sembunyikan kembali seluruh tab 18+ saat keluar dari tab Komik
    [this.tabSourceKomiktap, this.tabSourceDoujindesu, this.tabSourceNhentai].forEach((tabEl) => {
      if (tabEl) {
        tabEl.classList.add("hidden");
        tabEl.classList.remove("active");
      }
    });

    if (this.tabSourceBacaKomik) {
      this.tabSourceBacaKomik.classList.add("active");
    }
    if (this.tabSourceComix) {
      this.tabSourceComix.classList.remove("active");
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
    // Sesuai instruksi: selalu reset dan sembunyikan tab 18+ kecuali dibuka dengan 10x klik
    this.onTabDeactivated();
  }

  handle18PlusTabClick(targetSource = "komiktap") {
    const isConfirmed =
      localStorage.getItem("keiol_comic_18_confirmed") === "true";
    if (!isConfirmed) {
      this._pending18Source = targetSource;
      if (this.comicAgeModalOverlay) {
        this.comicAgeModalOverlay.classList.remove("hidden");
        if (this.checkAgeConfirm) this.checkAgeConfirm.checked = false;
        if (this.btnAgeConfirm) this.btnAgeConfirm.disabled = true;
      }
    } else {
      this.switchSource(targetSource);
    }
  }

  handleKomiktapTabClick() {
    this.handle18PlusTabClick("komiktap");
  }

  /* ==========================================================================
     Katalog & Sumber Perpustakaan Komik
     ========================================================================== */
  async switchSource(sourceName) {
    if (this.currentSource === sourceName) return;
    this.currentSource = sourceName;
    this.currentPage = 1;
    this.hasNextPage = false;

    // Update active tab buttons
    if (this.tabSourceBacaKomik)
      this.tabSourceBacaKomik.classList.toggle("active", sourceName === "bacakomik");
    if (this.tabSourceComix)
      this.tabSourceComix.classList.toggle("active", sourceName === "comix");
    if (this.tabSourceKomiktap)
      this.tabSourceKomiktap.classList.toggle("active", sourceName === "komiktap");
    if (this.tabSourceDoujindesu)
      this.tabSourceDoujindesu.classList.toggle("active", sourceName === "doujindesu");
    if (this.tabSourceNhentai)
      this.tabSourceNhentai.classList.toggle("active", sourceName === "nhentai");

    // Atur tampilan filter vs search box
    if (this.isAdultSource(sourceName)) {
      const titles18 = {
        komiktap: ["Koleksi Manhwa 18+", "Koleksi komik dan manhwa dewasa terupdate dari Komiktap"],
        doujindesu: ["Koleksi Doujindesu 18+", "Koleksi doujinshi, manga & manhwa dewasa sub Indo dari Doujindesu"],
        nhentai: ["Koleksi NHentai 18+", "Cari berdasarkan judul, tag, atau 6-digit kode galeri NHentai"]
      };
      const [headT, subT] = titles18[sourceName] || titles18.komiktap;
      if (this.comicHeaderTitle) this.comicHeaderTitle.textContent = headT;
      if (this.comicHeaderSubtitle) this.comicHeaderSubtitle.textContent = subT;
      if (this.comicTypeFilterPills) this.comicTypeFilterPills.classList.add("hidden");
      if (this.comicSearchBox18) this.comicSearchBox18.classList.remove("hidden");
      if (this.inputComicSearch18) {
        this.inputComicSearch18.value = "";
        this.inputComicSearch18.placeholder = sourceName === "nhentai"
          ? "Cari judul / tag / kode 6-digit..."
          : "Cari judul komik 18+...";
      }
    } else if (sourceName === "comix") {
      if (this.comicHeaderTitle)
        this.comicHeaderTitle.textContent = "Perpustakaan Komik";
      if (this.comicHeaderSubtitle)
        this.comicHeaderSubtitle.textContent =
          "Sumber Comix (EN) — Koleksi Manga, Manhwa, dan Manhua berbahasa Inggris";
      if (this.comicTypeFilterPills)
        this.comicTypeFilterPills.classList.remove("hidden");
      if (this.comicSearchBox18) this.comicSearchBox18.classList.add("hidden");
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

  updateLoadMoreButton(hasNext, isLoading = false) {
    this.hasNextPage = Boolean(hasNext);
    if (!this.comicLoadMoreWrap || !this.btnComicLoadMore) return;
    if (this.currentSource === "komiktap") {
      this.comicLoadMoreWrap.classList.add("hidden");
      return;
    }
    this.comicLoadMoreWrap.classList.toggle("hidden", !this.hasNextPage);
    this.btnComicLoadMore.disabled = isLoading;
    this.btnComicLoadMore.textContent = isLoading
      ? "Memuat halaman berikutnya..."
      : "Muat Lebih Banyak";
  }

  async loadCatalog() {
    await this.ensureServerPort();
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");
    if (this.comicSliderPopular) this.comicSliderPopular.innerHTML = "";
    if (this.comicGridLatest) this.comicGridLatest.innerHTML = "";
    this.currentPage = 1;
    this.updateLoadMoreButton(false);

    try {
      let data = null;
      if (this.currentSource === "bacakomik") {
        data = await this.api.bacakomikGetHome();
      } else if (this.currentSource === "comix") {
        data = await this.api.comixGetHome();
      } else if (this.currentSource === "doujindesu") {
        data = await this.api.doujindesuGetHome(1);
      } else if (this.currentSource === "nhentai") {
        data = await this.api.nhentaiGetHome(1);
      } else {
        data = await this.api.komiktapGetHome();
      }

      if (data?.captchaRequired) {
        this.renderPopularSlider([]);
        this.renderSourceVerificationPrompt(
          this.currentSource,
          this.comicGridLatest,
          data.challengeUrl,
          () => this.loadCatalog()
        );
        return;
      }

      this.popularComics = data?.popular || [];
      this.latestComics = data?.latest || [];
      this.renderPopularSlider(this.popularComics);
      this.renderLatestGrid(this.latestComics);
      const hasNext =
        this.currentSource === "bacakomik"
          ? this.latestComics.length >= 12
          : this.currentSource === "komiktap"
            ? false
            : Boolean(data?.hasNextPage || data?.hasNext);
      this.updateLoadMoreButton(hasNext);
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
    if (this.isAdultSource(this.currentSource)) return;
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");
    this.currentPage = 1;

    try {
      if (!this.currentTypeFilter) {
        if (this.comicLatestTitle)
          this.comicLatestTitle.textContent = "Rilis Episode Terbaru";
        if (this.latestComics && this.latestComics.length > 0) {
          this.renderLatestGrid(this.latestComics);
          this.updateLoadMoreButton(true);
        } else {
          await this.loadCatalog();
        }
      } else {
        if (this.comicLatestTitle)
          this.comicLatestTitle.textContent = `Daftar ${this.currentTypeFilter.toUpperCase()}`;
        const res =
          this.currentSource === "comix"
            ? await this.api.comixGetList({
                type: this.currentTypeFilter,
                page: 1,
              })
            : await this.api.bacakomikGetList({
                type: this.currentTypeFilter,
                page: 1,
              });
        this.renderLatestGrid(res.items || []);
        this.updateLoadMoreButton(Boolean(res.hasNext));
      }
    } catch (err) {
      console.error("Gagal memfilter katalog komik:", err);
    } finally {
      if (this.comicLoadingSpinner)
        this.comicLoadingSpinner.classList.add("hidden");
    }
  }

  async loadMoreCatalog() {
    if (this.isLoadingMore || !this.hasNextPage || this.currentSource === "komiktap")
      return;
    this.isLoadingMore = true;
    const nextPage = this.currentPage + 1;
    this.updateLoadMoreButton(true, true);

    try {
      let res = null;
      if (this.currentSource === "comix") {
        res = await this.api.comixGetList({
          type: this.currentTypeFilter,
          page: nextPage,
        });
      } else if (this.currentSource === "doujindesu") {
        const homePage = await this.api.doujindesuGetHome(nextPage);
        res = { items: homePage?.latest || [], hasNext: Boolean(homePage?.hasNext) };
      } else if (this.currentSource === "nhentai") {
        const homePage = await this.api.nhentaiGetHome(nextPage);
        res = { items: homePage?.latest || [], hasNext: Boolean(homePage?.hasNext) };
      } else {
        res = await this.api.bacakomikGetList({
          type: this.currentTypeFilter,
          page: nextPage,
        });
      }
      const newItems = res?.items || [];
      if (newItems.length > 0 && this.comicGridLatest) {
        newItems.forEach((item) => {
          const card = this.createComicCard(item);
          this.comicGridLatest.appendChild(card);
        });
        this.currentPage = nextPage;
      }
      this.updateLoadMoreButton(Boolean(res?.hasNext && newItems.length > 0), false);
    } catch (err) {
      console.error("Gagal memuat halaman komik berikutnya:", err);
      this.updateLoadMoreButton(true, false);
    } finally {
      this.isLoadingMore = false;
    }
  }

  async searchKomiktap(query) {
    if (this.comicLoadingSpinner)
      this.comicLoadingSpinner.classList.remove("hidden");
    try {
      let res;
      if (this.currentSource === "doujindesu") {
        res = await this.api.doujindesuSearch(query, 1);
      } else if (this.currentSource === "nhentai") {
        res = await this.api.nhentaiSearch(query, 1);
      } else {
        res = await this.api.komiktapSearch(query);
      }
      if (this.comicLatestTitle)
        this.comicLatestTitle.textContent = `Hasil Pencarian 18+: "${query}"`;
      if (res?.captchaRequired) {
        this.renderSourceVerificationPrompt(
          this.currentSource,
          this.comicGridLatest,
          res.challengeUrl,
          () => this.searchKomiktap(query)
        );
        return;
      }
      this.renderLatestGrid(res?.items || []);
    } catch (err) {
      console.error("Gagal mencari di sumber 18+:", err);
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

    const itemSource = item.source || this.currentSource;
    const typeClass = (item.type || "manga").toLowerCase();
    const typeLabel =
      item.type || (this.isAdultSource(itemSource) ? "18+" : "Manga");
    const sourceLabels = {
      komiktap: "Komiktap",
      doujindesu: "Doujindesu 18+",
      nhentai: "NHentai 18+",
      comix: "Comix (EN)",
      bacakomik: "BacaKomik",
    };
    const sourceLabel = sourceLabels[itemSource] || "BacaKomik";
    const rawPoster = item.poster || "styles/placeholder-poster.png";
    const poster = this.getProxiedImageUrl(rawPoster, itemSource);
    const latestCh = item.latestChapter ? item.latestChapter : "";
    const refAttr = (itemSource === "comix" || itemSource === "nhentai") ? 'referrerpolicy="no-referrer"' : "";

    card.innerHTML = `
      <div class="comic-card-cover-wrap">
        <img class="comic-card-cover" src="${this.escapeHtml(poster)}" alt="${this.escapeHtml(item.title)}" loading="lazy" ${refAttr} onerror="this.src='styles/placeholder-poster.png'">
        <span class="comic-card-type-tag ${typeClass}">${typeLabel}</span>
        ${latestCh ? `<div class="comic-card-latest-ch"><span>${latestCh}</span></div>` : ""}
      </div>
      <div class="comic-card-info">
        <h4 class="comic-card-title" title="${this.escapeHtml(item.title)}">${this.escapeHtml(item.title)}</h4>
        <div class="comic-card-subtitle">
          <span>${sourceLabel}</span>
          <span>${item.updatedAt || ""}</span>
        </div>
      </div>
    `;

    card._comicItem = item;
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
    if (!this.comicDetailModalOverlay || !item) return;
    const reqId = (this._detailRequestId = (this._detailRequestId || 0) + 1);
    this.currentDetailComic = item;

    // Reset penuh isi modal segera agar komik sebelumnya tidak tersisa saat berpindah antar komik/source
    if (this.comicDetailBody) this.comicDetailBody.scrollTop = 0;
    if (this.comicDetailTitle) this.comicDetailTitle.textContent = item.title || "Memuat Komik...";
    if (this.comicDetailPoster)
      this.comicDetailPoster.src =
        item.poster || "styles/placeholder-poster.png";
    if (this.comicDetailBadges)
      this.comicDetailBadges.innerHTML =
        '<span class="comic-badge-item">Memuat...</span>';
    if (this.comicDetailSynopsis)
      this.comicDetailSynopsis.textContent =
        "Memuat informasi detail dan daftar chapter...";
    if (this.comicChaptersCountLabel)
      this.comicChaptersCountLabel.textContent = "Daftar Chapter";
    if (this.labelComicReadBtn)
      this.labelComicReadBtn.textContent = "Memuat...";
    if (this.btnComicStartRead) {
      this.btnComicStartRead.disabled = true;
      this.btnComicStartRead.onclick = null;
    }
    if (this.comicChaptersGrid)
      this.comicChaptersGrid.innerHTML =
        '<div style="padding: 20px; color: var(--text-muted);">Mengambil daftar chapter...</div>';
    if (this.inputFilterChapters) this.inputFilterChapters.value = "";

    this.comicDetailModalOverlay.classList.remove("hidden");

    try {
      const targetSource = item.source || this.currentSource;
      let detail;
      if (targetSource === "komiktap") {
        detail = await this.api.komiktapGetDetail(item.slug || item.url);
      } else if (targetSource === "doujindesu") {
        detail = await this.api.doujindesuGetDetail(item.slug || item.url);
      } else if (targetSource === "nhentai") {
        detail = await this.api.nhentaiGetDetail(item.slug || item.url);
      } else if (targetSource === "comix") {
        detail = await this.api.comixGetDetail(item.slug || item.url);
      } else {
        detail = await this.api.bacakomikGetDetail(item.slug || item.url);
      }

      if (reqId !== this._detailRequestId) return;

      this.currentDetailComic = { ...item, ...detail, source: detail.source || targetSource };

      if (this.comicDetailTitle)
        this.comicDetailTitle.textContent = detail.title || item.title;
      if (this.comicDetailPoster && detail.poster)
        this.comicDetailPoster.src = this.getProxiedImageUrl(detail.poster, detail.source || targetSource);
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

      // Jika sumber meminta verifikasi Cloudflare Turnstile, tampilkan tombol verifikasi interaktif yang jujur
      if (detail.captchaRequired && (!detail.chapters || detail.chapters.length === 0)) {
        if (this.labelComicReadBtn)
          this.labelComicReadBtn.textContent = "Verifikasi Diperlukan";
        if (this.comicChaptersCountLabel)
          this.comicChaptersCountLabel.textContent = "Daftar Chapter (Menunggu Verifikasi)";
        this.renderSourceVerificationPrompt(targetSource, this.comicChaptersGrid, detail.challengeUrl || item.url, () => {
          this.openDetailModal(item);
        });
        return;
      }

      // Action Button: Mulai atau Lanjutkan Membaca
      const savedList = this.getContinueReadingList();
      const targetSlug = detail.slug || item.slug;
      const targetSrc = detail.source || item.source || this.currentSource;
      const existing = savedList.find(
        (s) => s.mangaSlug === targetSlug && s.source === targetSrc,
      );

      if (existing) {
        if (this.labelComicReadBtn)
          this.labelComicReadBtn.textContent = `Lanjut ${existing.chapterTitle || `Ch. ${existing.chapterNum}`}`;
        if (this.btnComicStartRead) {
          this.btnComicStartRead.disabled = false;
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
          this.btnComicStartRead.disabled = false;
          this.btnComicStartRead.onclick = () => {
            this.closeDetailModal();
            this.currentReadingComic = this.currentDetailComic;
            this.openChapterInReader(firstChapter.url, firstChapter.title);
          };
        }
      } else {
        if (this.labelComicReadBtn)
          this.labelComicReadBtn.textContent = "Chapter Tidak Tersedia";
      }

      // Chapters List
      if (this.comicChaptersCountLabel) {
        this.comicChaptersCountLabel.textContent = `Daftar Chapter (${detail.chaptersCount || (detail.chapters ? detail.chapters.length : 0)})`;
      }
      this.renderDetailChapters(detail.chapters || []);
    } catch (err) {
      if (reqId !== this._detailRequestId) return;
      console.error("Gagal memuat detail komik:", err);
      const errMsg = String(err.message || err);
      if (/CAPTCHA_REQUIRED|captcha_required/i.test(errMsg)) {
        const capSource = /DOUJINDESU/i.test(errMsg) ? "doujindesu" : (/NHENTAI/i.test(errMsg) ? "nhentai" : "comix");
        this.renderSourceVerificationPrompt(capSource, this.comicChaptersGrid, item.url, () => {
          this.openDetailModal(item);
        });
        return;
      }
      if (this.comicDetailSynopsis)
        this.comicDetailSynopsis.textContent =
          "Gagal memuat detail komik dari server.";
      if (this.comicChaptersGrid)
        this.comicChaptersGrid.innerHTML =
          '<div style="padding: 20px; color: #f87171;">Gagal mengambil daftar chapter.</div>';
    }
  }

  renderComixVerificationPrompt(containerEl, challengeUrl, onVerifiedRetry) {
    this.renderSourceVerificationPrompt("comix", containerEl, challengeUrl, onVerifiedRetry);
  }

  renderSourceVerificationPrompt(source, containerEl, challengeUrl, onVerifiedRetry) {
    if (!containerEl) return;
    const labels = {
      comix: { title: "Comix", url: "https://comix.ws", fn: () => this.api?.comixOpenChallenge?.(challengeUrl || "https://comix.ws") },
      doujindesu: { title: "Doujindesu", url: "https://doujindesu.tv", fn: () => this.api?.doujindesuOpenChallenge?.(challengeUrl || "https://doujindesu.tv") },
      nhentai: { title: "NHentai", url: "https://nhentai.net", fn: () => this.api?.nhentaiOpenChallenge?.(challengeUrl || "https://nhentai.net") },
    };
    const cfg = labels[source] || labels.comix;
    containerEl.innerHTML = "";
    const banner = document.createElement("div");
    banner.className = "comic-verify-banner";
    banner.innerHTML = `
      <strong>Verifikasi Diperlukan untuk ${cfg.title}</strong>
      <p>${cfg.title} memproteksi akses dengan Cloudflare challenge. Klik tombol di bawah untuk membuka jendela verifikasi resmi, selesaikan verifikasi human, lalu konten akan dimuat otomatis.</p>
      <button type="button" class="btn-comic-primary">Buka Verifikasi ${cfg.title}</button>
    `;
    const btn = banner.querySelector("button");
    btn.addEventListener("click", async () => {
      btn.disabled = true;
      btn.textContent = "Menunggu verifikasi...";
      try {
        const res = await cfg.fn();
        if (res && res.verified && typeof onVerifiedRetry === "function") {
          onVerifiedRetry();
          return;
        }
      } catch (e) {}
      btn.disabled = false;
      btn.textContent = `Buka Verifikasi ${cfg.title}`;
    });
    containerEl.appendChild(banner);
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
    this._detailRequestId = (this._detailRequestId || 0) + 1;
    if (this.btnComicStartRead) {
      this.btnComicStartRead.onclick = null;
    }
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
    this._resetImageLoadQueue();
    if (this.failedPageWrappers) {
      this.failedPageWrappers.clear();
      this.updateFailedPagesHud();
    }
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

  async ensureServerPort() {
    if (!this.serverPort && this.api && typeof this.api.getServerPort === "function") {
      try {
        this.serverPort = await this.api.getServerPort();
      } catch (e) {}
    }
    return this.serverPort;
  }

  getSourceReferer(source) {
    if (source === "komiktap") return "https://komiktap.info/";
    if (source === "doujindesu") return "https://doujin.desu.xxx/";
    if (source === "comix" || source === "nhentai") return "";
    return "https://bacakomik.my/";
  }

  getProxiedImageUrl(rawUrl, source = "") {
    if (!rawUrl || !/^https?:\/\//i.test(rawUrl)) return rawUrl || "";
    if (!this.serverPort) return rawUrl;
    if (["nhentai", "doujindesu", "komiktap"].includes(source)) {
      const ref = this.getSourceReferer(source);
      return `http://127.0.0.1:${this.serverPort}/image-proxy?url=${encodeURIComponent(rawUrl)}${ref ? `&referer=${encodeURIComponent(ref)}` : ""}`;
    }
    return rawUrl;
  }

  _resetImageLoadQueue() {
    this._imgSessionToken++;
    this._imgLoadQueue = [];
    this._imgActiveLoads = 0;
  }

  _enqueuePageImageLoad(taskFn) {
    const token = this._imgSessionToken;
    this._imgLoadQueue.push({ taskFn, token });
    this._drainImageLoadQueue();
  }

  _drainImageLoadQueue() {
    while (this._imgActiveLoads < this._imgMaxConcurrency && this._imgLoadQueue.length > 0) {
      const { taskFn, token } = this._imgLoadQueue.shift();
      if (token !== this._imgSessionToken) continue;
      this._imgActiveLoads++;
      Promise.resolve()
        .then(() => taskFn(() => {
          this._imgActiveLoads = Math.max(0, this._imgActiveLoads - 1);
          this._drainImageLoadQueue();
        }))
        .catch(() => {
          this._imgActiveLoads = Math.max(0, this._imgActiveLoads - 1);
          this._drainImageLoadQueue();
        });
    }
  }

  updateFailedPagesHud() {
    if (!this.btnComicReloadFailed) return;
    const count = this.failedPageWrappers ? this.failedPageWrappers.size : 0;
    this.btnComicReloadFailed.classList.toggle("hidden", count === 0);
    if (this.labelComicReloadFailed) {
      this.labelComicReloadFailed.textContent =
        count > 0 ? `Muat Ulang Gagal (${count})` : "Muat Ulang Gagal";
    }
  }

  reloadAllFailedPages() {
    if (!this.failedPageWrappers || this.failedPageWrappers.size === 0) return;
    const wrappers = Array.from(this.failedPageWrappers);
    wrappers.forEach((wrapper) => {
      if (typeof wrapper._retryLoad === "function") {
        wrapper._retryLoad(true);
      }
    });
  }

  createComicPageElement(imgSrc, fallbacks, meta) {
    const wrapper = document.createElement("div");
    wrapper.className = "comic-page-wrapper";

    const skeleton = document.createElement("div");
    skeleton.className = "comic-page-skeleton";
    skeleton.textContent = `Memuat halaman ${meta.pageIndex}/${meta.totalPages}...`;
    wrapper.appendChild(skeleton);

    const img = document.createElement("img");
    img.className = "comic-page-img";
    img.setAttribute("data-chapter-url", meta.chapterUrl);
    img.setAttribute("data-chapter-num", meta.chapterNum);
    img.setAttribute("data-chapter-title", meta.chapterTitle);
    img.setAttribute("data-page-index", String(meta.pageIndex));
    img.setAttribute("data-total-pages", String(meta.totalPages));
    img.alt = `${meta.chapterTitle || "Halaman"} - ${meta.pageIndex}`;
    img.loading = "eager";
    if (meta.noReferer || meta.source === "comix") {
      img.referrerPolicy = "no-referrer";
    }

    const errorBox = document.createElement("div");
    errorBox.className = "comic-page-error hidden";
    errorBox.innerHTML = `
      <span>Halaman ${meta.pageIndex} gagal dimuat dari CDN.</span>
      <button type="button" class="btn-comic-page-retry">Muat Ulang Halaman</button>
    `;

    // Susun kandidat URL: untuk sumber DoH (NHentai/Doujindesu/Komiktap) utamakan /image-proxy agar bebas SSL DPI -183
    const candidates = [];
    if (this.serverPort && /^https?:\/\//i.test(imgSrc) && ["nhentai", "doujindesu", "komiktap"].includes(meta.source)) {
      candidates.push(this.getProxiedImageUrl(imgSrc, meta.source));
    }
    candidates.push(imgSrc);
    if (!imgSrc.startsWith("data:")) {
      const sep = imgSrc.includes("?") ? "&" : "?";
      candidates.push(`${imgSrc}${sep}_retry=1`);
    }
    if (Array.isArray(fallbacks)) {
      fallbacks.forEach((fb) => {
        if (fb && !candidates.includes(fb)) candidates.push(fb);
      });
    }

    let attemptIdx = 0;
    let releaseQueueSlot = null;
    const finishSlot = () => {
      if (releaseQueueSlot) {
        const fn = releaseQueueSlot;
        releaseQueueSlot = null;
        fn();
      }
    };

    const tryLoad = async (resetToStart = false) => {
      if (resetToStart) {
        attemptIdx = 0;
        wrapper.classList.remove("is-error", "is-loaded");
        errorBox.classList.add("hidden");
        this.failedPageWrappers.delete(wrapper);
        this.updateFailedPagesHud();
      }

      if (attemptIdx < candidates.length) {
        img.src = candidates[attemptIdx];
        return;
      }

      // Final fallback via localhost mediaServer /image-proxy
      if (attemptIdx === candidates.length) {
        const port = await this.ensureServerPort();
        if (port && /^https?:\/\//i.test(imgSrc)) {
          const ref = this.getSourceReferer(meta.source);
          const proxyUrl = `http://127.0.0.1:${port}/image-proxy?url=${encodeURIComponent(imgSrc)}${ref ? `&referer=${encodeURIComponent(ref)}` : ""}&_t=${Date.now()}`;
          img.src = proxyUrl;
          return;
        }
      }

      // Semua percobaan gagal
      wrapper.classList.add("is-error");
      errorBox.classList.remove("hidden");
      this.failedPageWrappers.add(wrapper);
      this.updateFailedPagesHud();
      finishSlot();
    };

    wrapper._retryLoad = tryLoad;

    img.addEventListener("load", () => {
      wrapper.classList.remove("is-error");
      wrapper.classList.add("is-loaded");
      errorBox.classList.add("hidden");
      this.failedPageWrappers.delete(wrapper);
      this.updateFailedPagesHud();
      finishSlot();
      if (this.autoScrollRunning && this.autoScrollAdaptive) {
        this.analyzePageTextProfile(img, imgSrc).catch(() => {});
      }
    });

    img.addEventListener("error", () => {
      attemptIdx++;
      tryLoad(false);
    });

    const retryBtn = errorBox.querySelector(".btn-comic-page-retry");
    if (retryBtn) {
      retryBtn.addEventListener("click", () => {
        tryLoad(true);
      });
    }

    wrapper.appendChild(img);
    wrapper.appendChild(errorBox);

    if (this.pageIntersectionObserver) {
      this.pageIntersectionObserver.observe(img);
    }

    if (imgSrc.startsWith("data:")) {
      tryLoad(false);
    } else {
      this._enqueuePageImageLoad((done) => {
        releaseQueueSlot = done;
        tryLoad(false);
      });
    }
    return wrapper;
  }

  async fetchChapterBySource(source, chapterUrl) {
    if (source === "komiktap") {
      return await this.api.komiktapGetChapter(chapterUrl);
    }
    if (source === "doujindesu") {
      return await this.api.doujindesuGetChapter(chapterUrl);
    }
    if (source === "nhentai") {
      return await this.api.nhentaiGetChapter(chapterUrl);
    }
    if (source === "comix") {
      return await this.api.comixGetChapter(chapterUrl);
    }
    return await this.api.bacakomikGetChapter(chapterUrl);
  }

  renderChapterPages(chapterBlock, data, chapterUrl, chapterTitle) {
    const totalPages = (data.images || []).length;
    const fallbacksArr = Array.isArray(data.imageFallbacks) ? data.imageFallbacks : [];
    const source = data.source || (this.currentReadingComic && this.currentReadingComic.source) || this.currentSource;

    (data.images || []).forEach((imgSrc, idx) => {
      const pageEl = this.createComicPageElement(imgSrc, fallbacksArr[idx] || [], {
        chapterUrl,
        chapterNum: data.number || "",
        chapterTitle: data.title || chapterTitle || "",
        pageIndex: idx + 1,
        totalPages,
        source,
        noReferer: Boolean(data.noReferer)
      });
      chapterBlock.appendChild(pageEl);
    });
  }

  async appendChapterBlock(chapterUrl, chapterTitle = "", targetPageIndex = 1) {
    if (this.loadedChapterUrls.has(chapterUrl)) return;
    this.loadedChapterUrls.add(chapterUrl);
    this.isLoadingNextChapter = true;
    if (this.comicNextLoader) this.comicNextLoader.classList.remove("hidden");

    try {
      await this.ensureServerPort();
      const activeSource =
        (this.currentReadingComic && this.currentReadingComic.source) ||
        this.currentSource;
      const data = await this.fetchChapterBySource(activeSource, chapterUrl);

      // Simpan metadata komik jika belum ada
      if (!this.currentReadingComic) {
        this.currentReadingComic = {
          title: data.comicTitle || "Komik",
          slug: data.comicSlug,
          url: data.comicUrl,
          poster: "",
          source: data.source || activeSource,
        };
      }

      // Update HUD Info
      if (this.comicReaderHudTitle)
        this.comicReaderHudTitle.textContent =
          this.currentReadingComic.title || data.comicTitle || "Komik";
      if (this.comicReaderHudChapter)
        this.comicReaderHudChapter.textContent = data.title || chapterTitle;

      // Update Dropdown Selector jika chapterList tersedia (atau dari detail modal)
      const selectChapters =
        data.chapterList && data.chapterList.length > 0
          ? data.chapterList
          : (this.currentDetailComic?.chapters || []);
      this.populateChapterSelect(selectChapters, chapterUrl);

      // Buat Block Kontainer Chapter
      const chapterBlock = document.createElement("div");
      chapterBlock.className = "comic-chapter-block";
      chapterBlock.setAttribute("data-chapter-url", chapterUrl);
      chapterBlock.setAttribute("data-chapter-num", data.number || "");
      chapterBlock.setAttribute(
        "data-chapter-title",
        data.title || chapterTitle,
      );

      const totalPages = (data.images || []).length;
      this.renderChapterPages(chapterBlock, data, chapterUrl, chapterTitle);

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
      const errMsg = String(err.message || err);
      if (/CAPTCHA_REQUIRED|captcha_required/i.test(errMsg) && this.comicImagesContainer) {
        this.loadedChapterUrls.delete(chapterUrl);
        const capSource = /DOUJINDESU/i.test(errMsg) ? "doujindesu" : (/NHENTAI/i.test(errMsg) ? "nhentai" : "comix");
        this.renderSourceVerificationPrompt(capSource, this.comicImagesContainer, chapterUrl, () => {
          this.appendChapterBlock(chapterUrl, chapterTitle, targetPageIndex);
        });
      }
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

      // Hentikan observer untuk gambar yang dihapus & bersihkan failedPageWrappers
      if (oldestChapter.el) {
        if (this.pageIntersectionObserver) {
          const imgs = oldestChapter.el.querySelectorAll(".comic-page-img");
          imgs.forEach((im) => this.pageIntersectionObserver.unobserve(im));
        }
        if (this.failedPageWrappers) {
          oldestChapter.el.querySelectorAll(".comic-page-wrapper").forEach((w) => {
            this.failedPageWrappers.delete(w);
          });
          this.updateFailedPagesHud();
        }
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
      await this.ensureServerPort();
      const activeSource =
        (this.currentReadingComic && this.currentReadingComic.source) ||
        this.currentSource;
      const data = await this.fetchChapterBySource(activeSource, prevUrl);
      this.loadedChapterUrls.add(prevUrl);

      const chapterBlock = document.createElement("div");
      chapterBlock.className = "comic-chapter-block";
      chapterBlock.setAttribute("data-chapter-url", prevUrl);
      chapterBlock.setAttribute("data-chapter-num", data.number || "");
      chapterBlock.setAttribute("data-chapter-title", data.title || "");

      const totalPages = (data.images || []).length;
      this.renderChapterPages(chapterBlock, data, prevUrl, data.title || "");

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
      const isMenuOpen =
        (this.comicViewModeMenu && !this.comicViewModeMenu.classList.contains("hidden")) ||
        (this.comicAutoScrollMenu && !this.comicAutoScrollMenu.classList.contains("hidden"));
      if (this.isReaderActive && this.comicReaderHud && !isMenuOpen) {
        this.comicReaderHud.classList.add("hud-hidden");
      }
    }, 3200);
  }

  restoreReaderViewPreferences() {
    const savedMode = localStorage.getItem("keiol_comic_view_mode") || "width-standard";
    const targetMode = this.widthModes.includes(savedMode) ? savedMode : "width-standard";
    this.setReaderViewMode(targetMode, false);
    this.setAutoScrollSpeed(this.autoScrollSpeed, false);
    this.updateAutoScrollHudState(0);
  }

  toggleViewModeMenu() {
    if (!this.comicViewModeMenu) return;
    const isHidden = this.comicViewModeMenu.classList.contains("hidden");
    if (isHidden) {
      this.closeAutoScrollMenu();
      this.comicViewModeMenu.classList.remove("hidden");
      if (this.comicViewModeDropdown) this.comicViewModeDropdown.classList.add("is-open");
      if (this.btnComicReaderWidth) this.btnComicReaderWidth.setAttribute("aria-expanded", "true");
      clearTimeout(this.hudHideTimer);
    } else {
      this.closeViewModeMenu();
    }
  }

  closeViewModeMenu() {
    if (this.comicViewModeMenu) this.comicViewModeMenu.classList.add("hidden");
    if (this.comicViewModeDropdown) this.comicViewModeDropdown.classList.remove("is-open");
    if (this.btnComicReaderWidth) this.btnComicReaderWidth.setAttribute("aria-expanded", "false");
  }

  isPageStepNavigationEnabled() {
    return this.pageStepNavPref === "1";
  }

  syncPageStepCheckboxState() {
    if (!this.chkComicPageStepNav) return;
    this.chkComicPageStepNav.checked = this.isPageStepNavigationEnabled();
  }

  syncPageSnapClass() {
    if (!this.comicReaderView) return;
    const shouldSnap = this.isPageStepNavigationEnabled() && !this.autoScrollRunning;
    this.comicReaderView.classList.toggle("is-page-snap", shouldSnap);
  }

  setReaderViewMode(mode, persist = true) {
    if (!this.comicReaderCanvas) return;
    const idx = this.widthModes.indexOf(mode);
    const resolvedIdx = idx >= 0 ? idx : 1;
    const targetClass = this.widthModes[resolvedIdx];

    this.currentWidthIndex = resolvedIdx;
    this.widthModes.forEach((cls) => this.comicReaderCanvas.classList.remove(cls));
    this.comicReaderCanvas.classList.add(targetClass);

    const isPageMode = targetClass === "view-page";
    if (this.comicReaderView) {
      this.comicReaderView.classList.toggle("is-page-mode", isPageMode);
    }

    if (this.labelComicWidth) {
      this.labelComicWidth.textContent = this.widthLabels[resolvedIdx];
    }

    if (this.comicViewModeMenu) {
      this.comicViewModeMenu.querySelectorAll(".comic-dropdown-option[data-view-mode]").forEach((opt) => {
        opt.classList.toggle("active", opt.getAttribute("data-view-mode") === targetClass);
      });
    }

    if (persist) {
      localStorage.setItem("keiol_comic_view_mode", targetClass);
    }

    this.syncPageStepCheckboxState();
    this.syncPageSnapClass();

    // Posisikan ulang ke halaman aktif jika beralih ke mode Satu Halaman
    if (isPageMode && this.isReaderActive && this.activePageTracker?.pageIndex) {
      const targetImg = this.comicImagesContainer?.querySelector(
        `img.comic-page-img[data-chapter-url="${CSS.escape(this.activePageTracker.chapterUrl || '')}"][data-page-index="${this.activePageTracker.pageIndex}"]`,
      );
      const targetWrap = targetImg?.closest(".comic-page-wrapper");
      if (targetWrap && this.comicReaderView) {
        this.comicReaderView.scrollTo({ top: targetWrap.offsetTop, behavior: "auto" });
      }
    }
  }

  /* ==========================================================================
     Text-Density Adaptive Auto-Scroll
     ========================================================================== */
  toggleAutoScrollMenu() {
    if (!this.comicAutoScrollMenu) return;
    const isHidden = this.comicAutoScrollMenu.classList.contains("hidden");
    if (isHidden) {
      this.closeViewModeMenu();
      this.comicAutoScrollMenu.classList.remove("hidden");
      if (this.comicAutoScrollDropdown) this.comicAutoScrollDropdown.classList.add("is-open");
      if (this.btnComicAutoScrollMenu) this.btnComicAutoScrollMenu.setAttribute("aria-expanded", "true");
      clearTimeout(this.hudHideTimer);
    } else {
      this.closeAutoScrollMenu();
    }
  }

  closeAutoScrollMenu() {
    if (this.comicAutoScrollMenu) this.comicAutoScrollMenu.classList.add("hidden");
    if (this.comicAutoScrollDropdown) this.comicAutoScrollDropdown.classList.remove("is-open");
    if (this.btnComicAutoScrollMenu) this.btnComicAutoScrollMenu.setAttribute("aria-expanded", "false");
  }

  setAutoScrollSpeed(speedVal, persist = true) {
    const allowed = [0.6, 1, 1.4, 2];
    const parsed = Number(speedVal);
    const chosen = allowed.includes(parsed) ? parsed : 1;
    this.autoScrollSpeed = chosen;

    if (persist) {
      localStorage.setItem("keiol_comic_autoscroll_speed", String(chosen));
    }
    if (this.comicAutoScrollMenu) {
      this.comicAutoScrollMenu.querySelectorAll(".comic-dropdown-option[data-autoscroll-speed]").forEach((opt) => {
        const optVal = parseFloat(opt.getAttribute("data-autoscroll-speed") || "1");
        opt.classList.toggle("active", Math.abs(optVal - chosen) < 0.01);
      });
    }
    this.updateAutoScrollHudState(this._smoothedTextDensity);
  }

  toggleAutoScroll() {
    if (this.autoScrollRunning) {
      this.stopAutoScroll();
    } else {
      this.startAutoScroll();
    }
  }

  startAutoScroll() {
    if (!this.isReaderActive || !this.comicReaderView) return;
    if (this.autoScrollRunning) return;

    this.autoScrollRunning = true;
    this._autoScrollLastTs = 0;
    this._autoScrollFracY = 0;
    this._autoScrollManualHoldUntil = 0;
    this.syncPageSnapClass();
    this.updateAutoScrollHudState(this._smoothedTextDensity);

    if (this.autoScrollAdaptive && this.comicImagesContainer) {
      this.comicImagesContainer.querySelectorAll("img.comic-page-img").forEach((imgEl) => {
        if (imgEl.complete && imgEl.naturalWidth > 0 && !imgEl._textDensityProfile) {
          this.analyzePageTextProfile(imgEl, imgEl.currentSrc || imgEl.src).catch(() => {});
        }
      });
    }

    const tick = (ts) => {
      if (!this.autoScrollRunning || !this.isReaderActive || !this.comicReaderView) return;
      this._stepAutoScrollFrame(ts);
      this._autoScrollRafId = requestAnimationFrame(tick);
    };
    this._autoScrollRafId = requestAnimationFrame(tick);
  }

  stopAutoScroll() {
    this.autoScrollRunning = false;
    if (this._autoScrollRafId !== null) {
      cancelAnimationFrame(this._autoScrollRafId);
      this._autoScrollRafId = null;
    }
    this._autoScrollLastTs = 0;
    this._autoScrollFracY = 0;
    this.syncPageSnapClass();
    this.updateAutoScrollHudState(0);
  }

  computeAdaptiveSpeedMultiplier(densityScore) {
    if (!this.autoScrollAdaptive) return 1.0;
    const clamped = Math.max(0, Math.min(1, Number(densityScore) || 0));
    if (clamped <= 0.08) return 1.05;
    return Math.max(0.35, 1.08 - clamped * 0.86);
  }

  analyzeCanvasTextDensity(imageData, width, height, bandCount = 24) {
    if (!imageData || !width || !height) {
      return { bands: new Float32Array(bandCount), avgScore: 0 };
    }
    const data = imageData.data || imageData;
    const bands = new Float32Array(bandCount);
    const bandHeight = Math.max(1, height / bandCount);

    for (let b = 0; b < bandCount; b++) {
      const yStart = Math.floor(b * bandHeight);
      const yEnd = Math.min(height - 1, Math.floor((b + 1) * bandHeight));
      if (yEnd <= yStart) continue;

      let totalSamples = 0;
      let inkTransitions = 0;
      let brightPixels = 0;

      for (let y = yStart; y < yEnd; y++) {
        let prevLum = -1;
        for (let x = 0; x < width; x++) {
          const idx = (y * width + x) * 4;
          const r = data[idx];
          const g = data[idx + 1];
          const bl = data[idx + 2];
          const lum = 0.299 * r + 0.587 * g + 0.114 * bl;
          const maxCh = Math.max(r, g, bl);
          const minCh = Math.min(r, g, bl);

          if (lum >= 195 && (maxCh - minCh) <= 38) {
            brightPixels++;
          }
          if (prevLum >= 0) {
            const diff = Math.abs(lum - prevLum);
            const hi = Math.max(lum, prevLum);
            const lo = Math.min(lum, prevLum);
            // Kontras goresan huruf kecil pada gelembung dialog atau kotak teks
            if (diff > 52 && ((lo < 155 && hi > 170) || diff > 110)) {
              inkTransitions++;
            }
          }
          prevLum = lum;
          totalSamples++;
        }
      }

      if (totalSamples > 0) {
        const edgeRatio = inkTransitions / totalSamples;
        const brightRatio = brightPixels / totalSamples;
        // Bobot transisi huruf + area gelembung terang; gutter putih polos (edgeRatio ~ 0) tetap 0
        const edgeSignal = Math.min(1, edgeRatio / 0.085);
        const bubbleBoost = brightRatio > 0.22 && edgeRatio > 0.008 ? Math.min(0.28, brightRatio * 0.35) : 0;
        bands[b] = edgeRatio < 0.004 ? 0 : Math.min(1, edgeSignal * 0.85 + bubbleBoost);
      }
    }

    // Haluskan kurva antar pita vertikal agar transisi kecepatan terasa natural
    const smoothed = new Float32Array(bandCount);
    let sum = 0;
    for (let i = 0; i < bandCount; i++) {
      const prev = bands[Math.max(0, i - 1)];
      const cur = bands[i];
      const next = bands[Math.min(bandCount - 1, i + 1)];
      smoothed[i] = prev * 0.25 + cur * 0.5 + next * 0.25;
      sum += smoothed[i];
    }

    return {
      bands: smoothed,
      avgScore: bandCount > 0 ? sum / bandCount : 0,
    };
  }

  async analyzePageTextProfile(imgEl, cacheKey = "") {
    if (!imgEl || !imgEl.naturalWidth || !imgEl.naturalHeight) return null;
    if (imgEl._textDensityProfile) return imgEl._textDensityProfile;

    const key = cacheKey || imgEl.currentSrc || imgEl.src || "";
    if (key && this.pageTextProfileCache.has(key)) {
      imgEl._textDensityProfile = this.pageTextProfileCache.get(key);
      return imgEl._textDensityProfile;
    }

    if (imgEl._analyzingTextProfile) return null;
    imgEl._analyzingTextProfile = true;

    const sampleFromImage = (sourceImg) => {
      const sampleW = 144;
      const aspect = sourceImg.naturalHeight / Math.max(1, sourceImg.naturalWidth);
      const sampleH = Math.max(36, Math.min(840, Math.round(sampleW * aspect)));
      const canvas = document.createElement("canvas");
      canvas.width = sampleW;
      canvas.height = sampleH;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(sourceImg, 0, 0, sampleW, sampleH);
      const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
      const bandCount = Math.max(12, Math.min(36, Math.round(sampleH / 28)));
      return this.analyzeCanvasTextDensity(imgData, sampleW, sampleH, bandCount);
    };

    try {
      let profile = null;
      try {
        profile = sampleFromImage(imgEl);
      } catch (_taintErr) {
        // Fallback CORS-clean melalui proxy lokal VidPlayer saat gambar berasal dari CDN eksternal
        const srcUrl = imgEl.currentSrc || imgEl.src;
        const port = await this.ensureServerPort();
        if (srcUrl && port && /^https?:/i.test(srcUrl)) {
          const proxySrc = srcUrl.includes("/image-proxy")
            ? srcUrl
            : `http://127.0.0.1:${port}/image-proxy?url=${encodeURIComponent(srcUrl)}`;
          profile = await new Promise((resolve) => {
            const probe = new Image();
            probe.crossOrigin = "anonymous";
            probe.onload = () => {
              try {
                resolve(sampleFromImage(probe));
              } catch (_) {
                resolve(null);
              }
            };
            probe.onerror = () => resolve(null);
            probe.src = proxySrc;
          });
        }
      }

      if (profile) {
        imgEl._textDensityProfile = profile;
        if (key) {
          if (this.pageTextProfileCache.size > 120) {
            const firstKey = this.pageTextProfileCache.keys().next().value;
            this.pageTextProfileCache.delete(firstKey);
          }
          this.pageTextProfileCache.set(key, profile);
        }
      }
      return profile;
    } finally {
      imgEl._analyzingTextProfile = false;
    }
  }

  sampleCurrentViewportTextDensity() {
    if (!this.comicReaderView || !this.comicImagesContainer) return 0;
    const viewRect = this.comicReaderView.getBoundingClientRect();
    const probeY = viewRect.top + viewRect.height * 0.42;
    const imgs = this.comicImagesContainer.querySelectorAll("img.comic-page-img");

    for (const img of imgs) {
      const rect = img.getBoundingClientRect();
      if (rect.height <= 0) continue;
      if (rect.bottom < viewRect.top) continue;
      if (rect.top > viewRect.bottom) break;

      if (probeY >= rect.top - 24 && probeY <= rect.bottom + 24) {
        if (!img._textDensityProfile && img.complete && img.naturalWidth > 0) {
          this.analyzePageTextProfile(img, img.currentSrc || img.src).catch(() => {});
          return 0.18;
        }
        const profile = img._textDensityProfile;
        if (profile && profile.bands && profile.bands.length > 0) {
          const relY = Math.max(0, Math.min(0.999, (probeY - rect.top) / Math.max(1, rect.height)));
          const bandIdx = Math.floor(relY * profile.bands.length);
          return profile.bands[bandIdx] || 0;
        }
        break;
      }
    }
    return 0.1;
  }

  updateAutoScrollHudState(densityScore = 0) {
    if (!this.btnComicAutoScroll || !this.labelComicAutoScroll) return;
    const playIcon = this.btnComicAutoScroll.querySelector(".icon-autoscroll-play");
    const pauseIcon = this.btnComicAutoScroll.querySelector(".icon-autoscroll-pause");

    this.btnComicAutoScroll.classList.toggle("is-playing", this.autoScrollRunning);
    const isDense = this.autoScrollRunning && this.autoScrollAdaptive && densityScore >= 0.32;
    this.btnComicAutoScroll.classList.toggle("is-dense-text", isDense);

    if (playIcon) playIcon.classList.toggle("hidden", this.autoScrollRunning);
    if (pauseIcon) pauseIcon.classList.toggle("hidden", !this.autoScrollRunning);

    let nextLabel = "Auto Scroll";
    if (this.autoScrollRunning) {
      const pace = !this.autoScrollAdaptive
        ? "Konstan"
        : densityScore >= 0.48
          ? "Teks Padat"
          : densityScore >= 0.25
            ? "Dialog"
            : "Normal";
      nextLabel = `${this.autoScrollSpeed}x · ${pace}`;
    }

    if (this._autoScrollLastBadge !== nextLabel) {
      this._autoScrollLastBadge = nextLabel;
      this.labelComicAutoScroll.textContent = nextLabel;
    }
  }

  _stepAutoScrollFrame(timestamp) {
    if (!this.comicReaderView) return;
    if (!this._autoScrollLastTs) {
      this._autoScrollLastTs = timestamp;
      return;
    }

    const dtMs = Math.min(64, Math.max(0, timestamp - this._autoScrollLastTs));
    this._autoScrollLastTs = timestamp;

    if (this._autoScrollManualHoldUntil && timestamp < this._autoScrollManualHoldUntil) {
      return;
    }

    const maxScroll = Math.max(0, this.comicReaderView.scrollHeight - this.comicReaderView.clientHeight);
    if (this.comicReaderView.scrollTop >= maxScroll - 2) {
      const latestActive = this.activeChapters[this.activeChapters.length - 1];
      if (!this.isLoadingNextChapter && (!latestActive || !latestActive.nextChapterUrl)) {
        this.stopAutoScroll();
      }
      return;
    }

    const rawDensity = this.autoScrollAdaptive ? this.sampleCurrentViewportTextDensity() : 0;
    this._smoothedTextDensity = this._smoothedTextDensity * 0.88 + rawDensity * 0.12;
    const multiplier = this.computeAdaptiveSpeedMultiplier(this._smoothedTextDensity);
    const basePxPerSec = 108 * this.autoScrollSpeed;
    const movePx = (basePxPerSec * multiplier * dtMs) / 1000;

    this._autoScrollFracY += movePx;
    const wholePx = Math.floor(this._autoScrollFracY);
    if (wholePx >= 1) {
      this._autoScrollFracY -= wholePx;
      this.comicReaderView.scrollTop = Math.min(maxScroll, this.comicReaderView.scrollTop + wholePx);
    }

    this.updateAutoScrollHudState(this._smoothedTextDensity);
  }

  getOrderedPageWrappers() {
    if (!this.comicImagesContainer) return [];
    return Array.from(this.comicImagesContainer.querySelectorAll(".comic-page-wrapper"));
  }

  getCurrentVisiblePageIndex(wrappers) {
    if (!wrappers || wrappers.length === 0 || !this.comicReaderView) return 0;
    const scrollTop = this.comicReaderView.scrollTop;
    const viewMid = scrollTop + this.comicReaderView.clientHeight * 0.35;
    let bestIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < wrappers.length; i++) {
      const dist = Math.abs(wrappers[i].offsetTop - scrollTop);
      if (wrappers[i].offsetTop <= viewMid && dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    if (bestDist === Infinity) {
      for (let i = 0; i < wrappers.length; i++) {
        const dist = Math.abs(wrappers[i].offsetTop - scrollTop);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  }

  stepComicPage(delta) {
    if (!this.comicReaderView || !delta) return;
    const wrappers = this.getOrderedPageWrappers();
    if (wrappers.length === 0) return;

    const currentIdx = this.getCurrentVisiblePageIndex(wrappers);
    const nextIdx = Math.max(0, Math.min(wrappers.length - 1, currentIdx + delta));
    const targetWrap = wrappers[nextIdx];
    if (targetWrap) {
      this.comicReaderView.scrollTo({
        top: targetWrap.offsetTop,
        behavior: "smooth",
      });
    }

    // Jika mendekati akhir halaman, pastikan chapter berikutnya ikut dimuat
    if (delta > 0 && nextIdx >= wrappers.length - 2 && !this.isLoadingNextChapter) {
      const latestActive = this.activeChapters[this.activeChapters.length - 1];
      if (latestActive && latestActive.nextChapterUrl && !this.loadedChapterUrls.has(latestActive.nextChapterUrl)) {
        this.appendChapterBlock(latestActive.nextChapterUrl);
      }
    }
  }

  toggleReaderWidth() {
    const nextIdx = (this.currentWidthIndex + 1) % this.widthModes.length;
    this.setReaderViewMode(this.widthModes[nextIdx], true);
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

    this.stopAutoScroll();
    this._resetImageLoadQueue();
    this.closeViewModeMenu();
    this.closeAutoScrollMenu();
    this.isReaderActive = false;
    clearTimeout(this.hudHideTimer);
    if (this.failedPageWrappers) {
      this.failedPageWrappers.clear();
      this.updateFailedPagesHud();
    }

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
