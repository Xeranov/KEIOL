/**
 * XPlayer: Netflix-Style Library & Gallery Controller
 * Manages movies and series detection, continue watching hero,
 * horizontal category rows, episode playlists, and view switching.
 */
class LibraryManager {
  constructor(player) {
    this.player = player;
    this.libraryData = { libraryPath: '', seriesList: [], movies: [], continueWatching: null };
    this.selectedAnime = null;
    this.activeTab = 'all'; // 'all' | 'series' | 'movies'
    this.searchQuery = '';
    this.autoplayCountdownTimer = null;
    this.autoplaySecondsLeft = 5;

    // View Containers
    this.galleryView = document.getElementById('galleryView');
    this.playerView = document.getElementById('playerView');

    // Titlebar back button
    this.btnBackToGallery = document.getElementById('btnBackToGallery');
    this.btnPlayerBack = document.getElementById('btnPlayerBack');

    // Netflix Toolbar
    this.btnChooseFolder = document.getElementById('btnChooseFolder');
    this.btnChangeFolder = document.getElementById('btnChangeFolder');
    this.libraryFolderText = document.getElementById('libraryFolderText');
    this.btnRefreshLibrary = document.getElementById('btnRefreshLibrary');
    this.inputSearchAnime = document.getElementById('inputSearchAnime');
    this.netflixSearchBox = document.querySelector('.netflix-search-box');

    // Tabs & Navigation
    this.activeNav = 'home'; // 'home' | 'playlist' | 'history' | 'web' | 'idlix' | 'downloads' | 'settings'
    this.activeFilmSource = 'lk21'; // 'lk21' (primary) | 'idlix' (backup)
    this.tabHome = document.getElementById('tabHome');
    this.tabPlaylist = document.getElementById('tabPlaylist');
    this.tabHistory = document.getElementById('tabHistory');
    this.tabWeb = document.getElementById('tabWeb');
    this.tabIdlix = document.getElementById('tabIdlix');
    this.tabComic = document.getElementById('tabComic');
    this.comicSection = document.getElementById('comicSection');
    this.tabDownloads = document.getElementById('tabDownloads');
    this.tabSettings = document.getElementById('tabSettings');
    this.tabDownloadsBadge = document.getElementById('tabDownloadsBadge');
    this.searchSection = document.getElementById('searchSection');
    this.appSidebar = document.getElementById('appSidebar');
    this.tabStates = {
      home: { scrollTop: 0 },
      playlist: { scrollTop: 0 },
      history: { scrollTop: 0 },
      web: { scrollTop: 0 },
      idlix: { scrollTop: 0 },
      downloads: { scrollTop: 0 },
      settings: { scrollTop: 0 },
      search: { scrollTop: 0 }
    };

    // Sections
    this.playlistSection = document.getElementById('playlistSection');
    this.playlistGrid = document.getElementById('playlistGrid');
    this.playlistEmpty = document.getElementById('playlistEmpty');
    this.playlistEmptyTitle = document.getElementById('playlistEmptyTitle');
    this.playlistEmptyDesc = document.getElementById('playlistEmptyDesc');
    this.btnClearAllPlaylist = document.getElementById('btnClearAllPlaylist');
    this.btnSubTabWishlist = document.getElementById('btnSubTabWishlist');
    this.btnSubTabHistory = document.getElementById('btnSubTabHistory');
    this.btnModeDetail = document.getElementById('btnModeDetail');
    this.btnModeCompact = document.getElementById('btnModeCompact');
    this.countWishlistTab = document.getElementById('countWishlistTab');
    this.countHistoryTab = document.getElementById('countHistoryTab');
    this.playlistSectionTitle = document.getElementById('playlistSectionTitle');
    this.playlistSectionSubtitle = document.getElementById('playlistSectionSubtitle');

    this.activePlaylistSubTab = 'wishlist'; // 'wishlist' | 'history'
    this.activePlaylistViewMode = 'detail'; // 'detail' | 'compact'
    this.activePlaylistFilter = 'all';
    this.cachedPlaylistItems = [];
    this.cachedWishlistItems = [];
    this.cachedHistoryItems = [];

    this.webSection = document.getElementById('webSection');
    this.idlixSection = document.getElementById('idlixSection');
    this.downloadsSection = document.getElementById('downloadsSection');
    this.settingsSection = document.getElementById('settingsSection');
    this.inputWebUrl = document.getElementById('inputWebUrl');
    this.btnGoWeb = document.getElementById('btnGoWeb');
    this.webIframe = document.getElementById('webIframe');
    this.webPlaceholder = document.getElementById('webPlaceholder');
    this.netflixContent = document.querySelector('.netflix-content');
    this.folderActionGroup = document.querySelector('.folder-action-group');

    // Dedicated Settings Controls
    this.settingMediaFolderPath = document.getElementById('settingMediaFolderPath');
    this.btnSettingChooseMediaFolder = document.getElementById('btnSettingChooseMediaFolder');
    this.btnSettingOpenMediaFolder = document.getElementById('btnSettingOpenMediaFolder');
    this.settingDownloadFolderPath = document.getElementById('settingDownloadFolderPath');
    this.btnSettingChooseDlFolder = document.getElementById('btnSettingChooseDlFolder');
    this.btnSettingOpenDlFolder = document.getElementById('btnSettingOpenDlFolder');
    this.selectSettingSeek = document.getElementById('selectSettingSeek');
    this.selectSettingSpeed = document.getElementById('selectSettingSpeed');

    // Netflix Billboard / Hero
    this.billboardSection = document.getElementById('billboardSection');
    this.billboardBackdrop = document.getElementById('billboardBackdrop');
    this.billboardTitle = document.getElementById('billboardTitle');
    this.billboardDesc = document.getElementById('billboardDesc');
    this.billboardProgressFill = document.getElementById('billboardProgressFill');
    this.billboardProgressText = document.getElementById('billboardProgressText');
    this.btnBillboardPlay = document.getElementById('btnBillboardPlay');
    this.btnBillboardInfo = document.getElementById('btnBillboardInfo');

    // Netflix Rows Containers
    this.rowContinue = document.getElementById('rowContinue');
    this.sliderContinue = document.getElementById('sliderContinue');

    this.rowMedia = document.getElementById('rowMedia');
    this.sliderMedia = document.getElementById('sliderMedia');
    this.rowMediaTitle = document.getElementById('rowMediaTitle');

    // Fallbacks for compatibility
    this.rowSeries = this.rowMedia;
    this.sliderSeries = this.sliderMedia;
    this.rowMovies = this.rowMedia;
    this.sliderMovies = this.sliderMedia;

    this.galleryEmpty = document.getElementById('galleryEmpty');

    // Episodes Modal
    this.episodesModal = document.getElementById('episodesModal');
    this.episodesHeroBackdrop = document.getElementById('episodesHeroBackdrop');
    this.episodesAnimeTitle = document.getElementById('episodesAnimeTitle');
    this.episodesCountBadge = document.getElementById('episodesCountBadge');
    this.episodesWatchedStatus = document.getElementById('episodesWatchedStatus');
    this.episodesList = document.getElementById('episodesList');
    this.btnCloseEpisodes = document.getElementById('btnCloseEpisodes');
    this.btnPlayAllEpisodes = document.getElementById('btnPlayAllEpisodes');
    this.btnPlayAllText = document.getElementById('btnPlayAllText');

    // In-Player Playlist Drawer
    this.playlistDrawer = document.getElementById('playlistDrawer');
    this.playlistDrawerTitle = document.getElementById('playlistDrawerTitle');
    this.playlistDrawerBody = document.getElementById('playlistDrawerBody');
    this.btnClosePlaylistDrawer = document.getElementById('btnClosePlaylistDrawer');
    this.btnTogglePlaylist = document.getElementById('btnTogglePlaylist');

    // Next Episode Autoplay Toast
    this.nextAutoplayToast = document.getElementById('nextAutoplayToast');
    this.nextAutoplayTitle = document.getElementById('nextAutoplayTitle');
    this.btnCancelAutoplay = document.getElementById('btnCancelAutoplay');
    this.btnPlayNextNow = document.getElementById('btnPlayNextNow');

    // Online Streaming Playlist state
    this.currentOnlinePlaylist = null;
    this.isPendingNextEpisodeOnline = false;

    this.initEvents();
  }

  async init() {
    await this.scanAndRender();
  }

  initEvents() {
    // Back to Gallery button in titlebar
    if (this.btnBackToGallery) {
      this.btnBackToGallery.addEventListener('click', () => {
        this.showGalleryView();
      });
    }

    // In-Player Top Bar Back button
    if (this.btnPlayerBack) {
      this.btnPlayerBack.addEventListener('click', () => {
        this.showGalleryView();
      });
    }

    // Brand click returns to Gallery
    const brandEl = document.querySelector('.brand');
    if (brandEl) {
      brandEl.addEventListener('click', () => {
        this.showGalleryView();
      });
    }

    // Folder button: Opens Windows Explorer to player's media storage folder
    if (this.btnChooseFolder) {
      this.btnChooseFolder.addEventListener('click', async () => {
        if (window.electronAPI) {
          if (typeof window.electronAPI.openFolderInExplorer === 'function') {
            await window.electronAPI.openFolderInExplorer(this.libraryData.libraryPath);
          } else {
            const result = await window.electronAPI.chooseLibraryFolder();
            if (result) {
              this.libraryData = result;
              this.render();
            }
          }
        }
      });
    }

    // Change Folder button: Lets user choose a new master folder if desired
    if (this.btnChangeFolder) {
      this.btnChangeFolder.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (window.electronAPI) {
          const result = await window.electronAPI.chooseLibraryFolder();
          if (result) {
            this.libraryData = result;
            this.render();
          }
        }
      });
    }

    // Auto re-scan when window receives focus (after user drops folders in Explorer)
    window.addEventListener('focus', () => {
      if (!this.galleryView.classList.contains('hidden')) {
        this.scanAndRender();
      }
    });

    // Refresh Library (Kontekstual sesuai tab aktif)
    if (this.btnRefreshLibrary) {
      this.btnRefreshLibrary.addEventListener('click', async () => {
        this.btnRefreshLibrary.classList.add('is-refreshing');
        this._homePromoLoaded = false;
        try {
          if (this.activeNav === 'home') {
            await this.scanAndRender(null);
          } else if (this.activeNav === 'web') {
            if (window.otakudesuManager && typeof window.otakudesuManager.refreshCurrentSubTab === 'function') {
              await window.otakudesuManager.refreshCurrentSubTab();
            }
          } else if (this.activeNav === 'idlix') {
            const activeMgr = this.activeFilmSource === 'idlix' ? window.idlixManager : window.lk21Manager;
            if (activeMgr && typeof activeMgr.loadCatalog === 'function') {
              await activeMgr.loadCatalog(activeMgr.currentSubTab || 'all');
            }
          } else if (this.activeNav === 'downloads') {
            if (window.otakudesuManager && typeof window.otakudesuManager.renderDedicatedDownloadsTab === 'function') {
              await window.otakudesuManager.renderDedicatedDownloadsTab();
            }
          } else if (this.activeNav === 'settings') {
            await this.renderSettingsTab();
          }
        } catch (err) {
          console.warn('Gagal me-refresh:', err);
        } finally {
          setTimeout(() => {
            if (this.btnRefreshLibrary) this.btnRefreshLibrary.classList.remove('is-refreshing');
          }, 600);
        }
      });
    }

    // Hubungkan Sidebar, Global Search, dan Appearance Settings
    this.bindSidebarEvents();
    this.initGlobalSearch();
    this.initAppearanceSettings();

    // Navigation Tabs (Beranda, Daftar Putar, Riwayat, Web, Film & Series, Unduhan, Pengaturan)
    if (this.tabHome) {
      this.tabHome.addEventListener('click', () => this.switchNavTab('home'));
    }
    if (this.tabPlaylist) {
      this.tabPlaylist.addEventListener('click', () => this.switchNavTab('playlist'));
    }
    if (this.tabHistory) {
      this.tabHistory.addEventListener('click', () => this.switchNavTab('history'));
    }
    if (this.tabWeb) {
      this.tabWeb.addEventListener('click', () => this.switchNavTab('web'));
    }
    if (this.tabIdlix) {
      this.tabIdlix.addEventListener('click', () => this.switchNavTab('idlix'));
    }
    if (this.tabDownloads) {
      this.tabDownloads.addEventListener('click', () => this.switchNavTab('downloads'));
    }
    if (this.tabComic) {
      this.tabComic.addEventListener('click', () => this.switchNavTab('comic'));
    }
    if (this.tabSettings) {
      this.tabSettings.addEventListener('click', () => this.switchNavTab('settings'));
    }

    const btnNavPlaylist = document.getElementById('btnNavPlaylist');
    if (btnNavPlaylist) {
      btnNavPlaylist.addEventListener('click', () => this.switchNavTab('playlist'));
    }

    window.addEventListener('vidplayer:watchlist-updated', () => {
      if (this.activeNav === 'playlist' || this.activeNav === 'home') {
        this.renderPlaylistTab();
      }
    });

    // Playlist / Watchlist & History Subnav & Mode Toggles
    if (this.btnSubTabWishlist) {
      this.btnSubTabWishlist.addEventListener('click', () => {
        this.activePlaylistSubTab = 'wishlist';
        this.btnSubTabWishlist.classList.add('active');
        if (this.btnSubTabHistory) this.btnSubTabHistory.classList.remove('active');
        if (this.tabPlaylist) this.tabPlaylist.classList.add('active');
        if (this.tabHistory) this.tabHistory.classList.remove('active');
        this.updatePlaylistHeader();
        this.displayFilteredPlaylist();
      });
    }
    if (this.btnSubTabHistory) {
      this.btnSubTabHistory.addEventListener('click', () => {
        this.activePlaylistSubTab = 'history';
        this.btnSubTabHistory.classList.add('active');
        if (this.btnSubTabWishlist) this.btnSubTabWishlist.classList.remove('active');
        if (this.tabHistory) this.tabHistory.classList.add('active');
        if (this.tabPlaylist) this.tabPlaylist.classList.remove('active');
        this.updatePlaylistHeader();
        this.displayFilteredPlaylist();
      });
    }
    if (this.btnModeDetail) {
      this.btnModeDetail.addEventListener('click', () => {
        this.activePlaylistViewMode = 'detail';
        this.btnModeDetail.classList.add('active');
        if (this.btnModeCompact) this.btnModeCompact.classList.remove('active');
        this.displayFilteredPlaylist();
      });
    }
    if (this.btnModeCompact) {
      this.btnModeCompact.addEventListener('click', () => {
        this.activePlaylistViewMode = 'compact';
        this.btnModeCompact.classList.add('active');
        if (this.btnModeDetail) this.btnModeDetail.classList.remove('active');
        this.displayFilteredPlaylist();
      });
    }

    // Playlist Actions & Filter Chips
    if (this.btnClearAllPlaylist) {
      this.btnClearAllPlaylist.addEventListener('click', () => this.confirmClearAllPlaylist());
    }
    document.querySelectorAll('.playlist-filter-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const filter = btn.dataset.filter || 'all';
        this.filterPlaylist(filter);
      });
    });

    // Settings actions
    if (this.btnSettingChooseMediaFolder) {
      this.btnSettingChooseMediaFolder.addEventListener('click', async () => {
        if (window.electronAPI) {
          const result = await window.electronAPI.chooseLibraryFolder();
          if (result) {
            this.libraryData = result;
            this.render();
            this.renderSettingsTab();
          }
        }
      });
    }

    if (this.btnSettingOpenMediaFolder) {
      this.btnSettingOpenMediaFolder.addEventListener('click', async () => {
        if (window.electronAPI && typeof window.electronAPI.openFolderInExplorer === 'function') {
          await window.electronAPI.openFolderInExplorer(this.libraryData.libraryPath);
        }
      });
    }

    if (this.btnSettingChooseDlFolder) {
      this.btnSettingChooseDlFolder.addEventListener('click', async () => {
        if (window.electronAPI && typeof window.electronAPI.chooseDownloadFolder === 'function') {
          const chosen = await window.electronAPI.chooseDownloadFolder();
          if (chosen) {
            if (typeof window.electronAPI.setLibraryPath === 'function') {
              await window.electronAPI.setLibraryPath(chosen);
            }
            if (typeof window.electronAPI.scanLibrary === 'function') {
              const lib = await window.electronAPI.scanLibrary();
              if (lib) this.libraryData = lib;
              this.render();
            }
            await this.renderSettingsTab();
            if (window.otakudesuManager && typeof window.otakudesuManager.refreshDownloadPath === 'function') {
              await window.otakudesuManager.refreshDownloadPath();
            }
          }
        }
      });
    }

    if (this.btnSettingOpenDlFolder) {
      this.btnSettingOpenDlFolder.addEventListener('click', () => {
        if (window.electronAPI && typeof window.electronAPI.openDownloadFolder === 'function') {
          window.electronAPI.openDownloadFolder();
        }
      });
    }

    if (this.selectSettingSeek) {
      this.selectSettingSeek.addEventListener('change', (e) => {
        const val = parseInt(e.target.value, 10);
        localStorage.setItem('keiol_pref_seek', val.toString());
        localStorage.setItem('xplayer_seek_interval', val.toString());
        if (window.controlsManager) {
          if (typeof window.controlsManager.setSeekInterval === 'function') {
            window.controlsManager.setSeekInterval(val);
          } else {
            window.controlsManager.seekInterval = val;
          }
          if (typeof window.controlsManager.showToast === 'function') {
            window.controlsManager.showToast(`Lompat seek diatur ke ${val} detik`);
          }
        }
      });
    }

    if (this.selectSettingSpeed) {
      this.selectSettingSpeed.addEventListener('change', (e) => {
        const val = parseFloat(e.target.value);
        localStorage.setItem('keiol_pref_speed', val.toString());
        if (this.player) {
          this.player.normalPlaybackRate = val;
          if (this.player.video) {
            this.player.setPlaybackRate(val);
          }
        }
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast(`Kecepatan default diatur ke ${val}x`);
        }
      });
    }

    // Global Action Confirmation Dialog
    window.showConfirmDialog = function({ title, message, confirmText = 'Ya, Hapus', onConfirm }) {
      const modal = document.getElementById('confirmationModal');
      const titleEl = document.getElementById('confirmModalTitle');
      const msgEl = document.getElementById('confirmModalMessage');
      const btnProceed = document.getElementById('btnConfirmProceed');
      const btnCancel = document.getElementById('btnConfirmCancel');
      const btnX = document.getElementById('btnCancelConfirmX');

      if (!modal || !btnProceed) {
        if (confirm(message)) {
          if (typeof onConfirm === 'function') onConfirm();
        }
        return;
      }

      if (titleEl) titleEl.textContent = title || 'Konfirmasi Tindakan';
      if (msgEl) msgEl.textContent = message || 'Apakah Anda yakin ingin melanjutkan tindakan ini?';
      if (btnProceed) btnProceed.textContent = confirmText;

      modal.classList.remove('hidden');

      const closeDialog = () => {
        modal.classList.add('hidden');
        btnProceed.onclick = null;
        btnCancel.onclick = null;
        if (btnX) btnX.onclick = null;
      };

      btnCancel.onclick = closeDialog;
      if (btnX) btnX.onclick = closeDialog;

      btnProceed.onclick = async () => {
        closeDialog();
        if (typeof onConfirm === 'function') {
          await onConfirm();
        }
      };
    };

    // Dedicated Downloads: Delete All Action
    const btnDedicatedDeleteAll = document.getElementById('btnDedicatedDeleteAll');
    if (btnDedicatedDeleteAll) {
      btnDedicatedDeleteAll.addEventListener('click', () => {
        window.showConfirmDialog({
          title: 'Hapus Semua Unduhan',
          message: 'Apakah Anda yakin ingin menghapus SELURUH video dan file di dalam folder unduhan? Tindakan ini tidak dapat dibatalkan.',
          confirmText: 'Ya, Hapus Semua',
          onConfirm: async () => {
            try {
              if (window.electronAPI && typeof window.electronAPI.deleteAllDownloads === 'function') {
                await window.electronAPI.deleteAllDownloads();
                if (window.otakudesuManager && typeof window.otakudesuManager.renderDownloadedView === 'function') {
                  await window.otakudesuManager.renderDownloadedView();
                }
                if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
                  window.controlsManager.showToast('Semua file unduhan berhasil dihapus.');
                }
              }
            } catch (err) {
              alert('Gagal menghapus unduhan: ' + err.message);
            }
          }
        });
      });
    }

    // Settings: Skip Intro Duration
    const inputSkipIntro = document.getElementById('inputSettingSkipIntro');
    if (inputSkipIntro) {
      inputSkipIntro.addEventListener('change', (e) => {
        let val = parseInt(e.target.value, 10);
        if (isNaN(val) || val < 5) val = 5;
        if (val > 600) val = 600;
        e.target.value = val;
        if (window.controlsManager && typeof window.controlsManager.updateSkipIntroDuration === 'function') {
          window.controlsManager.updateSkipIntroDuration(val);
          if (typeof window.controlsManager.showToast === 'function') {
            window.controlsManager.showToast(`Durasi lewati intro diatur ke ${val} detik`);
          }
        }
        document.querySelectorAll('.btn-preset-skip').forEach(pBtn => {
          pBtn.classList.toggle('active', parseInt(pBtn.dataset.sec, 10) === val);
        });
      });
    }

    document.querySelectorAll('.btn-preset-skip').forEach(pBtn => {
      pBtn.addEventListener('click', () => {
        const sec = parseInt(pBtn.dataset.sec, 10);
        if (!isNaN(sec)) {
          if (inputSkipIntro) inputSkipIntro.value = sec;
          if (window.controlsManager && typeof window.controlsManager.updateSkipIntroDuration === 'function') {
            window.controlsManager.updateSkipIntroDuration(sec);
            if (typeof window.controlsManager.showToast === 'function') {
              window.controlsManager.showToast(`Durasi lewati intro diatur ke ${sec} detik`);
            }
          }
          document.querySelectorAll('.btn-preset-skip').forEach(b => b.classList.remove('active'));
          pBtn.classList.add('active');
        }
      });
    });

    // 1. Eraser: Riwayat Tontonan
    const btnEraserHistory = document.getElementById('btnEraserHistory');
    if (btnEraserHistory) {
      btnEraserHistory.addEventListener('click', () => {
        window.showConfirmDialog({
          title: 'Hapus Riwayat Tontonan',
          message: 'Apakah Anda yakin ingin menghapus seluruh riwayat tontonan lokal dan streaming online? Seluruh catatan progres episode akan direset.',
          confirmText: 'Hapus Riwayat',
          onConfirm: async () => {
            try {
              if (window.electronAPI && typeof window.electronAPI.clearAllHistory === 'function') {
                await window.electronAPI.clearAllHistory();
              }
              this.cachedHistoryItems = [];
              if (this.libraryData) this.libraryData.continueWatching = null;
              if (this.billboardSection) this.billboardSection.classList.add('hidden');
              if (this.rowContinue) this.rowContinue.classList.add('hidden');
              if (typeof this.renderHistoryView === 'function') {
                await this.renderHistoryView();
              }
              if (window.otakudesuManager && typeof window.otakudesuManager.renderContinueWatchingRow === 'function') {
                await window.otakudesuManager.renderContinueWatchingRow();
              }
              if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
                window.controlsManager.showToast('Riwayat tontonan berhasil dibersihkan.');
              }
            } catch (err) {
              alert('Gagal membersihkan riwayat: ' + err.message);
            }
          }
        });
      });
    }

    // 2. Eraser: Daftar Putar (Wishlist)
    const btnEraserPlaylist = document.getElementById('btnEraserPlaylist');
    if (btnEraserPlaylist) {
      btnEraserPlaylist.addEventListener('click', () => {
        window.showConfirmDialog({
          title: 'Hapus Daftar Putar (Wishlist)',
          message: 'Apakah Anda yakin ingin mengosongkan seluruh daftar putar bookmark film, anime, dan serial?',
          confirmText: 'Kosongkan Daftar Putar',
          onConfirm: async () => {
            try {
              localStorage.removeItem('vidplayer_watchlist');
              localStorage.removeItem('vidplayer_idlix_bookmarks');
              localStorage.removeItem('vidplayer_lk21_bookmarks');
              window.dispatchEvent(new CustomEvent('vidplayer:watchlist-updated'));
              if (typeof this.renderPlaylistView === 'function') {
                await this.renderPlaylistView();
              }
              if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
                window.controlsManager.showToast('Daftar putar berhasil dikosongkan.');
              }
            } catch (err) {
              alert('Gagal mengosongkan daftar putar: ' + err.message);
            }
          }
        });
      });
    }

    // 3. Eraser: Lanjutkan Menonton
    const btnEraserContinue = document.getElementById('btnEraserContinue');
    if (btnEraserContinue) {
      btnEraserContinue.addEventListener('click', () => {
        window.showConfirmDialog({
          title: 'Hapus Lanjutkan Menonton',
          message: 'Apakah Anda yakin ingin menghapus kartu rekomendasi Lanjutkan Menonton dan riwayat posisi terakhir di Beranda serta tab streaming?',
          confirmText: 'Hapus Lanjutkan Menonton',
          onConfirm: async () => {
            try {
              if (window.electronAPI && typeof window.electronAPI.clearContinueWatching === 'function') {
                await window.electronAPI.clearContinueWatching();
              }
              if (this.libraryData) this.libraryData.continueWatching = null;
              if (this.billboardSection) this.billboardSection.classList.add('hidden');
              if (this.rowContinue) this.rowContinue.classList.add('hidden');
              const sec = document.getElementById('webContinueWatchingSection');
              if (sec) sec.remove();
              if (window.otakudesuManager && typeof window.otakudesuManager.renderContinueWatchingRow === 'function') {
                await window.otakudesuManager.renderContinueWatchingRow();
              }
              if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
                window.controlsManager.showToast('Lanjutkan menonton berhasil dibersihkan.');
              }
            } catch (err) {
              alert('Gagal membersihkan lanjutkan menonton: ' + err.message);
            }
          }
        });
      });
    }

    // 4. Eraser: Cache Sistem & Web
    const btnEraserCache = document.getElementById('btnEraserCache');
    const btnClearCacheLegacy = document.getElementById('btnClearCacheSettings');
    const handleClearCache = () => {
      window.showConfirmDialog({
        title: 'Hapus Cache Sistem & Web',
        message: 'Bersihkan cache sementara scraper web dan memori aplikasi? File video unduhan Anda tidak akan terhapus.',
        confirmText: 'Bersihkan Cache',
        onConfirm: async () => {
          try {
            if (window.electronAPI && typeof window.electronAPI.clearCacheSettings === 'function') {
              await window.electronAPI.clearCacheSettings();
            }
            try {
              sessionStorage.clear();
              const keysToRemove = [];
              for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key && (key.startsWith('otakudesu_') || key.startsWith('anichin_') || key.startsWith('idlix_') || key.startsWith('vidplayer_cache_'))) {
                  keysToRemove.push(key);
                }
              }
              keysToRemove.forEach(k => localStorage.removeItem(k));
            } catch (e) {}
            if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
              window.controlsManager.showToast('Cache sistem dan web berhasil dibersihkan.');
            }
          } catch (err) {
            alert('Gagal membersihkan cache: ' + err.message);
          }
        }
      });
    };
    if (btnEraserCache) btnEraserCache.addEventListener('click', handleClearCache);
    if (btnClearCacheLegacy) btnClearCacheLegacy.addEventListener('click', handleClearCache);

    // 5. Eraser: Setelan & Pintasan (Settings)
    const btnEraserSettings = document.getElementById('btnEraserSettings');
    if (btnEraserSettings) {
      btnEraserSettings.addEventListener('click', () => {
        window.showConfirmDialog({
          title: 'Hapus & Reset Setelan',
          message: 'Kembalikan seluruh preferensi pemutaran, lewati intro, gaya subtitle, dan pintasan keyboard (hotkey) ke pengaturan bawaan default?',
          confirmText: 'Reset ke Default',
          onConfirm: async () => {
            try {
              localStorage.removeItem('keiol_pref_seek');
              localStorage.removeItem('keiol_pref_speed');
              localStorage.removeItem('xplayer_seek_interval');
              localStorage.removeItem('vidplayer_skip_intro_duration');
              localStorage.removeItem('keiol_subtitle_settings');
              localStorage.removeItem('vidplayer_keymap');

              if (window.shortcutsEngine && typeof window.shortcutsEngine.resetHotkeys === 'function') {
                window.shortcutsEngine.resetHotkeys();
              }
              if (window.subtitleManager && typeof window.subtitleManager.resetToDefaults === 'function') {
                window.subtitleManager.resetToDefaults();
              }
              if (window.controlsManager) {
                if (typeof window.controlsManager.updateSkipIntroDuration === 'function') {
                  window.controlsManager.updateSkipIntroDuration(85);
                }
                if (typeof window.controlsManager.setSeekInterval === 'function') {
                  window.controlsManager.setSeekInterval(10);
                }
              }
              await this.renderSettingsTab();
              if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
                window.controlsManager.showToast('Setelan dan pintasan berhasil dikembalikan ke default.');
              }
            } catch (err) {
              alert('Gagal me-reset setelan: ' + err.message);
            }
          }
        });
      });
    }

    // 6. Eraser: Factory Reset Total
    const btnEraserFactoryReset = document.getElementById('btnEraserFactoryReset');
    const btnFactoryResetLegacy = document.getElementById('btnFactoryReset');
    const handleFactoryReset = () => {
      window.showConfirmDialog({
        title: 'Factory Reset Total Pabrik',
        message: 'PERINGATAN TINGGI: Seluruh video yang diunduh di folder unduhan, semua riwayat tontonan, daftar putar, dan setelan akan dihapus total ke kondisi awal pabrik!',
        confirmText: 'Reset Total Pabrik',
        onConfirm: async () => {
          try {
            if (window.electronAPI && typeof window.electronAPI.factoryReset === 'function') {
              await window.electronAPI.factoryReset();
            }
            localStorage.clear();
            sessionStorage.clear();
            if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
              window.controlsManager.showToast('Factory reset selesai. Memuat ulang aplikasi...');
            }
            setTimeout(() => {
              window.location.reload();
            }, 800);
          } catch (err) {
            alert('Gagal reset pabrik: ' + err.message);
          }
        }
      });
    };
    if (btnEraserFactoryReset) btnEraserFactoryReset.addEventListener('click', handleFactoryReset);
    if (btnFactoryResetLegacy) btnFactoryResetLegacy.addEventListener('click', handleFactoryReset);

    // Web section controls
    if (this.btnGoWeb) {
      this.btnGoWeb.addEventListener('click', () => this.navigateWebUrl());
    }
    if (this.inputWebUrl) {
      this.inputWebUrl.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') this.navigateWebUrl();
      });
    }
    document.querySelectorAll('.web-quick-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const url = btn.dataset.url;
        if (url && this.inputWebUrl) {
          this.inputWebUrl.value = url;
          this.navigateWebUrl();
        }
      });
    });

    // Billboard Play Button
    this.btnBillboardPlay.addEventListener('click', () => {
      const cw = this.libraryData.continueWatching;
      if (cw && cw.episodePath) {
        const series = (this.libraryData.seriesList || []).find(s => s.path === cw.seriesPath) || {
          title: cw.title,
          path: cw.seriesPath,
          episodes: [{ name: cw.episodeName, path: cw.episodePath }]
        };
        this.playEpisode(series, cw.episodePath, cw.currentTime);
      } else if (this.libraryData.seriesList && this.libraryData.seriesList.length > 0) {
        const first = this.libraryData.seriesList[0];
        if (first.episodes && first.episodes.length > 0) {
          this.playEpisode(first, first.episodes[0].path, 0);
        }
      } else if (this.libraryData.movies && this.libraryData.movies.length > 0) {
        this.playMovie(this.libraryData.movies[0]);
      }
    });

    // Billboard Info Button
    this.btnBillboardInfo.addEventListener('click', () => {
      const cw = this.libraryData.continueWatching;
      if (cw && cw.seriesPath) {
        const series = (this.libraryData.seriesList || []).find(s => s.path === cw.seriesPath);
        if (series) {
          this.openEpisodesModal(series);
          return;
        }
      }
      if (this.libraryData.seriesList && this.libraryData.seriesList.length > 0) {
        this.openEpisodesModal(this.libraryData.seriesList[0]);
      }
    });

    // Close Episodes Modal
    this.btnCloseEpisodes.addEventListener('click', () => {
      this.closeEpisodesModal();
    });

    this.episodesModal.addEventListener('click', (e) => {
      if (e.target === this.episodesModal) {
        this.closeEpisodesModal();
      }
    });

    // Play All Episodes in modal
    this.btnPlayAllEpisodes.addEventListener('click', () => {
      if (this.selectedAnime && this.selectedAnime.episodes.length > 0) {
        this.closeEpisodesModal();
        this.playEpisode(this.selectedAnime, this.selectedAnime.episodes[0].path, 0);
      }
    });

    // In-Player Playlist Drawer Toggle
    this.btnTogglePlaylist.addEventListener('click', () => {
      this.togglePlaylistDrawer();
      this.btnTogglePlaylist.blur();
    });

    this.btnClosePlaylistDrawer.addEventListener('click', () => {
      this.playlistDrawer.classList.add('hidden');
    });

    // Autoplay Controls
    this.btnCancelAutoplay.addEventListener('click', () => {
      this.cancelAutoplay();
    });

    this.btnPlayNextNow.addEventListener('click', () => {
      this.executeNextEpisode();
    });

    // Next Episode shortcut & physical button listener (centralized via player:playnextepisode)
    window.addEventListener('player:playnextepisode', () => {
      this.playNextEpisode();
    });

    // Video end event for next episode countdown
    window.addEventListener('player:ended', () => {
      this.handleEpisodeEnded();
    });

    // Track watching progress periodically
    let lastSavedTime = 0;
    window.addEventListener('player:timeupdate', (e) => {
      const cur = e.detail.currentTime;
      if (Math.abs(cur - lastSavedTime) >= 2) {
        lastSavedTime = cur;
        if (this.currentEpisodePath) {
          const dur = e.detail.duration;
          const epName = this.currentEpisodeName;
          const seriesPath = this.currentSeries ? this.currentSeries.path : null;
          if (window.electronAPI) {
            window.electronAPI.saveWatchProgress(seriesPath, this.currentEpisodePath, epName, cur, dur);
          }
        } else if (this.currentOnlineAnime) {
          const dur = e.detail.duration;
          if (window.electronAPI && typeof window.electronAPI.saveOnlineProgress === 'function') {
            window.electronAPI.saveOnlineProgress(
              this.currentOnlineAnime.animeSlug,
              this.currentOnlineAnime.animeTitle,
              this.currentOnlineAnime.episodeUrl,
              this.currentOnlineAnime.episodeTitle,
              cur,
              dur,
              this.currentOnlineAnime.poster,
              {
                source: this.currentOnlineAnime.source || (this.currentOnlineAnime.isAnichin ? 'anichin' : 'anime'),
                isAnichin: !!this.currentOnlineAnime.isAnichin
              }
            );
            if (window.otakudesuManager) {
              window.otakudesuManager.refreshOnlineHistory();
            }
          }
        }
      }
    });
  }

  async scanAndRender(navSeq = null) {
    if (window.electronAPI) {
      window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: true } }));
      try {
        this.libraryData = await window.electronAPI.scanLibrary();
      } catch (e) {
        console.error('Failed to scan library:', e);
      } finally {
        window.dispatchEvent(new CustomEvent('player:loading', { detail: { isLoading: false } }));
      }
    }
    if (navSeq !== null && this._navSequence !== navSeq) return;
    if (this.activeNav !== 'home') return;
    this.render(navSeq);
  }

  render(navSeq = null) {
    const rootPath = this.libraryData?.libraryPath || 'Pilih Folder Film & Series';
    const folderShort = rootPath.split(/[\\/]/).pop() || rootPath;
    if (this.libraryFolderText) {
      this.libraryFolderText.textContent = `Folder: ${folderShort}`;
      this.libraryFolderText.title = rootPath;
    }

    this.renderBillboard();
    this.renderRows();
    this.loadHomePromoRows(navSeq);
  }

  getTabScrollElement(tab) {
    if (tab === 'home') return this.netflixContent;
    if (tab === 'web') return this.webSection;
    if (tab === 'idlix') return this.idlixSection;
    if (tab === 'playlist' || tab === 'history') return this.playlistSection;
    if (tab === 'downloads') return this.downloadsSection;
    if (tab === 'comic') return this.comicSection;
    if (tab === 'settings') return this.settingsSection;
    if (tab === 'search') return this.searchSection;
    return document.getElementById('appMainViewport') || this.galleryView;
  }

  async switchNavTab(tabName, force = false) {
    if (this.activeNav === tabName && !force) {
      return;
    }

    this._navSequence = (this._navSequence || 0) + 1;
    const currentNavSeq = this._navSequence;

    // Matikan player jika sedang berada di player view dan user klik tab navigasi
    if (this.playerView && !this.playerView.classList.contains('hidden')) {
      this.playerView.classList.add('hidden');
      this.galleryView.classList.remove('hidden');
      if (this.btnBackToGallery) this.btnBackToGallery.classList.add('hidden');
      if (this.player) this.player.stop();
    }

    // State preservation: Simpan posisi scroll tab sebelumnya
    if (this.activeNav && this.tabStates) {
      const prevEl = this.getTabScrollElement(this.activeNav);
      if (prevEl) {
        this.tabStates[this.activeNav] = { scrollTop: prevEl.scrollTop };
      }
    }

    this.activeNav = tabName;
    if (this.tabHome) this.tabHome.classList.toggle('active', tabName === 'home');
    if (this.tabPlaylist) this.tabPlaylist.classList.toggle('active', tabName === 'playlist');
    if (this.tabHistory) this.tabHistory.classList.toggle('active', tabName === 'history');
    if (this.tabWeb) this.tabWeb.classList.toggle('active', tabName === 'web');
    if (this.tabIdlix) this.tabIdlix.classList.toggle('active', tabName === 'idlix');
    if (this.tabComic) this.tabComic.classList.toggle('active', tabName === 'comic');
    if (this.tabDownloads) this.tabDownloads.classList.toggle('active', tabName === 'downloads');
    if (this.tabSettings) this.tabSettings.classList.toggle('active', tabName === 'settings');
    const btnNavPlaylist = document.getElementById('btnNavPlaylist');
    if (btnNavPlaylist) btnNavPlaylist.classList.toggle('active', tabName === 'playlist' || tabName === 'history');
    document.querySelectorAll('.netflix-series-tab').forEach(t => t.classList.remove('active'));

    // Buka otomatis dropdown menu jika tab induk diklik & tutup otomatis saat pindah ke tab lain
    const dropdownAnime = document.getElementById('dropdownAnime');
    const dropdownIdlix = document.getElementById('dropdownIdlix');
    if (tabName === 'web') {
      if (dropdownAnime) {
        dropdownAnime.classList.add('open');
        const activeSub = (window.otakudesuManager && window.otakudesuManager.activeSub) || 'ongoing';
        dropdownAnime.querySelectorAll('.sidebar-sub-btn').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-sub') === activeSub);
        });
      }
      if (this.tabWeb) this.tabWeb.classList.add('dropdown-open');
    } else {
      if (dropdownAnime) {
        dropdownAnime.classList.remove('open');
        dropdownAnime.querySelectorAll('.sidebar-sub-btn').forEach(b => b.classList.remove('active'));
      }
      if (this.tabWeb) this.tabWeb.classList.remove('dropdown-open');
    }

    if (tabName === 'idlix') {
      if (dropdownIdlix) {
        dropdownIdlix.classList.add('open');
        const activeMgr = this.activeFilmSource === 'idlix' ? window.idlixManager : window.lk21Manager;
        const activeSub = (activeMgr && (activeMgr.currentSubTab || activeMgr.activeSub)) || 'all';
        dropdownIdlix.querySelectorAll('.sidebar-sub-btn').forEach(b => {
          b.classList.toggle('active', b.getAttribute('data-sub') === activeSub);
        });
      }
      if (this.tabIdlix) this.tabIdlix.classList.add('dropdown-open');
    } else {
      if (dropdownIdlix) {
        dropdownIdlix.classList.remove('open');
        dropdownIdlix.querySelectorAll('.sidebar-sub-btn').forEach(b => b.classList.remove('active'));
      }
      if (this.tabIdlix) this.tabIdlix.classList.remove('dropdown-open');
    }

    // Sembunyikan semua section terlebih dahulu
    if (this.netflixContent) this.netflixContent.classList.add('hidden');
    if (this.playlistSection) this.playlistSection.classList.add('hidden');
    if (this.webSection) this.webSection.classList.add('hidden');
    if (this.idlixSection) this.idlixSection.classList.add('hidden');
    if (this.comicSection) this.comicSection.classList.add('hidden');
    if (this.downloadsSection) this.downloadsSection.classList.add('hidden');
    if (this.settingsSection) this.settingsSection.classList.add('hidden');
    if (this.searchSection) this.searchSection.classList.add('hidden');
    if (this.folderActionGroup) this.folderActionGroup.classList.add('hidden');

    // Sembunyikan search box di tab Pengaturan dan Unduhan (Item 6)
    if (this.netflixSearchBox) {
      this.netflixSearchBox.classList.toggle('hidden', tabName === 'downloads' || tabName === 'settings');
    }

    // Reset status unlock Komiktap jika keluar dari tab Komik
    if (tabName !== 'comic' && window.comicManager && typeof window.comicManager.onTabDeactivated === 'function') {
      window.comicManager.onTabDeactivated();
    }

    if (tabName === 'home') {
      if (this.netflixContent) this.netflixContent.classList.remove('hidden');
      if (this.folderActionGroup) this.folderActionGroup.classList.remove('hidden');
      this.searchQuery = '';
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();

      if (this.libraryData && (this.libraryData.videos?.length > 0 || this.libraryData.series?.length > 0)) {
        this.render(currentNavSeq);
        if (this._navSequence !== currentNavSeq) return;
      } else {
        await this.scanAndRender(currentNavSeq);
      }
    } else if (tabName === 'playlist') {
      this.activePlaylistSubTab = 'wishlist';
      if (this.btnSubTabWishlist) this.btnSubTabWishlist.classList.add('active');
      if (this.btnSubTabHistory) this.btnSubTabHistory.classList.remove('active');
      if (this.playlistSection) this.playlistSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      await this.renderPlaylistTab();
    } else if (tabName === 'history') {
      this.activePlaylistSubTab = 'history';
      if (this.btnSubTabHistory) this.btnSubTabHistory.classList.add('active');
      if (this.btnSubTabWishlist) this.btnSubTabWishlist.classList.remove('active');
      if (this.playlistSection) this.playlistSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      await this.renderPlaylistTab();
    } else if (tabName === 'web') {
      if (this.webSection) this.webSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabActivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
    } else if (tabName === 'idlix') {
      if (this.idlixSection) this.idlixSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      this.applyFilmSourceVisibility();
    } else if (tabName === 'downloads') {
      if (this.downloadsSection) this.downloadsSection.classList.remove('hidden');
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      if (window.otakudesuManager) {
        window.otakudesuManager.onTabDeactivated();
        window.otakudesuManager.renderDedicatedDownloadsTab();
      }
    } else if (tabName === 'comic') {
      if (this.comicSection) this.comicSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      if (window.comicManager) {
        window.comicManager.loadCatalog();
      }
    } else if (tabName === 'settings') {
      if (this.settingsSection) this.settingsSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      await this.renderSettingsTab();
    } else if (tabName === 'search') {
      if (this.searchSection) this.searchSection.classList.remove('hidden');
      if (window.otakudesuManager) window.otakudesuManager.onTabDeactivated();
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
    }

    // State preservation: Kembalikan posisi scroll tab tujuan
    if (this.tabStates && this.tabStates[tabName]) {
      const nextEl = this.getTabScrollElement(tabName);
      if (nextEl) {
        const savedScroll = this.tabStates[tabName].scrollTop || 0;
        setTimeout(() => { nextEl.scrollTop = savedScroll; }, 15);
      }
    }
  }

  updatePlaylistHeader() {
    if (this.activePlaylistSubTab === 'wishlist') {
      if (this.playlistSectionTitle) this.playlistSectionTitle.textContent = 'Daftar Putar (Wishlist)';
      if (this.playlistSectionSubtitle) this.playlistSectionSubtitle.textContent = 'Daftar tontonan pilihan Anda: film, serial, anime, dan donghua yang sedang atau ingin ditonton.';
      if (this.playlistEmptyTitle) this.playlistEmptyTitle.textContent = 'Daftar Putar Masih Kosong';
      if (this.playlistEmptyDesc) this.playlistEmptyDesc.textContent = 'Belum ada judul yang tersimpan. Simpan film/series ke Daftar Saya atau mulai tonton episode untuk melacaknya secara otomatis di sini.';
    } else {
      if (this.playlistSectionTitle) this.playlistSectionTitle.textContent = 'Riwayat Tontonan';
      if (this.playlistSectionSubtitle) this.playlistSectionSubtitle.textContent = 'Daftar riwayat lengkap seluruh episode, film, dan video yang pernah Anda putar.';
      if (this.playlistEmptyTitle) this.playlistEmptyTitle.textContent = 'Riwayat Tontonan Masih Kosong';
      if (this.playlistEmptyDesc) this.playlistEmptyDesc.textContent = 'Belum ada riwayat tontonan yang tersimpan. Mulai putar anime di tab Web, film di tab Film & Series, atau video lokal untuk mulai mencatat riwayat.';
    }
  }

  async renderPlaylistTab() {
    if (!this.playlistGrid) return;
    this.playlistGrid.innerHTML = '<div class="web-loading-spinner"><div class="yt-spinner"></div><span>Memuat riwayat dan daftar putar...</span></div>';
    if (this.playlistEmpty) this.playlistEmpty.classList.add('hidden');
    this.updatePlaylistHeader();

    try {
      let items = [];
      if (window.electronAPI && typeof window.electronAPI.getAllWatchHistory === 'function') {
        items = await window.electronAPI.getAllWatchHistory() || [];
      } else {
        const onlineHistory = (window.electronAPI && typeof window.electronAPI.getOnlineHistory === 'function')
          ? (await window.electronAPI.getOnlineHistory() || {})
          : {};
        for (const [slug, entry] of Object.entries(onlineHistory)) {
          if (!entry) continue;
          const isIdlix = entry.source === 'idlix' || (entry.lastEpisodeUrl && entry.lastEpisodeUrl.startsWith('idlix://')) || slug.startsWith('idlix:');
          const isLk21 = entry.source === 'lk21' || (entry.lastEpisodeUrl && entry.lastEpisodeUrl.startsWith('lk21://')) || slug.startsWith('lk21:');
          const isFilm = isIdlix || isLk21;
          const isSeries = isFilm ? (!!entry.episodeObj || (entry.mediaObj && (entry.mediaObj.contentType === 'tv_series' || entry.mediaObj.isSeries))) : true;
          const curTime = entry.currentTime || 0;
          const dur = entry.duration || 0;
          const pct = dur > 0 ? Math.min(100, Math.round((curTime / dur) * 100)) : 0;
          const isAnichin = entry.source === 'anichin' || entry.isAnichin ||
                            (entry.lastEpisodeUrl && entry.lastEpisodeUrl.includes('anichin')) ||
                            (slug && slug.includes('anichin'));
          items.push({
            id: slug,
            source: isLk21 ? 'lk21' : (isIdlix ? 'idlix' : (isAnichin ? 'anichin' : 'anime')),
            type: isFilm ? (isSeries ? 'series' : 'movie') : 'anime',
            title: entry.animeTitle || entry.mediaObj?.title || slug,
            episodeTitle: entry.lastEpisodeTitle || (isSeries ? 'Episode' : 'Film'),
            poster: entry.poster || (entry.mediaObj?.posterPath ? (entry.mediaObj.posterPath.startsWith('http') ? entry.mediaObj.posterPath : `https://image.tmdb.org/t/p/w500${entry.mediaObj.posterPath}`) : null),
            currentTime: curTime,
            duration: dur,
            progressPercent: pct,
            completed: pct >= 90,
            lastWatched: entry.lastWatched || 0,
            rawEntry: entry
          });
        }
      }

      // Build Wishlist items: items in progress OR bookmarked
      let idlixBookmarks = [];
      let lk21Bookmarks = [];
      try {
        const saved = JSON.parse(localStorage.getItem('vidplayer_idlix_bookmarks') || '[]');
        if (Array.isArray(saved)) idlixBookmarks = saved;
      } catch (e) {}
      try {
        const savedLk = JSON.parse(localStorage.getItem('vidplayer_lk21_bookmarks') || '[]');
        if (Array.isArray(savedLk)) lk21Bookmarks = savedLk;
      } catch (e) {}

      // Explicit watchlist (items bookmarked from catalog even if never played)
      let explicitWatchlist = [];
      try {
        const storedWl = JSON.parse(localStorage.getItem('vidplayer_watchlist') || '[]');
        if (Array.isArray(storedWl)) explicitWatchlist = storedWl;
      } catch (e) {}

      // Track existing IDs from watch history
      const existingHistoryIds = new Set(items.map(i => String(i.id).replace(/^(idlix|lk21):/, '')));

      // For every item in explicitWatchlist that has never been played, add to items list
      for (const wItem of explicitWatchlist) {
        const cleanId = String(wItem.id).replace(/^(idlix|lk21):/, '');
        if (!existingHistoryIds.has(cleanId)) {
          const isSeries = wItem.type === 'series' || wItem.contentType === 'tv_series';
          const wSource = wItem.source || 'idlix';
          const prefix = wSource === 'lk21' ? 'lk21:' : 'idlix:';
          items.push({
            id: /^(idlix|lk21):/.test(String(wItem.id)) ? String(wItem.id) : `${prefix}${wItem.id}`,
            cleanId: cleanId,
            source: wSource,
            title: wItem.title,
            type: isSeries ? 'series' : 'movie',
            isSeries,
            isAnichin: wItem.source === 'anichin',
            episodeTitle: isSeries ? 'Episode 1 (Siap Ditonton)' : 'Film',
            poster: wItem.poster,
            currentTime: 0,
            duration: 0,
            progressPercent: 0,
            completed: false,
            isStarted: false,
            isBookmarked: true,
            lastWatched: wItem.dateAdded || Date.now(),
            rawEntry: wItem
          });
        }
      }

      this.cachedHistoryItems = [...items].filter(i => (i.currentTime > 5 || i.progressPercent > 0 || i.lastWatched > 0) && i.isStarted !== false).sort((a, b) => (b.lastWatched || 0) - (a.lastWatched || 0));

      const wishlistItems = items.filter(i => {
        const inProgress = !i.completed && (i.currentTime > 5 || i.progressPercent > 0) && i.progressPercent < 90;
        const cleanId = String(i.id).replace(/^(idlix|lk21):/, '');
        const isBookmarked = idlixBookmarks.includes(cleanId) || lk21Bookmarks.includes(cleanId) || explicitWatchlist.some(w => String(w.id).replace(/^(idlix|lk21):/, '') === cleanId);
        if (isBookmarked) i.isBookmarked = true;
        return inProgress || isBookmarked;
      });

      this.cachedWishlistItems = wishlistItems;
      this.cachedPlaylistItems = this.activePlaylistSubTab === 'wishlist' ? this.cachedWishlistItems : this.cachedHistoryItems;

      if (this.countWishlistTab) this.countWishlistTab.textContent = this.cachedWishlistItems.length;
      if (this.countHistoryTab) this.countHistoryTab.textContent = this.cachedHistoryItems.length;

      this.updatePlaylistCounts(this.cachedPlaylistItems);
      this.displayFilteredPlaylist();

    } catch (err) {
      console.error('Gagal memuat playlist riwayat:', err);
      this.playlistGrid.innerHTML = `<div class="web-empty-notice">Gagal memuat riwayat: ${err.message}</div>`;
    }
  }

  updatePlaylistCounts(items) {
    const elAll = document.getElementById('countPlaylistAll');
    const elProg = document.getElementById('countPlaylistInProgress');
    const elIdlix = document.getElementById('countPlaylistIdlix');
    const elAnime = document.getElementById('countPlaylistAnime');
    const elLocal = document.getElementById('countPlaylistLocal');

    if (elAll) elAll.textContent = items.length;
    if (elProg) elProg.textContent = items.filter(i => !i.completed && (i.currentTime > 5 || i.progressPercent > 0) && i.progressPercent < 90).length;
    if (elIdlix) elIdlix.textContent = items.filter(i => i.source === 'idlix' || i.source === 'lk21').length;
    if (elAnime) elAnime.textContent = items.filter(i => i.source === 'anime' || i.source === 'anichin' || i.isAnichin).length;
    if (elLocal) elLocal.textContent = items.filter(i => i.source === 'local').length;
  }

  filterPlaylist(filterKey) {
    this.activePlaylistFilter = filterKey;
    document.querySelectorAll('.playlist-filter-btn').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.filter === filterKey);
    });
    this.displayFilteredPlaylist();
  }

  displayFilteredPlaylist() {
    if (!this.playlistGrid) return;
    const filter = this.activePlaylistFilter;
    const currentList = this.activePlaylistSubTab === 'wishlist' ? this.cachedWishlistItems : this.cachedHistoryItems;
    this.cachedPlaylistItems = currentList;
    this.updatePlaylistCounts(currentList);

    let list = currentList || [];
    if (filter === 'in_progress') {
      list = list.filter(i => !i.completed && (i.currentTime > 5 || i.progressPercent > 0) && i.progressPercent < 90);
    } else if (filter === 'idlix') {
      list = list.filter(i => i.source === 'idlix' || i.source === 'lk21');
    } else if (filter === 'anime') {
      list = list.filter(i => i.source === 'anime' || i.source === 'anichin' || i.isAnichin);
    } else if (filter === 'local') {
      list = list.filter(i => i.source === 'local');
    }

    if (list.length === 0) {
      this.playlistGrid.innerHTML = '';
      if (this.playlistEmpty) this.playlistEmpty.classList.remove('hidden');
      return;
    }

    if (this.playlistEmpty) this.playlistEmpty.classList.add('hidden');
    this.playlistGrid.innerHTML = '';

    const isDetailMode = this.activePlaylistViewMode === 'detail';
    this.playlistGrid.className = isDetailMode ? 'playlist-grid mode-wishlist-detail' : 'playlist-grid mode-compact';

    list.forEach(item => {
      const card = isDetailMode ? this.createWishlistRowCard(item) : this.createCompactRowCard(item);
      this.playlistGrid.appendChild(card);
    });
  }

  formatTime(seconds) {
    if (!seconds || isNaN(seconds) || seconds < 0) return '0:00';
    const s = Math.floor(seconds);
    const m = Math.floor(s / 60);
    const h = Math.floor(m / 60);
    const remM = m % 60;
    const remS = s % 60;
    if (h > 0) {
      return `${h}:${remM.toString().padStart(2, '0')}:${remS.toString().padStart(2, '0')}`;
    }
    return `${remM}:${remS.toString().padStart(2, '0')}`;
  }

  formatRelativeTime(timestamp) {
    if (!timestamp) return 'Baru saja';
    const diff = Math.max(0, Date.now() - timestamp);
    const min = Math.floor(diff / 60000);
    const hour = Math.floor(min / 60);
    const day = Math.floor(hour / 24);

    if (min < 2) return 'Baru saja';
    if (min < 60) return `${min} menit lalu`;
    if (hour < 24) return `${hour} jam lalu`;
    if (day === 1) return 'Kemarin';
    if (day < 30) return `${day} hari lalu`;
    return `${Math.floor(day / 30)} bulan lalu`;
  }

  createWishlistRowCard(item) {
    const card = document.createElement('div');
    card.className = 'wishlist-row-card';

    const isDonghua = item.source === 'anichin' || item.isAnichin || item.isDonghua;
    let sourceLabel = 'ANIME';
    let sourceBadgeClass = 'badge-anime';
    if (isDonghua) {
      sourceLabel = 'DONGHUA';
      sourceBadgeClass = 'badge-donghua';
    } else if (item.source === 'lk21') {
      sourceLabel = item.type === 'movie' ? 'LK21 • FILM' : 'LK21 • SERIES';
      sourceBadgeClass = item.type === 'movie' ? 'badge-movie' : 'badge-series';
    } else if (item.source === 'idlix') {
      sourceLabel = item.type === 'movie' ? 'IDLIX • FILM' : 'IDLIX • SERIES';
      sourceBadgeClass = item.type === 'movie' ? 'badge-movie' : 'badge-series';
    } else if (item.source === 'local') {
      sourceLabel = 'LOKAL';
      sourceBadgeClass = 'badge-local';
    }

    const curFormatted = this.formatTime(item.currentTime);
    const durFormatted = this.formatTime(item.duration);
    const relTime = this.formatRelativeTime(item.lastWatched);
    const pct = Math.max(0, Math.min(100, item.progressPercent || 0));
    const isStarted = (item.currentTime > 5 || pct > 0);

    const posterSrc = item.poster || (item.filePath ? `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodeURIComponent(item.filePath)}&time=${Math.max(1, Math.floor(item.currentTime))}` : '');
    const posterHtml = posterSrc
      ? `<img class="wishlist-card-img" src="${posterSrc}" alt="${item.title}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"><div class="poster-placeholder hidden"><span>${(item.title || 'V').charAt(0)}</span></div>`
      : `<div class="poster-placeholder"><span>${(item.title || 'V').charAt(0)}</span></div>`;

    const rawMedia = item.rawEntry?.mediaObj;
    const rating = rawMedia?.voteAverage ? `★ ${parseFloat(rawMedia.voteAverage).toFixed(1)}` : '★ 8.5';
    const year = rawMedia?.releaseDate ? rawMedia.releaseDate.slice(0, 4) : '2024';
    const genres = (rawMedia?.genres || []).map(g => g.name).slice(0, 3).join(', ');
    const synopsis = rawMedia?.overview || item.rawEntry?.overview || 'Tonton episode dan tayangan favorit Anda dalam kualitas definisi tinggi dengan subtitle Bahasa Indonesia.';

    let statusPill = '';
    if (item.completed) {
      statusPill = '<span class="wishlist-status-pill status-completed">✓ Selesai Ditonton</span>';
    } else if (isStarted) {
      statusPill = `<span class="wishlist-status-pill status-in-progress">● Sedang Ditonton (${pct}%)</span>`;
    } else {
      statusPill = '<span class="wishlist-status-pill status-bookmarked">★ Tersimpan di Watchlist</span>';
    }

    const epBoxHeading = isStarted ? 'Episode Terakhir Ditonton' : (item.type === 'movie' ? 'Film Siap Ditonton' : 'Episode 1');
    const epBoxTitle = isStarted ? (item.episodeTitle || 'Episode Terakhir') : (item.type === 'movie' ? item.title : (item.episodeTitle || 'Episode 1'));
    const epTimeInfo = isStarted ? `${curFormatted} / ${durFormatted} (${pct}%) • ${relTime}` : 'Belum dimulai';

    card.innerHTML = `
      <div class="wishlist-card-media" title="Klik untuk buka detail ${item.title}">
        ${posterHtml}
        <div class="wishlist-media-overlay"></div>
        <span class="wishlist-badge-source ${sourceBadgeClass}">${sourceLabel}</span>
      </div>
      <div class="wishlist-card-content" title="Klik untuk buka detail ${item.title}">
        <h3 class="wishlist-card-title">${item.title}</h3>
        <div class="wishlist-card-meta">
          <span>${rating}</span>
          <span>•</span>
          <span>${year}</span>
          ${genres ? `<span>•</span><span>${genres}</span>` : ''}
          <span>•</span>
          <span>${relTime}</span>
        </div>
        <p class="wishlist-card-synopsis">${synopsis}</p>
        <div>${statusPill}</div>
      </div>
      <div class="wishlist-card-aside">
        <div class="wishlist-ep-box">
          <div class="wishlist-ep-label">${epBoxHeading}</div>
          <div class="wishlist-ep-title" title="${epBoxTitle}">${epBoxTitle}</div>
          <div class="wishlist-ep-time">${epTimeInfo}</div>
          ${isStarted ? `
            <div class="wishlist-progress-bar">
              <div class="wishlist-progress-fill" style="width: ${pct}%;"></div>
            </div>
          ` : ''}
        </div>
        <div class="wishlist-ep-actions">
          <button class="btn-wishlist-resume" title="Buka Halaman Detail untuk ${item.title}">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
            <span>${isStarted ? 'Lanjutkan' : 'Buka Detail'}</span>
          </button>
          <button class="btn-wishlist-remove" title="Hapus dari daftar">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor">
              <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
            </svg>
          </button>
        </div>
      </div>
    `;

    const triggerResume = () => this.resumePlaylistItem(item);
    card.querySelector('.wishlist-card-media')?.addEventListener('click', triggerResume);
    card.querySelector('.wishlist-card-content')?.addEventListener('click', triggerResume);
    card.querySelector('.btn-wishlist-resume')?.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerResume();
    });

    const btnRemove = card.querySelector('.btn-wishlist-remove');
    if (btnRemove) {
      btnRemove.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deletePlaylistItem(item, card);
      });
    }

    return card;
  }

  createCompactRowCard(item) {
    const card = document.createElement('div');
    card.className = 'compact-row-card';

    const isDonghua = item.source === 'anichin' || item.isAnichin || item.isDonghua;
    let sourceLabel = 'ANIME';
    let sourceBadgeClass = 'badge-anime';
    if (isDonghua) {
      sourceLabel = 'DONGHUA';
      sourceBadgeClass = 'badge-donghua';
    } else if (item.source === 'lk21') {
      sourceLabel = item.type === 'movie' ? 'LK21 • FILM' : 'LK21 • SERIES';
      sourceBadgeClass = item.type === 'movie' ? 'badge-movie' : 'badge-series';
    } else if (item.source === 'idlix') {
      sourceLabel = item.type === 'movie' ? 'IDLIX • FILM' : 'IDLIX • SERIES';
      sourceBadgeClass = item.type === 'movie' ? 'badge-movie' : 'badge-series';
    } else if (item.source === 'local') {
      sourceLabel = 'LOKAL';
      sourceBadgeClass = 'badge-local';
    }

    const curFormatted = this.formatTime(item.currentTime);
    const durFormatted = this.formatTime(item.duration);
    const relTime = this.formatRelativeTime(item.lastWatched);
    const pct = Math.max(0, Math.min(100, item.progressPercent || 0));
    const isStarted = (item.currentTime > 5 || pct > 0);

    const posterSrc = item.poster || (item.filePath ? `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodeURIComponent(item.filePath)}&time=${Math.max(1, Math.floor(item.currentTime))}` : '');
    const posterHtml = posterSrc
      ? `<img class="compact-thumb" src="${posterSrc}" alt="${item.title}" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';"><div class="compact-thumb hidden" style="display:flex;align-items:center;justify-content:center;background:#222;color:#888;"><span>${(item.title || 'V').charAt(0)}</span></div>`
      : `<div class="compact-thumb" style="display:flex;align-items:center;justify-content:center;background:#222;color:#888;"><span>${(item.title || 'V').charAt(0)}</span></div>`;

    card.innerHTML = `
      ${posterHtml}
      <div class="compact-info" title="Klik untuk buka detail ${item.title}">
        <div class="compact-title">${item.title}</div>
        <div class="compact-sub">
          <span class="playlist-badge ${sourceBadgeClass}">${sourceLabel}</span>
          <span>${item.episodeTitle || 'Episode'}</span>
          <span>• ${relTime}</span>
        </div>
      </div>
      <div class="compact-progress-wrap">
        <div style="font-size: 11px; color: #888; display: flex; justify-content: space-between;">
          <span>${curFormatted}</span>
          <span>${pct}%</span>
        </div>
        <div class="wishlist-progress-bar">
          <div class="wishlist-progress-fill" style="width: ${pct}%;"></div>
        </div>
      </div>
      <div class="compact-actions">
        <button class="btn-compact-resume" title="Buka Detail">
          <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          <span>${isStarted ? 'Lanjutkan' : 'Detail'}</span>
        </button>
        <button class="btn-compact-remove" title="Hapus dari daftar">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor">
            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
          </svg>
        </button>
      </div>
    `;

    const triggerResume = () => this.resumePlaylistItem(item);
    card.querySelector('.compact-info')?.addEventListener('click', triggerResume);
    card.querySelector('.btn-compact-resume')?.addEventListener('click', (e) => {
      e.stopPropagation();
      triggerResume();
    });

    const btnRemove = card.querySelector('.btn-compact-remove');
    if (btnRemove) {
      btnRemove.addEventListener('click', (e) => {
        e.stopPropagation();
        this.deletePlaylistItem(item, card);
      });
    }

    return card;
  }

  async resumePlaylistItem(item) {
    if (!item) return;

    if (item.source === 'local') {
      const series = (this.libraryData.seriesList || []).find(s => s.path === item.seriesPath) || {
        title: item.title,
        path: item.seriesPath,
        episodes: [{ name: item.episodeTitle, path: item.filePath }]
      };
      this.playEpisode(series, item.filePath, item.currentTime);
    } else if (item.source === 'lk21') {
      this.switchFilmSource('lk21', false);
      this.switchNavTab('idlix');
      if (window.lk21Manager) {
        const slug = item.slug || item.rawEntry?.mediaObj?.slug || (item.id ? String(item.id).replace(/^lk21:/, '') : '');
        const isSeries = item.type === 'series' || item.rawEntry?.mediaObj?.contentType === 'tv_series' || item.rawEntry?.mediaObj?.isSeries;
        const media = item.rawEntry?.mediaObj || {
          id: slug,
          slug,
          title: item.title,
          poster: item.poster,
          contentType: isSeries ? 'tv_series' : 'movie',
          isSeries
        };
        await window.lk21Manager.openDetail(media);
      }
    } else if (item.source === 'idlix') {
      this.switchFilmSource('idlix', false);
      this.switchNavTab('idlix');
      if (window.idlixManager) {
        const id = item.rawEntry?.seriesId || item.rawEntry?.mediaObj?.id || (item.id ? String(item.id).replace('idlix:', '') : '');
        const slug = item.slug || item.rawEntry?.mediaObj?.slug || id;
        const isSeries = item.type === 'series' || item.rawEntry?.mediaObj?.contentType === 'tv_series';
        const media = item.rawEntry?.mediaObj || {
          id: id,
          slug: slug,
          title: item.title,
          contentType: isSeries ? 'tv_series' : 'movie',
          posterPath: item.rawEntry?.mediaObj?.posterPath,
          backdropPath: item.rawEntry?.mediaObj?.backdropPath
        };
        await window.idlixManager.openDetail(media);
      }
    } else if (item.source === 'anime' || item.source === 'anichin' || item.isAnichin || item.isDonghua) {
      this.switchNavTab('web');
      if (window.otakudesuManager) {
        const isDonghua = item.source === 'anichin' || item.isAnichin || item.isDonghua ||
                          (item.url && item.url.includes('anichin')) ||
                          (item.slug && item.slug.includes('anichin'));
        const targetUrlOrSlug = item.slug || item.url || item.id;
        if (isDonghua) {
          await window.otakudesuManager.openAnichinDetail(targetUrlOrSlug);
        } else {
          await window.otakudesuManager.openAnimeDetail(targetUrlOrSlug);
        }
      }
    }
  }

  async deletePlaylistItem(item, cardEl) {
    if (!item) return;
    cardEl.style.transition = 'opacity 0.25s, transform 0.25s';
    cardEl.style.opacity = '0';
    cardEl.style.transform = 'scale(0.9)';

    setTimeout(async () => {
      cardEl.remove();
      this.cachedPlaylistItems = this.cachedPlaylistItems.filter(i => i.id !== item.id);
      this.cachedWishlistItems = this.cachedWishlistItems.filter(i => i.id !== item.id);
      this.cachedHistoryItems = this.cachedHistoryItems.filter(i => i.id !== item.id);

      if (this.countWishlistTab) this.countWishlistTab.textContent = this.cachedWishlistItems.length;
      if (this.countHistoryTab) this.countHistoryTab.textContent = this.cachedHistoryItems.length;
      this.updatePlaylistCounts(this.cachedPlaylistItems);

      if (window.electronAPI && typeof window.electronAPI.deleteHistoryItem === 'function') {
        await window.electronAPI.deleteHistoryItem(item.id, item.source);
      } else if (window.electronAPI && typeof window.electronAPI.deleteOnlineProgress === 'function') {
        await window.electronAPI.deleteOnlineProgress(item.id);
      }

      if (this.cachedPlaylistItems.length === 0) {
        if (this.playlistEmpty) this.playlistEmpty.classList.remove('hidden');
      }
    }, 250);
  }

  confirmClearAllPlaylist() {
    this.showConfirmDialog({
      title: 'Hapus Semua Riwayat Tontonan',
      message: 'Apakah Anda yakin ingin menghapus seluruh riwayat tontonan dan daftar putar? Tindakan ini tidak dapat dibatalkan.',
      confirmText: 'Ya, Hapus Semua',
      onConfirm: async () => {
        if (window.electronAPI && typeof window.electronAPI.clearAllHistory === 'function') {
          await window.electronAPI.clearAllHistory();
        }
        this.cachedPlaylistItems = [];
        this.updatePlaylistCounts([]);
        if (this.playlistGrid) this.playlistGrid.innerHTML = '';
        if (this.playlistEmpty) this.playlistEmpty.classList.remove('hidden');
      }
    });
  }

  async renderSettingsTab() {
    // 1. Single Unified Download & Storage Folder
    let curDl = '';
    if (window.electronAPI && typeof window.electronAPI.getDownloadPath === 'function') {
      try {
        curDl = await window.electronAPI.getDownloadPath();
      } catch (e) {
        console.warn('Gagal memuat setting download path:', e);
      }
    }
    const displayPath = curDl || (this.libraryData && this.libraryData.libraryPath) || 'Folder Media Video Player';
    if (this.settingDownloadFolderPath) {
      this.settingDownloadFolderPath.textContent = displayPath;
      this.settingDownloadFolderPath.title = displayPath;
    }
    if (this.settingMediaFolderPath) {
      this.settingMediaFolderPath.textContent = displayPath;
      this.settingMediaFolderPath.title = displayPath;
    }

    // 2. Playback Preferences (Seek, Speed, Skip Intro)
    if (this.selectSettingSeek) {
      const savedSeek = localStorage.getItem('keiol_pref_seek') || (window.controlsManager?.seekInterval || 10).toString();
      this.selectSettingSeek.value = savedSeek;
    }
    if (this.selectSettingSpeed) {
      const savedSpeed = localStorage.getItem('keiol_pref_speed') || '1.0';
      this.selectSettingSpeed.value = savedSpeed;
    }
    const inputSkip = document.getElementById('inputSettingSkipIntro');
    const savedSkip = parseInt(localStorage.getItem('vidplayer_skip_intro_duration') || '85', 10) || 85;
    if (inputSkip) {
      inputSkip.value = savedSkip;
    }
    document.querySelectorAll('.btn-preset-skip').forEach(pBtn => {
      pBtn.classList.toggle('active', parseInt(pBtn.dataset.sec, 10) === savedSkip);
    });

    // 3. Subtitle Settings Sync
    if (window.subtitleManager && typeof window.subtitleManager.syncInputsWithSettings === 'function') {
      window.subtitleManager.syncInputsWithSettings();
    }

    // 4. Hotkeys Table Sync
    if (window.shortcutsEngine && typeof window.shortcutsEngine.renderAllTables === 'function') {
      window.shortcutsEngine.renderAllTables();
    }

    // 5. Appearance Settings Sync
    this.initAppearanceSettings();
  }

  bindSidebarEvents() {
    // Sidebar toggle hamburger
    const btnToggleSidebar = document.getElementById('btnToggleSidebar');
    if (btnToggleSidebar && this.appSidebar) {
      btnToggleSidebar.addEventListener('click', () => {
        this.appSidebar.classList.toggle('collapsed');
        try {
          localStorage.setItem('keiol_sidebar_collapsed', this.appSidebar.classList.contains('collapsed'));
        } catch (e) {}
      });
      try {
        if (localStorage.getItem('keiol_sidebar_collapsed') === 'true') {
          this.appSidebar.classList.add('collapsed');
        }
      } catch (e) {}
    }

    // Accordion chevrons
    const chevronAnime = document.getElementById('btnToggleAnimeDropdown') || document.getElementById('chevronAnime');
    const dropdownAnime = document.getElementById('dropdownAnime');
    if (chevronAnime && dropdownAnime) {
      chevronAnime.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownAnime.classList.toggle('open');
        if (this.tabWeb) this.tabWeb.classList.toggle('dropdown-open', dropdownAnime.classList.contains('open'));
      });
    }

    const chevronIdlix = document.getElementById('btnToggleIdlixDropdown') || document.getElementById('chevronIdlix');
    const dropdownIdlix = document.getElementById('dropdownIdlix');
    if (chevronIdlix && dropdownIdlix) {
      chevronIdlix.addEventListener('click', (e) => {
        e.stopPropagation();
        dropdownIdlix.classList.toggle('open');
        if (this.tabIdlix) this.tabIdlix.classList.toggle('dropdown-open', dropdownIdlix.classList.contains('open'));
      });
    }

    // Anime dropdown sub-tab buttons
    const animeSubBtns = dropdownAnime ? dropdownAnime.querySelectorAll('.sidebar-sub-btn') : [];
    animeSubBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        animeSubBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const sub = btn.getAttribute('data-sub') || 'ongoing';
        if (window.otakudesuManager) {
          window.otakudesuManager.closeSeriesDetail();
          window.otakudesuManager.switchSubTab(sub);
        }
        this.switchNavTab('web');
      });
    });

    // Film & Series dropdown sub-tab buttons (routed to active film source: LK21 or Idlix)
    const idlixSubBtns = dropdownIdlix ? dropdownIdlix.querySelectorAll('.sidebar-sub-btn') : [];
    idlixSubBtns.forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        idlixSubBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        const sub = btn.getAttribute('data-sub') || 'all';
        const activeMgr = this.activeFilmSource === 'idlix' ? window.idlixManager : window.lk21Manager;
        if (activeMgr) {
          activeMgr.closeDetail();
          activeMgr.switchSubTab(sub);
        }
        this.switchNavTab('idlix');
      });
    });

    // Film & Series sidebar genre filter (routed to active film source)
    const selectGenre = document.getElementById('selectIdlixGenre');
    if (selectGenre) {
      selectGenre.addEventListener('change', (e) => {
        this.switchNavTab('idlix');
        const activeMgr = this.activeFilmSource === 'idlix' ? window.idlixManager : window.lk21Manager;
        if (activeMgr && typeof activeMgr.handleGenreSelect === 'function') {
          activeMgr.handleGenreSelect(e.target.value);
        }
      });
    }

    // Film & Series source switcher buttons (LK21 Utama vs Idlix Backup)
    document.getElementById('btnFilmSourceLk21')?.addEventListener('click', () => {
      this.switchFilmSource('lk21', true);
    });
    document.getElementById('btnFilmSourceIdlix')?.addEventListener('click', () => {
      this.switchFilmSource('idlix', true);
    });

    // Beranda Promo Explore links
    const btnHomeExploreAnime = document.getElementById('btnExploreAnime') || document.getElementById('btnHomeExploreAnime');
    if (btnHomeExploreAnime) {
      btnHomeExploreAnime.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.otakudesuManager) {
          window.otakudesuManager.closeSeriesDetail();
          window.otakudesuManager.switchSubTab('ongoing');
        }
        this.switchNavTab('web');
      });
    }

    const btnHomeExploreDonghua = document.getElementById('btnExploreDonghua');
    if (btnHomeExploreDonghua) {
      btnHomeExploreDonghua.addEventListener('click', (e) => {
        e.preventDefault();
        if (window.otakudesuManager) {
          window.otakudesuManager.closeSeriesDetail();
          window.otakudesuManager.switchSubTab('ongoing');
          setTimeout(() => {
            const sec = document.getElementById('webAnichinSection');
            if (sec) sec.scrollIntoView({ behavior: 'smooth' });
          }, 150);
        }
        this.switchNavTab('web');
      });
    }

    const btnHomeExploreIdlix = document.getElementById('btnExploreIdlix') || document.getElementById('btnHomeExploreIdlix');
    if (btnHomeExploreIdlix) {
      btnHomeExploreIdlix.addEventListener('click', (e) => {
        e.preventDefault();
        this.switchFilmSource('lk21', false);
        if (window.lk21Manager) {
          window.lk21Manager.closeDetail();
          window.lk21Manager.switchSubTab('all');
        }
        this.switchNavTab('idlix');
      });
    }
  }

  switchFilmSource(source, activateIfVisible = true) {
    const normalized = source === 'idlix' ? 'idlix' : 'lk21';
    this.activeFilmSource = normalized;

    const btnLk21 = document.getElementById('btnFilmSourceLk21');
    const btnIdlix = document.getElementById('btnFilmSourceIdlix');
    const subtitle = document.getElementById('filmSourceSubtitle');

    if (btnLk21) {
      btnLk21.classList.toggle('active', normalized === 'lk21');
      btnLk21.setAttribute('aria-selected', String(normalized === 'lk21'));
    }
    if (btnIdlix) {
      btnIdlix.classList.toggle('active', normalized === 'idlix');
      btnIdlix.setAttribute('aria-selected', String(normalized === 'idlix'));
    }
    if (subtitle) {
      subtitle.textContent = normalized === 'lk21'
        ? 'Sumber aktif: LK21 (Utama)'
        : 'Sumber aktif: Idlix (Backup)';
    }

    const dropdownIdlix = document.getElementById('dropdownIdlix');
    if (dropdownIdlix) {
      const activeMgr = normalized === 'idlix' ? window.idlixManager : window.lk21Manager;
      const activeSub = (activeMgr && (activeMgr.currentSubTab || activeMgr.activeSub)) || 'all';
      dropdownIdlix.querySelectorAll('.sidebar-sub-btn').forEach(b => {
        b.classList.toggle('active', b.getAttribute('data-sub') === activeSub);
      });
    }

    if (activateIfVisible && this.activeNav === 'idlix') {
      this.applyFilmSourceVisibility();
    }
  }

  applyFilmSourceVisibility() {
    const isIdlix = this.activeFilmSource === 'idlix';

    const lk21Billboard = document.getElementById('lk21Billboard');
    const lk21Dynamic = document.getElementById('lk21DynamicContainer');
    const lk21Detail = document.getElementById('lk21DetailContainer');

    const idlixAccountBar = document.getElementById('idlixAccountBar');
    const idlixBillboard = document.getElementById('idlixBillboard');
    const idlixDynamic = document.getElementById('idlixDynamicContainer');
    const idlixDetail = document.getElementById('idlixDetailContainer');

    if (isIdlix) {
      if (window.lk21Manager) window.lk21Manager.onTabDeactivated();
      lk21Billboard?.classList.add('hidden');
      lk21Dynamic?.classList.add('hidden');
      lk21Detail?.classList.add('hidden');

      idlixAccountBar?.classList.remove('hidden');
      if (window.idlixManager?.isDetailOpen) {
        idlixDetail?.classList.remove('hidden');
        idlixDynamic?.classList.add('hidden');
        idlixBillboard?.classList.add('hidden');
      } else {
        idlixDetail?.classList.add('hidden');
        idlixDynamic?.classList.remove('hidden');
        if (window.idlixManager?.billboardContent && !window.idlixManager?.searchQuery && !window.idlixManager?.isMediaGridActive) {
          idlixBillboard?.classList.remove('hidden');
        }
      }
      if (window.idlixManager) window.idlixManager.onTabActivated();
    } else {
      if (window.idlixManager) window.idlixManager.onTabDeactivated();
      idlixAccountBar?.classList.add('hidden');
      idlixBillboard?.classList.add('hidden');
      idlixDynamic?.classList.add('hidden');
      idlixDetail?.classList.add('hidden');

      if (window.lk21Manager?.isDetailOpen) {
        lk21Detail?.classList.remove('hidden');
        lk21Dynamic?.classList.add('hidden');
        lk21Billboard?.classList.add('hidden');
      } else {
        lk21Detail?.classList.add('hidden');
        lk21Dynamic?.classList.remove('hidden');
        if (window.lk21Manager?.billboardItems?.length > 0 && !window.lk21Manager?.searchQuery && !window.lk21Manager?.isMediaGridActive && !window.lk21Manager?.currentGenre) {
          lk21Billboard?.classList.remove('hidden');
        }
      }
      if (window.lk21Manager) window.lk21Manager.onTabActivated();
    }
  }

  async loadHomePromoRows(navSeq = null, force = false) {
    const sliderAnime = document.getElementById('sliderHomeAnime');
    const sliderDonghua = document.getElementById('sliderHomeDonghua');
    const sliderIdlix = document.getElementById('sliderHomeIdlix');

    if (!force && this._homePromoLoaded) {
      if (sliderAnime && sliderAnime.children.length > 0 &&
          sliderDonghua && sliderDonghua.children.length > 0 &&
          sliderIdlix && sliderIdlix.children.length > 0) {
        return;
      }
    }

    // 1. Anime Populer Promo Slider (Otakudesu)
    if (sliderAnime) {
      try {
        let animeItems = [];
        if (window.otakudesuManager && window.otakudesuManager.cache) {
          if (Array.isArray(window.otakudesuManager.cache.ongoing?.animeList)) {
            animeItems = window.otakudesuManager.cache.ongoing.animeList.slice(0, 10);
          }
        }
        if (animeItems.length === 0 && window.electronAPI && typeof window.electronAPI.otakudesuGetOngoing === 'function') {
          const res = await window.electronAPI.otakudesuGetOngoing(1);
          if (res?.animeList) animeItems = res.animeList.slice(0, 10);
        }

        if (animeItems.length > 0) {
          if (navSeq !== null && this._navSequence !== navSeq) return;
          if (this.activeNav !== 'home') return;
          if (window.otakudesuManager && typeof window.otakudesuManager.renderAnimeCard === 'function') {
            sliderAnime.innerHTML = animeItems.map(item => window.otakudesuManager.renderAnimeCard(item)).join('');
            window.otakudesuManager.bindCardClicks(sliderAnime);
          } else {
            sliderAnime.innerHTML = animeItems.map(item => `
              <div class="netflix-card otakudesu-card home-promo-card" data-slug="${this.escapeHtml(item.slug || '')}" data-url="${this.escapeHtml(item.url || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
                <div class="netflix-card-poster-wrap">
                  <img class="netflix-card-poster" src="${this.escapeHtml(item.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(item.title || '')}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
                  <span class="card-ep-badge">${this.escapeHtml(item.currentEpisode || item.episode || 'Ongoing')}</span>
                </div>
                <div class="netflix-card-info">
                  <h4 class="netflix-card-title">${this.escapeHtml(item.title || '')}</h4>
                </div>
              </div>
            `).join('');
            sliderAnime.querySelectorAll('.home-promo-card').forEach(card => {
              card.addEventListener('click', () => {
                const slug = card.getAttribute('data-slug');
                const url = card.getAttribute('data-url');
                this.switchNavTab('web');
                if (window.otakudesuManager) window.otakudesuManager.openAnimeDetail(url || slug);
              });
            });
          }
        }
      } catch (err) {
        console.warn('Error loading home anime promo:', err);
      }
    }

    // 2. Donghua Populer Promo Slider (Ani-Chin)
    if (sliderDonghua) {
      try {
        let donghuaItems = [];
        if (window.otakudesuManager && window.otakudesuManager.cache) {
          if (Array.isArray(window.otakudesuManager.cache.anichinOngoing?.animeList)) {
            donghuaItems = window.otakudesuManager.cache.anichinOngoing.animeList.slice(0, 10);
          }
        }
        if (donghuaItems.length === 0 && window.electronAPI && typeof window.electronAPI.anichinGetOngoing === 'function') {
          const res = await window.electronAPI.anichinGetOngoing(1);
          if (res?.animeList) donghuaItems = res.animeList.slice(0, 10);
        }

        if (donghuaItems.length > 0) {
          if (navSeq !== null && this._navSequence !== navSeq) return;
          if (this.activeNav !== 'home') return;
          if (window.otakudesuManager && typeof window.otakudesuManager.renderDonghuaBannerCard === 'function') {
            sliderDonghua.innerHTML = donghuaItems.map(item => window.otakudesuManager.renderDonghuaBannerCard(item)).join('');
            window.otakudesuManager.bindCardClicks(sliderDonghua);
          } else {
            sliderDonghua.innerHTML = donghuaItems.map(item => `
              <div class="netflix-card donghua-banner-card home-promo-card" data-slug="${this.escapeHtml(item.slug || '')}" data-url="${this.escapeHtml(item.url || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
                <div class="netflix-card-poster-wrap">
                  <img class="netflix-card-poster" src="${this.escapeHtml(item.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(item.title || '')}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
                  <span class="card-ep-badge">Donghua</span>
                </div>
                <div class="netflix-card-info">
                  <h4 class="netflix-card-title">${this.escapeHtml(item.title || '')}</h4>
                </div>
              </div>
            `).join('');
            sliderDonghua.querySelectorAll('.home-promo-card').forEach(card => {
              card.addEventListener('click', () => {
                const slug = card.getAttribute('data-slug');
                const url = card.getAttribute('data-url');
                this.switchNavTab('web');
                if (window.otakudesuManager) window.otakudesuManager.openAnichinDetail(url || slug);
              });
            });
          }
        }
      } catch (err) {
        console.warn('Error loading home donghua promo:', err);
      }
    }

    // 3. Film & Series Promo Slider (Primary Source: LK21 — Idlix tetap terisolasi hingga tabnya dibuka)
    if (sliderIdlix) {
      try {
        let filmItems = [];
        if (window.electronAPI && typeof window.electronAPI.lk21GetHome === 'function') {
          const homeRes = await window.electronAPI.lk21GetHome();
          filmItems = (homeRes?.featured || homeRes?.trending || homeRes?.movies || []).slice(0, 10);
        }

        if (filmItems.length > 0) {
          if (navSeq !== null && this._navSequence !== navSeq) return;
          if (this.activeNav !== 'home') return;
          sliderIdlix.innerHTML = '';
          if (window.lk21Manager && typeof window.lk21Manager.createMediaCard === 'function') {
            filmItems.forEach(item => {
              const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined);
              const card = window.lk21Manager.createMediaCard(item, isSeries);
              sliderIdlix.appendChild(card);
            });
          } else {
            sliderIdlix.innerHTML = filmItems.map(item => {
              const isSeries = Boolean(item.isSeries || item.contentType === 'tv_series' || item.numberOfSeasons !== undefined);
              const posterUrl = item.poster || item.posterPath || 'styles/placeholder-poster.png';
              const ratingNum = item.voteAverage ? parseFloat(item.voteAverage).toFixed(1) : '-';
              const rating = ratingNum !== '-' ? `★ ${ratingNum}` : '★ -';
              const quality = item.quality || 'HD';
              const metaText = isSeries ? 'Serial TV' : 'Film';
              return `
                <div class="idlix-card netflix-card home-promo-card" data-id="${this.escapeHtml(String(item.id || item.slug || ''))}" data-slug="${this.escapeHtml(item.slug || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
                  <div class="idlix-poster-wrap">
                    <img src="${this.escapeHtml(posterUrl)}" alt="${this.escapeHtml(item.title || '')}" class="idlix-poster-img" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
                    <div class="idlix-badge-rating">${rating}</div>
                    <div class="idlix-badge-quality">${this.escapeHtml(quality)}</div>
                    <span class="film-source-badge is-lk21">LK21</span>
                  </div>
                  <div class="idlix-card-info">
                    <h4 class="idlix-card-title card-title-text" title="${this.escapeHtml(item.title || '')}">${this.escapeHtml(item.title || '')}</h4>
                    <div class="idlix-card-meta">
                      <span>${metaText}</span>
                    </div>
                  </div>
                </div>
              `;
            }).join('');
            sliderIdlix.querySelectorAll('.home-promo-card').forEach(card => {
              card.addEventListener('click', () => {
                const slug = card.getAttribute('data-slug') || card.getAttribute('data-id');
                this.switchFilmSource('lk21', false);
                this.switchNavTab('idlix');
                if (window.lk21Manager) window.lk21Manager.openDetail({ id: slug, slug });
              });
            });
          }
        }
      } catch (err) {
        console.warn('Error loading home LK21 promo:', err);
      }
    }

    this._homePromoLoaded = true;

    // Bind slider arrows and horizontal wheel scroll for Beranda
    if (window.otakudesuManager && typeof window.otakudesuManager.bindSliderArrows === 'function') {
      const netflixContent = document.getElementById('netflixContent');
      if (netflixContent) {
        window.otakudesuManager.bindSliderArrows(netflixContent);
      }
    }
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

  initGlobalSearch() {
    this.searchSection = document.getElementById('searchSection');
    this.searchHistoryDropdown = document.getElementById('searchHistoryDropdown');
    this.searchHistoryKey = 'keiol_search_history';
    this.searchQueryDisplay = document.getElementById('searchHeaderQuery') || document.getElementById('searchQueryDisplay');
    this.searchStatusText = document.getElementById('searchHeaderSubtitle') || document.getElementById('searchStatusText');
    this.searchResultsContainer = document.getElementById('searchContentBody') || document.getElementById('searchResultsContainer');
    this.searchEmptyState = document.getElementById('searchEmptyContainer') || document.getElementById('searchEmptyState');
    this.btnClearGlobalSearch = document.getElementById('btnClearGlobalSearch');

    // Blocks
    this.searchBlockLocal = document.getElementById('searchBlockLocal');
    this.searchBlockAnime = document.getElementById('searchBlockAnime');
    this.searchBlockDonghua = document.getElementById('searchBlockDonghua');
    this.searchBlockMovies = document.getElementById('searchBlockMovies');
    this.searchBlockSeries = document.getElementById('searchBlockSeries');
    this.searchBlockComic = document.getElementById('searchBlockComic');

    // Badges
    this.countLocalSearch = document.getElementById('countSearchLocal') || document.getElementById('searchCountLocal');
    this.countAnimeSearch = document.getElementById('countSearchAnime') || document.getElementById('searchCountAnime');
    this.countDonghuaSearch = document.getElementById('countSearchDonghua') || document.getElementById('searchCountDonghua');
    this.countMoviesSearch = document.getElementById('countSearchMovies') || document.getElementById('searchCountMovies');
    this.countSeriesSearch = document.getElementById('countSearchSeries') || document.getElementById('searchCountSeries');
    this.countComicSearch = document.getElementById('countSearchComic');
    this.countAllSearch = document.getElementById('countSearchAll');
    this.searchTotalBadge = document.getElementById('searchTotalCountBadge');

    // Grids
    this.gridLocalSearch = document.getElementById('searchGridLocal') || document.getElementById('gridLocalSearch');
    this.gridAnimeSearch = document.getElementById('searchGridAnime') || document.getElementById('gridAnimeSearch');
    this.gridDonghuaSearch = document.getElementById('searchGridDonghua') || document.getElementById('gridDonghuaSearch');
    this.gridMoviesSearch = document.getElementById('searchGridMovies') || document.getElementById('gridMoviesSearch');
    this.gridSeriesSearch = document.getElementById('searchGridSeries') || document.getElementById('gridSeriesSearch');
    this.gridComicSearch = document.getElementById('searchGridComic');

    // Filter Chips
    this.searchFilterChips = document.getElementById('searchFilterBar') || document.getElementById('searchFilterChips');
    if (this.searchFilterChips) {
      this.searchFilterChips.querySelectorAll('.playlist-filter-btn, .search-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          this.searchFilterChips.querySelectorAll('.playlist-filter-btn, .search-chip').forEach(c => c.classList.remove('active'));
          chip.classList.add('active');
          const filter = chip.getAttribute('data-search-filter') || chip.getAttribute('data-filter') || 'all';
          this.applySearchFilter(filter);
        });
      });
    }

    // Input Search Handling
    let searchDebounce = null;
    if (this.inputSearchAnime) {
      this.inputSearchAnime.addEventListener('focus', () => {
        this.showSearchHistoryDropdown();
      });

      this.inputSearchAnime.addEventListener('click', () => {
        this.showSearchHistoryDropdown();
      });

      this.inputSearchAnime.addEventListener('input', (e) => {
        const query = (e.target.value || '').trim();
        if (this.btnClearGlobalSearch) {
          this.btnClearGlobalSearch.classList.toggle('hidden', !query);
        }
        this.showSearchHistoryDropdown(query);
        clearTimeout(searchDebounce);
        if (!query) {
          if (this.activeNav === 'search') {
            this.switchNavTab('home');
          }
          return;
        }
        searchDebounce = setTimeout(() => {
          if (query.length >= 2) {
            this.executeGlobalSearch(query, { saveHistory: true });
          }
        }, 350);
      });

      this.inputSearchAnime.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          clearTimeout(searchDebounce);
          const query = (this.inputSearchAnime.value || '').trim();
          if (query.length >= 1) {
            this.hideSearchHistoryDropdown();
            this.executeGlobalSearch(query, { saveHistory: true });
          }
        } else if (e.key === 'Escape') {
          this.hideSearchHistoryDropdown();
        }
      });
    }

    if (this.searchHistoryDropdown) {
      this.searchHistoryDropdown.addEventListener('mousedown', (e) => {
        // Prevent input blur before click handlers inside dropdown execute
        e.preventDefault();
      });
    }

    document.addEventListener('click', (e) => {
      const titlebarCenter = document.getElementById('titlebarCenter');
      if (titlebarCenter && !titlebarCenter.contains(e.target)) {
        this.hideSearchHistoryDropdown();
      }
    });

    if (this.btnClearGlobalSearch) {
      this.btnClearGlobalSearch.addEventListener('click', () => {
        if (this.inputSearchAnime) {
          this.inputSearchAnime.value = '';
        }
        this.btnClearGlobalSearch.classList.add('hidden');
        this.showSearchHistoryDropdown('');
        this.switchNavTab('home');
      });
    }
  }

  getSearchHistory() {
    try {
      const raw = localStorage.getItem(this.searchHistoryKey);
      const parsed = raw ? JSON.parse(raw) : [];
      if (!Array.isArray(parsed)) return [];
      return parsed
        .map(item => (typeof item === 'string' ? { query: item, timestamp: Date.now() } : item))
        .filter(item => item && typeof item.query === 'string' && item.query.trim().length > 0);
    } catch (e) {
      return [];
    }
  }

  saveSearchHistory(query) {
    const clean = (query || '').trim();
    if (clean.length < 2) return;
    try {
      const existing = this.getSearchHistory().filter(
        item => item.query.toLowerCase() !== clean.toLowerCase()
      );
      existing.unshift({ query: clean, timestamp: Date.now() });
      const trimmed = existing.slice(0, 15);
      localStorage.setItem(this.searchHistoryKey, JSON.stringify(trimmed));
      if (this.searchHistoryDropdown && !this.searchHistoryDropdown.classList.contains('hidden')) {
        this.renderSearchHistoryDropdown((this.inputSearchAnime?.value || '').trim());
      }
    } catch (e) {}
  }

  removeSearchHistoryItem(query) {
    const target = (query || '').trim().toLowerCase();
    try {
      const next = this.getSearchHistory().filter(
        item => item.query.toLowerCase() !== target
      );
      localStorage.setItem(this.searchHistoryKey, JSON.stringify(next));
      this.renderSearchHistoryDropdown((this.inputSearchAnime?.value || '').trim());
    } catch (e) {}
  }

  clearSearchHistory() {
    try {
      localStorage.removeItem(this.searchHistoryKey);
      this.hideSearchHistoryDropdown();
    } catch (e) {}
  }

  showSearchHistoryDropdown(filterText = null) {
    if (!this.searchHistoryDropdown) return;
    const text = filterText !== null ? filterText : (this.inputSearchAnime?.value || '').trim();
    this.renderSearchHistoryDropdown(text);
  }

  hideSearchHistoryDropdown() {
    if (this.searchHistoryDropdown) {
      this.searchHistoryDropdown.classList.add('hidden');
    }
  }

  renderSearchHistoryDropdown(filterText = '') {
    if (!this.searchHistoryDropdown) return;
    const allItems = this.getSearchHistory();
    const filter = (filterText || '').trim().toLowerCase();
    const items = filter
      ? allItems.filter(item => item.query.toLowerCase().includes(filter))
      : allItems;

    if (items.length === 0) {
      this.searchHistoryDropdown.innerHTML = '';
      this.searchHistoryDropdown.classList.add('hidden');
      return;
    }

    this.searchHistoryDropdown.innerHTML = `
      <div class="search-history-header">
        <span>Riwayat Pencarian</span>
        <button type="button" class="search-history-clear-all" id="btnClearAllSearchHistory" title="Hapus semua riwayat pencarian">Hapus Semua</button>
      </div>
      <div class="search-history-list">
        ${items.map(item => `
          <div class="search-history-item" role="option">
            <button type="button" class="search-history-select-btn" data-query="${this.escapeHtml(item.query)}">
              <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true">
                <path d="M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.954 8.954 0 0 0 13 21a9 9 0 0 0 0-18zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12z"/>
              </svg>
              <span class="search-history-query-text">${this.escapeHtml(item.query)}</span>
            </button>
            <button type="button" class="search-history-delete-btn" data-query="${this.escapeHtml(item.query)}" title="Hapus riwayat ini" aria-label="Hapus ${this.escapeHtml(item.query)}">&times;</button>
          </div>
        `).join('')}
      </div>
    `;

    this.searchHistoryDropdown.classList.remove('hidden');

    const clearBtn = this.searchHistoryDropdown.querySelector('#btnClearAllSearchHistory');
    if (clearBtn) {
      clearBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.clearSearchHistory();
      });
    }

    this.searchHistoryDropdown.querySelectorAll('.search-history-select-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const q = btn.getAttribute('data-query') || '';
        if (!q) return;
        if (this.inputSearchAnime) {
          this.inputSearchAnime.value = q;
        }
        if (this.btnClearGlobalSearch) {
          this.btnClearGlobalSearch.classList.remove('hidden');
        }
        this.hideSearchHistoryDropdown();
        this.executeGlobalSearch(q, { saveHistory: true });
      });
    });

    this.searchHistoryDropdown.querySelectorAll('.search-history-delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const q = btn.getAttribute('data-query') || '';
        this.removeSearchHistoryItem(q);
      });
    });
  }

  applySearchFilter(filter) {
    if (this.searchBlockLocal) this.searchBlockLocal.style.display = (filter === 'all' || filter === 'local') ? '' : 'none';
    if (this.searchBlockAnime) this.searchBlockAnime.style.display = (filter === 'all' || filter === 'anime') ? '' : 'none';
    if (this.searchBlockDonghua) this.searchBlockDonghua.style.display = (filter === 'all' || filter === 'donghua') ? '' : 'none';
    if (this.searchBlockMovies) this.searchBlockMovies.style.display = (filter === 'all' || filter === 'movies') ? '' : 'none';
    if (this.searchBlockSeries) this.searchBlockSeries.style.display = (filter === 'all' || filter === 'series') ? '' : 'none';
    if (this.searchBlockComic) this.searchBlockComic.style.display = (filter === 'all' || filter === 'comic') ? '' : 'none';
  }

  async executeGlobalSearch(query, options = {}) {
    if (options && options.saveHistory) {
      const currentVal = (this.inputSearchAnime?.value || '').trim();
      if (!currentVal || currentVal === query.trim()) {
        this.saveSearchHistory(query);
      }
    }
    this.switchNavTab('search');
    if (this.searchQueryDisplay) this.searchQueryDisplay.textContent = `"${query}"`;
    if (this.searchStatusText) this.searchStatusText.textContent = 'Mencari di seluruh video lokal, anime, donghua, film, dan series...';
    if (this.searchEmptyState) this.searchEmptyState.classList.add('hidden');

    // Reset grids
    if (this.gridLocalSearch) this.gridLocalSearch.innerHTML = '';
    if (this.gridAnimeSearch) this.gridAnimeSearch.innerHTML = '';
    if (this.gridDonghuaSearch) this.gridDonghuaSearch.innerHTML = '';
    if (this.gridMoviesSearch) this.gridMoviesSearch.innerHTML = '';
    if (this.gridSeriesSearch) this.gridSeriesSearch.innerHTML = '';
    if (this.gridComicSearch) this.gridComicSearch.innerHTML = '';

    // Parallel fetch across Local, Anime, Donghua, Movies, Series, Komik
    const pLocal = (async () => {
      const q = query.toLowerCase();
      const results = [];
      const seriesList = this.libraryData?.seriesList || [];
      const movies = this.libraryData?.movies || [];

      seriesList.forEach(s => {
        if (s.title && s.title.toLowerCase().includes(q)) {
          results.push({ title: s.title, poster: s.poster || (s.episodes && s.episodes[0]?.poster), path: s.episodes && s.episodes[0]?.path, isSeries: true });
        }
      });
      movies.forEach(m => {
        if ((m.title && m.title.toLowerCase().includes(q)) || (m.fileName && m.fileName.toLowerCase().includes(q))) {
          results.push({ title: m.title || m.fileName, poster: m.poster, path: m.filePath || m.path, isSeries: false });
        }
      });
      return results;
    })();

    const pAnime = (async () => {
      try {
        if (window.electronAPI && typeof window.electronAPI.otakudesuSearch === 'function') {
          const res = await window.electronAPI.otakudesuSearch(query);
          return Array.isArray(res) ? res : (res?.animeList || []);
        }
      } catch (e) {
        console.warn('Otakudesu search error:', e);
      }
      return [];
    })();

    const pDonghua = (async () => {
      try {
        if (window.electronAPI && typeof window.electronAPI.anichinSearch === 'function') {
          const res = await window.electronAPI.anichinSearch(query);
          return Array.isArray(res) ? res : (res?.animeList || []);
        }
      } catch (e) {
        console.warn('Anichin search error:', e);
      }
      return [];
    })();

    const pFilmCombined = (async () => {
      const tasks = [];
      if (window.electronAPI && typeof window.electronAPI.lk21Search === 'function') {
        tasks.push(
          window.electronAPI.lk21Search(query)
            .then(res => (Array.isArray(res?.results) ? res.results : []).map(i => ({ ...i, source: 'lk21' })))
            .catch(e => { console.warn('LK21 search error:', e); return []; })
        );
      }
      if (window.electronAPI && typeof window.electronAPI.idlixSearch === 'function') {
        tasks.push(
          window.electronAPI.idlixSearch(query)
            .then(res => (Array.isArray(res) ? res : (res?.results || [])).map(i => ({ ...i, source: 'idlix' })))
            .catch(e => { console.warn('Idlix search error:', e); return []; })
        );
      }
      if (tasks.length === 0) return [];
      const [lk21Items = [], idlixItems = []] = await Promise.all(tasks);
      return [...lk21Items, ...idlixItems];
    })();

    const pComic = (async () => {
      try {
        const tasks = [];
        if (window.electronAPI && typeof window.electronAPI.bacakomikSearch === 'function') {
          tasks.push(
            window.electronAPI.bacakomikSearch(query)
              .then(res => (Array.isArray(res) ? res : (res?.items || [])))
              .catch(e => { console.warn('BacaKomik search error:', e); return []; })
          );
        }
        if (window.electronAPI && typeof window.electronAPI.comixSearch === 'function') {
          tasks.push(
            window.electronAPI.comixSearch(query)
              .then(res => (Array.isArray(res) ? res : (res?.items || [])))
              .catch(e => { console.warn('Comix search error:', e); return []; })
          );
        }
        if (tasks.length === 0) return [];
        const [bacaItems = [], comixItems = []] = await Promise.all(tasks);
        const merged = [];
        const maxLen = Math.max(bacaItems.length, comixItems.length);
        for (let i = 0; i < maxLen; i++) {
          if (bacaItems[i]) merged.push(bacaItems[i]);
          if (comixItems[i]) merged.push(comixItems[i]);
        }
        return merged;
      } catch (e) {
        console.warn('Comic search error:', e);
      }
      return [];
    })();

    const [localRes, animeRes, donghuaRes, idlixRes, comicRes] = await Promise.all([pLocal, pAnime, pDonghua, pFilmCombined, pComic]);

    const moviesRes = idlixRes.filter(i => i.type === 'movie' || (!i.type && !i.isSeries));
    const seriesRes = idlixRes.filter(i => i.type === 'tv' || i.type === 'series' || i.isSeries);

    // Update counts (both filter chips and category block headers)
    if (this.countLocalSearch) this.countLocalSearch.textContent = `${localRes.length}`;
    if (this.countAnimeSearch) this.countAnimeSearch.textContent = `${animeRes.length}`;
    if (this.countDonghuaSearch) this.countDonghuaSearch.textContent = `${donghuaRes.length}`;
    if (this.countMoviesSearch) this.countMoviesSearch.textContent = `${moviesRes.length}`;
    if (this.countSeriesSearch) this.countSeriesSearch.textContent = `${seriesRes.length}`;
    if (this.countComicSearch) this.countComicSearch.textContent = `${comicRes.length}`;

    const hdrLocal = document.getElementById('searchCountLocal');
    const hdrAnime = document.getElementById('searchCountAnime');
    const hdrDonghua = document.getElementById('searchCountDonghua');
    const hdrMovies = document.getElementById('searchCountMovies');
    const hdrSeries = document.getElementById('searchCountSeries');
    const hdrComic = document.getElementById('searchCountComic');
    if (hdrLocal) hdrLocal.textContent = `${localRes.length} hasil`;
    if (hdrAnime) hdrAnime.textContent = `${animeRes.length} hasil`;
    if (hdrDonghua) hdrDonghua.textContent = `${donghuaRes.length} hasil`;
    if (hdrMovies) hdrMovies.textContent = `${moviesRes.length} hasil`;
    if (hdrSeries) hdrSeries.textContent = `${seriesRes.length} hasil`;
    if (hdrComic) hdrComic.textContent = `${comicRes.length} hasil`;

    if (this.searchBlockLocal) this.searchBlockLocal.classList.toggle('hidden', localRes.length === 0);
    if (this.searchBlockAnime) this.searchBlockAnime.classList.toggle('hidden', animeRes.length === 0);
    if (this.searchBlockDonghua) this.searchBlockDonghua.classList.toggle('hidden', donghuaRes.length === 0);
    if (this.searchBlockMovies) this.searchBlockMovies.classList.toggle('hidden', moviesRes.length === 0);
    if (this.searchBlockSeries) this.searchBlockSeries.classList.toggle('hidden', seriesRes.length === 0);
    if (this.searchBlockComic) this.searchBlockComic.classList.toggle('hidden', comicRes.length === 0);

    const totalCount = localRes.length + animeRes.length + donghuaRes.length + moviesRes.length + seriesRes.length + comicRes.length;
    if (this.countAllSearch) this.countAllSearch.textContent = `${totalCount}`;
    if (this.searchTotalBadge) this.searchTotalBadge.textContent = `${totalCount} Judul Ditemukan`;
    if (this.searchStatusText) {
      this.searchStatusText.textContent = `Ditemukan ${totalCount} hasil pencarian untuk "${query}"`;
    }

    if (totalCount === 0 && this.searchEmptyState) {
      this.searchEmptyState.classList.remove('hidden');
    }

    // Populate Grids
    if (this.gridLocalSearch && localRes.length > 0) {
      this.gridLocalSearch.innerHTML = localRes.map(item => `
        <div class="netflix-card search-card-local" data-path="${this.escapeHtml(item.path || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
          <div class="netflix-card-poster-wrap">
            <img class="netflix-card-poster" src="${this.escapeHtml(item.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(item.title || '')}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
            <span class="card-ep-badge">${item.isSeries ? 'Serial Lokal' : 'Film Lokal'}</span>
          </div>
          <div class="netflix-card-info">
            <h4 class="netflix-card-title">${this.escapeHtml(item.title || '')}</h4>
          </div>
        </div>
      `).join('');
      this.gridLocalSearch.querySelectorAll('.search-card-local').forEach(c => {
        c.addEventListener('click', () => {
          const filePath = c.getAttribute('data-path');
          if (filePath && window.playerCore) {
            this.showPlayerView();
            window.playerCore.loadFile(filePath);
          }
        });
      });
    }

    if (this.gridAnimeSearch && animeRes.length > 0) {
      if (window.otakudesuManager && typeof window.otakudesuManager.renderAnimeCard === 'function') {
        this.gridAnimeSearch.innerHTML = animeRes.map(item => window.otakudesuManager.renderAnimeCard(item)).join('');
        window.otakudesuManager.bindCardClicks(this.gridAnimeSearch);
      } else {
        this.gridAnimeSearch.innerHTML = animeRes.map(item => `
          <div class="netflix-card search-card-anime otakudesu-card" data-slug="${this.escapeHtml(item.slug || '')}" data-url="${this.escapeHtml(item.url || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
            <div class="netflix-card-poster-wrap">
              <img class="netflix-card-poster" src="${this.escapeHtml(item.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(item.title || '')}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
              <span class="card-ep-badge">${this.escapeHtml(item.status || item.currentEpisode || 'Anime')}</span>
            </div>
            <div class="netflix-card-info">
              <h4 class="netflix-card-title">${this.escapeHtml(item.title || '')}</h4>
            </div>
          </div>
        `).join('');
        this.gridAnimeSearch.querySelectorAll('.search-card-anime').forEach(c => {
          c.addEventListener('click', () => {
            const slug = c.getAttribute('data-slug');
            const url = c.getAttribute('data-url');
            this.switchNavTab('web');
            if (window.otakudesuManager) window.otakudesuManager.openAnimeDetail(url || slug);
          });
        });
      }
    }

    if (this.gridDonghuaSearch && donghuaRes.length > 0) {
      if (window.otakudesuManager && typeof window.otakudesuManager.renderDonghuaBannerCard === 'function') {
        this.gridDonghuaSearch.innerHTML = donghuaRes.map(item => window.otakudesuManager.renderDonghuaBannerCard(item)).join('');
        window.otakudesuManager.bindCardClicks(this.gridDonghuaSearch);
      } else {
        this.gridDonghuaSearch.innerHTML = donghuaRes.map(item => `
          <div class="netflix-card search-card-donghua otakudesu-card" data-slug="${this.escapeHtml(item.slug || '')}" data-url="${this.escapeHtml(item.url || '')}" tabindex="0" role="article" aria-label="${this.escapeHtml(item.title || '')}">
            <div class="netflix-card-poster-wrap">
              <img class="netflix-card-poster" src="${this.escapeHtml(item.poster || 'styles/placeholder-poster.png')}" alt="${this.escapeHtml(item.title || '')}" loading="lazy" onerror="this.src='styles/placeholder-poster.png'">
              <span class="card-ep-badge">Donghua</span>
            </div>
            <div class="netflix-card-info">
              <h4 class="netflix-card-title">${this.escapeHtml(item.title || '')}</h4>
            </div>
          </div>
        `).join('');
        this.gridDonghuaSearch.querySelectorAll('.search-card-donghua').forEach(c => {
          c.addEventListener('click', () => {
            const slug = c.getAttribute('data-slug');
            const url = c.getAttribute('data-url');
            this.switchNavTab('web');
            if (window.otakudesuManager) window.otakudesuManager.openAnichinDetail(url || slug);
          });
        });
      }
    }

    if (this.gridMoviesSearch && moviesRes.length > 0) {
      this.gridMoviesSearch.innerHTML = '';
      moviesRes.forEach(item => {
        if (item.source === 'lk21' && window.lk21Manager && typeof window.lk21Manager.createMediaCard === 'function') {
          const card = window.lk21Manager.createMediaCard(item, false);
          card.addEventListener('click', () => {
            this.switchFilmSource('lk21', false);
            this.switchNavTab('idlix');
          }, true);
          this.gridMoviesSearch.appendChild(card);
        } else if (window.idlixManager && typeof window.idlixManager.createMediaCard === 'function') {
          const card = window.idlixManager.createMediaCard(item, false);
          card.addEventListener('click', () => {
            this.switchFilmSource('idlix', false);
            this.switchNavTab('idlix');
          }, true);
          this.gridMoviesSearch.appendChild(card);
        }
      });
    }

    if (this.gridSeriesSearch && seriesRes.length > 0) {
      this.gridSeriesSearch.innerHTML = '';
      seriesRes.forEach(item => {
        if (item.source === 'lk21' && window.lk21Manager && typeof window.lk21Manager.createMediaCard === 'function') {
          const card = window.lk21Manager.createMediaCard(item, true);
          card.addEventListener('click', () => {
            this.switchFilmSource('lk21', false);
            this.switchNavTab('idlix');
          }, true);
          this.gridSeriesSearch.appendChild(card);
        } else if (window.idlixManager && typeof window.idlixManager.createMediaCard === 'function') {
          const card = window.idlixManager.createMediaCard(item, true);
          card.addEventListener('click', () => {
            this.switchFilmSource('idlix', false);
            this.switchNavTab('idlix');
          }, true);
          this.gridSeriesSearch.appendChild(card);
        }
      });
    }

    if (this.gridComicSearch && comicRes.length > 0) {
      this.gridComicSearch.innerHTML = '';
      comicRes.forEach(item => {
        if (window.comicManager && typeof window.comicManager.createComicCard === 'function') {
          const card = window.comicManager.createComicCard(item);
          this.gridComicSearch.appendChild(card);
        }
      });
    }

    // Bind slider arrows and expand buttons in search results
    if (this.searchSection) {
      if (window.otakudesuManager && typeof window.otakudesuManager.bindSliderArrows === 'function') {
        window.otakudesuManager.bindSliderArrows(this.searchSection);
      }
      this.bindSearchExpandButtons();
    }
  }

  bindSearchExpandButtons() {
    if (!this.searchSection) return;
    this.searchSection.querySelectorAll('.btn-search-expand').forEach(btn => {
      if (btn._expandBound) return;
      btn._expandBound = true;
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const targetId = btn.getAttribute('data-target');
        const gridEl = document.getElementById(targetId);
        if (!gridEl) return;

        const isExpanded = gridEl.classList.toggle('search-full-grid');
        gridEl.classList.toggle('search-horizontal-slider', !isExpanded);
        gridEl.classList.toggle('web-horizontal-slider', !isExpanded);
        gridEl.classList.toggle('home-slider', !isExpanded);
        btn.textContent = isExpanded ? 'Tampilkan Baris ‹' : 'Lihat Selengkapnya ›';

        const wrapper = gridEl.closest('.web-slider-wrapper');
        if (wrapper) {
          wrapper.querySelectorAll('.btn-slider-arrow').forEach(arr => {
            arr.style.display = isExpanded ? 'none' : '';
          });
        }
      });
    });
  }

  initAppearanceSettings() {
    const swatches = document.getElementById('themeColorPalette') || document.getElementById('swatchesAccent');
    const selectThemeBg = document.getElementById('selectThemeBg');
    const selectThemeDensity = document.getElementById('selectThemeDensity');

    let savedColor = '#E50914';
    let savedBg = 'slate';
    let savedDensity = 'comfortable';
    try {
      savedColor = localStorage.getItem('keiol_theme_accent') || '#E50914';
      savedBg = localStorage.getItem('keiol_theme_bg') || 'slate';
      savedDensity = localStorage.getItem('keiol_theme_density') || 'comfortable';
    } catch (e) {}

    if (swatches) {
      swatches.querySelectorAll('.color-swatch').forEach(btn => {
        const btnCol = btn.getAttribute('data-color') || '';
        btn.classList.toggle('active', btnCol.toLowerCase() === savedColor.toLowerCase());
        btn.onclick = () => {
          swatches.querySelectorAll('.color-swatch').forEach(b => b.classList.remove('active'));
          btn.classList.add('active');
          const col = btn.getAttribute('data-color') || '#E50914';
          document.documentElement.style.setProperty('--accent-color', col);
          document.documentElement.style.setProperty('--accent-hover', col);
          document.documentElement.style.setProperty('--netflix-red', col);
          try {
            localStorage.setItem('keiol_theme_accent', col);
          } catch (e) {}
          if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
            window.controlsManager.showToast(`Warna aksen diubah: ${col}`);
          }
        };
      });
    }

    if (selectThemeBg) {
      selectThemeBg.value = savedBg;
      selectThemeBg.onchange = () => {
        const val = selectThemeBg.value;
        if (val === 'oled') {
          document.documentElement.style.setProperty('--bg-primary', '#000000');
          document.documentElement.style.setProperty('--bg-secondary', '#050505');
        } else if (val === 'midnight') {
          document.documentElement.style.setProperty('--bg-primary', '#0B0F19');
          document.documentElement.style.setProperty('--bg-secondary', '#111827');
        } else {
          document.documentElement.style.setProperty('--bg-primary', '#0F0F14');
          document.documentElement.style.setProperty('--bg-secondary', '#141419');
        }
        try {
          localStorage.setItem('keiol_theme_bg', val);
        } catch (e) {}
      };
    }

    if (selectThemeDensity) {
      selectThemeDensity.value = savedDensity;
      selectThemeDensity.onchange = () => {
        const val = selectThemeDensity.value;
        document.body.classList.toggle('density-compact', val === 'compact');
        try {
          localStorage.setItem('keiol_theme_density', val);
        } catch (e) {}
      };
    }
  }

  navigateWebUrl() {
    if (!this.inputWebUrl) return;
    let raw = this.inputWebUrl.value.trim();
    if (!raw) return;

    if (!raw.startsWith('http://') && !raw.startsWith('https://')) {
      raw = `https://${raw}`;
      this.inputWebUrl.value = raw;
    }

    if (this.webIframe) {
      this.webIframe.src = raw;
      if (this.webPlaceholder) this.webPlaceholder.classList.add('hidden');
    }
  }

  renderBillboard() {
    const cw = this.libraryData.continueWatching;

    if (cw && cw.episodePath) {
      this.billboardTitle.textContent = cw.title;
      this.billboardDesc.textContent = `${cw.episodeName} • Sedang Ditonton`;

      const dur = cw.duration || 0;
      const cur = cw.currentTime || 0;
      const pct = dur > 0 ? Math.min(100, Math.round((cur / dur) * 100)) : 0;

      this.billboardProgressFill.style.width = `${pct}%`;
      this.billboardProgressText.textContent = `${this.formatTime(cur)} / ${this.formatTime(dur)} (${pct}%)`;

      // Extract exact frame where the user left off for billboard backdrop
      const encodedEp = encodeURIComponent(cw.episodePath);
      const timeSec = Math.floor(cur);
      const heroThumb = `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodedEp}&time=${timeSec}&width=1280`;
      if (this.billboardBackdrop) {
        this.billboardBackdrop.style.backgroundImage = `url("${heroThumb}")`;
        this.billboardBackdrop.style.backgroundSize = 'cover';
        this.billboardBackdrop.style.backgroundPosition = 'center';
      }

      this.billboardSection.classList.remove('hidden');
    } else if (this.libraryData.seriesList && this.libraryData.seriesList.length > 0) {
      const first = this.libraryData.seriesList[0];
      this.billboardTitle.textContent = first.title;
      this.billboardDesc.textContent = `${first.episodesCount} Episode tersedia`;
      this.billboardProgressFill.style.width = '0%';
      this.billboardProgressText.textContent = 'Mulai Menonton';

      if (first.episodes && first.episodes.length > 0) {
        const encodedEp = encodeURIComponent(first.episodes[0].path);
        const heroThumb = `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodedEp}&width=1280`;
        if (this.billboardBackdrop) {
          this.billboardBackdrop.style.backgroundImage = `url("${heroThumb}")`;
          this.billboardBackdrop.style.backgroundSize = 'cover';
          this.billboardBackdrop.style.backgroundPosition = 'center';
        }
      }

      this.billboardSection.classList.remove('hidden');
    } else if (this.libraryData.movies && this.libraryData.movies.length > 0) {
      const first = this.libraryData.movies[0];
      this.billboardTitle.textContent = first.title;
      this.billboardDesc.textContent = 'Film Tunggal';
      this.billboardProgressFill.style.width = '0%';
      this.billboardProgressText.textContent = 'Mulai Menonton';
      this.billboardSection.classList.remove('hidden');
    } else {
      this.billboardSection.classList.add('hidden');
    }
  }

  renderRows() {
    const query = this.searchQuery;
    const seriesList = (this.libraryData.seriesList || []).filter(s => {
      if (!query) return true;
      return s.title.toLowerCase().includes(query);
    });

    const moviesList = (this.libraryData.movies || []).filter(m => {
      if (!query) return true;
      return m.title.toLowerCase().includes(query);
    });

    const cw = this.libraryData.continueWatching;
    const hasAnyContent = seriesList.length > 0 || moviesList.length > 0;

    if (!hasAnyContent) {
      this.galleryEmpty.classList.remove('hidden');
      this.rowContinue.classList.add('hidden');
      if (this.rowMedia) this.rowMedia.classList.add('hidden');
      return;
    }

    this.galleryEmpty.classList.add('hidden');

    // 1. Continue Watching Row (displays frame from last watched position)
    if (cw && cw.episodePath && !query) {
      this.rowContinue.classList.remove('hidden');
      this.sliderContinue.innerHTML = '';

      const encodedEp = encodeURIComponent(cw.episodePath);
      const timeSec = Math.floor(cw.currentTime || 0);
      const lastWatchedThumb = `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodedEp}&time=${timeSec}`;

      const card = this.createNetflixCard({
        title: cw.title,
        subtitle: cw.episodeName,
        badgeText: 'Lanjutkan',
        customThumb: lastWatchedThumb,
        progressPct: cw.duration > 0 ? (cw.currentTime / cw.duration) * 100 : 0,
        onClick: () => {
          const s = (this.libraryData.seriesList || []).find(item => item.path === cw.seriesPath);
          this.playEpisode(s, cw.episodePath, cw.currentTime);
        }
      });
      this.sliderContinue.appendChild(card);
    } else {
      this.rowContinue.classList.add('hidden');
    }

    // 2. Unified Media & Anime Collection
    const allMedia = [];
    seriesList.forEach(series => {
      allMedia.push({
        title: series.title,
        subtitle: `${series.episodesCount} Episode`,
        badgeText: `${series.episodesCount} Eps`,
        posterPath: series.posterPath,
        onClick: () => this.openEpisodesModal(series)
      });
    });

    moviesList.forEach(movie => {
      const progressPct = movie.duration > 0 ? (movie.currentTime / movie.duration) * 100 : 0;
      allMedia.push({
        title: movie.title,
        subtitle: 'Film',
        badgeText: 'Film',
        posterPath: movie.path,
        progressPct,
        onClick: () => this.playMovie(movie)
      });
    });

    if (allMedia.length > 0) {
      if (this.rowMedia) this.rowMedia.classList.remove('hidden');
      if (this.sliderMedia) {
        this.sliderMedia.innerHTML = '';
        allMedia.forEach(item => {
          const card = this.createNetflixCard(item);
          this.sliderMedia.appendChild(card);
        });
      }
      if (this.rowMediaTitle) {
        this.rowMediaTitle.textContent = query ? `Hasil Pencarian ("${query}")` : 'Koleksi Video & Anime';
      }
    } else {
      if (this.rowMedia) this.rowMedia.classList.add('hidden');
    }
  }

  createNetflixCard({ title, subtitle, badgeText, posterPath, customThumb, progressPct = 0, onClick }) {
    const card = document.createElement('div');
    card.className = 'netflix-card';
    card.tabIndex = 0;
    card.setAttribute('role', 'button');
    card.setAttribute('aria-label', title);

    let thumbHtml = '';
    if (customThumb) {
      thumbHtml = `<img class="netflix-card-poster" src="${customThumb}" alt="${title}" loading="lazy" onerror="this.style.opacity='0.4'">`;
    } else if (posterPath) {
      const ext = posterPath.split('.').pop().toLowerCase();
      const isImg = ['jpg', 'jpeg', 'png', 'webp', 'svg'].includes(ext);
      const endpoint = isImg ? 'file' : 'thumbnail';
      const encodedPoster = encodeURIComponent(posterPath);
      thumbHtml = `<img class="netflix-card-poster" src="http://127.0.0.1:${this.player.serverPort}/${endpoint}?path=${encodedPoster}" alt="${title}" loading="lazy" onerror="this.style.opacity='0.4'">`;
    } else {
      const initials = title.slice(0, 2).toUpperCase();
      thumbHtml = `
        <div class="netflix-card-placeholder">
          <span class="netflix-card-initials">${initials}</span>
        </div>
      `;
    }

    card.innerHTML = `
      <div class="netflix-card-thumb">
        ${thumbHtml}
        <div class="netflix-play-hover">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="#ffffff"><path d="M8 5v14l11-7z"/></svg>
        </div>
        ${badgeText ? `<span class="netflix-card-badge">${badgeText}</span>` : ''}
        ${progressPct > 0 ? `
          <div class="netflix-card-progress">
            <div class="netflix-card-progress-fill" style="width: ${Math.min(100, Math.round(progressPct))}%"></div>
          </div>
        ` : ''}
      </div>
      <div class="netflix-card-body">
        <div class="netflix-card-title">${title}</div>
        <div class="netflix-card-sub">${subtitle || ''}</div>
      </div>
    `;

    card.addEventListener('click', onClick);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick();
      }
    });

    return card;
  }

  openEpisodesModal(series) {
    this.selectedAnime = series;
    this.episodesAnimeTitle.textContent = series.title;

    if (this.episodesCountBadge) {
      this.episodesCountBadge.textContent = `${series.episodesCount} Episode`;
    }

    if (this.episodesWatchedStatus) {
      this.episodesWatchedStatus.textContent = series.lastWatched ? 'Sedang Ditonton' : 'Tersedia Lengkap';
    }

    // Set Hero Backdrop in modal from poster or episode 1 thumbnail
    if (this.episodesHeroBackdrop) {
      const backdropSrc = series.posterPath || (series.episodes[0] ? series.episodes[0].path : null);
      if (backdropSrc) {
        const ext = backdropSrc.split('.').pop().toLowerCase();
        const isImg = ['jpg', 'jpeg', 'png', 'webp', 'svg'].includes(ext);
        const endpoint = isImg ? 'file' : 'thumbnail';
        const encoded = encodeURIComponent(backdropSrc);
        this.episodesHeroBackdrop.style.backgroundImage = `url('http://127.0.0.1:${this.player.serverPort}/${endpoint}?path=${encoded}')`;
      } else {
        this.episodesHeroBackdrop.style.backgroundImage = 'none';
      }
    }

    // Set Genres & Synopsis if available (e.g. from downloaded metadata info.json)
    const genresEl = document.getElementById('episodesGenresWrap');
    if (genresEl) {
      if (Array.isArray(series.genres) && series.genres.length > 0) {
        genresEl.innerHTML = series.genres.map(g => `<span class="otakudesu-genre-tag">${typeof g === 'object' ? (g.name || '') : g}</span>`).join('');
        genresEl.classList.remove('hidden');
      } else {
        genresEl.innerHTML = '';
        genresEl.classList.add('hidden');
      }
    }

    const synopsisEl = document.getElementById('episodesSynopsis');
    if (synopsisEl) {
      if (series.synopsis && series.synopsis.trim()) {
        synopsisEl.textContent = series.synopsis.trim();
        synopsisEl.classList.remove('hidden');
      } else {
        synopsisEl.textContent = '';
        synopsisEl.classList.add('hidden');
      }
    }

    // Set Putar button text
    if (this.btnPlayAllText) {
      let label = 'Putar Episode 1';
      if (series.lastWatched && series.lastWatched.lastEpisodePath) {
        const lastEp = series.episodes.find(e => e.path === series.lastWatched.lastEpisodePath);
        if (lastEp) {
          label = `Lanjutkan: ${lastEp.name}`;
        }
      }
      this.btnPlayAllText.textContent = label;
    }

    this.episodesList.innerHTML = '';

    series.episodes.forEach((ep, idx) => {
      const card = document.createElement('div');
      card.className = 'episode-gallery-card episode-item';
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', ep.name);

      const isCurrent = this.currentEpisodePath === ep.path;
      if (isCurrent) card.classList.add('playing');

      const progressPct = ep.duration > 0 ? Math.min(100, Math.round((ep.currentTime / ep.duration) * 100)) : 0;
      const encodedEp = encodeURIComponent(ep.path);
      const thumbUrl = `http://127.0.0.1:${this.player.serverPort}/thumbnail?path=${encodedEp}`;

      card.innerHTML = `
        <div class="ep-gallery-thumb-container">
          <img class="ep-gallery-thumb-img" src="${thumbUrl}" alt="${ep.name}" loading="lazy" onerror="this.style.display='none'">
          <div class="ep-gallery-overlay">
            <div class="ep-gallery-play-btn">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="#ffffff"><path d="M8 5v14l11-7z"/></svg>
            </div>
          </div>
          ${ep.duration > 0 ? `<span class="ep-gallery-duration">${this.formatTime(ep.duration)}</span>` : ''}
          ${progressPct > 0 ? `
            <div class="ep-gallery-progress-bar">
              <div class="ep-gallery-progress-fill" style="width: ${progressPct}%"></div>
            </div>
          ` : ''}
        </div>
        <div class="ep-gallery-info">
          <div class="ep-gallery-header-row">
            <span class="ep-gallery-number">${idx + 1}.</span>
            <span class="ep-gallery-title episode-title-text">${ep.name}</span>
          </div>
        </div>
      `;

      const onSelect = () => {
        this.closeEpisodesModal();
        const startSec = ep.completed ? 0 : (ep.currentTime || 0);
        this.playEpisode(series, ep.path, startSec);
      };

      card.addEventListener('click', onSelect);
      card.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect();
        }
      });

      this.episodesList.appendChild(card);
    });

    this.episodesModal.classList.remove('hidden');
  }

  closeEpisodesModal() {
    this.episodesModal.classList.add('hidden');
  }

  async playMovie(movie) {
    this.currentSeries = null;
    this.currentEpisodePath = movie.path;
    this.currentEpisodeName = movie.name;

    this.showPlayerView();
    if (window.controlsManager && typeof window.controlsManager.setTopBarInfo === 'function') {
      window.controlsManager.setTopBarInfo(movie.title || movie.name, '');
    }
    await this.player.loadFile(movie.path);

    if (movie.currentTime > 0 && !movie.completed) {
      setTimeout(() => {
        this.player.seek(movie.currentTime);
      }, 150);
    }
  }

  async playEpisode(series, episodePath, startSeconds = 0) {
    this.currentSeries = series;
    this.currentEpisodePath = episodePath;
    this.currentEpisodeName = episodePath.split(/[\\/]/).pop();

    this.showPlayerView();
    if (window.controlsManager && typeof window.controlsManager.setTopBarInfo === 'function') {
      window.controlsManager.setTopBarInfo(series ? series.title : '', this.currentEpisodeName);
    }
    await this.player.loadFile(episodePath);

    if (startSeconds > 0) {
      setTimeout(() => {
        this.player.seek(startSeconds);
      }, 150);
    }

    this.renderInPlayerPlaylist();
  }

  showGalleryView() {
    this.galleryView.classList.remove('hidden');
    this.playerView.classList.add('hidden');
    if (this.btnBackToGallery) this.btnBackToGallery.classList.add('hidden');

    const titleEl = document.getElementById('videoTitleDisplay');
    if (titleEl) titleEl.textContent = '';
    const badge = document.getElementById('codecBadge');
    if (badge) badge.classList.add('hidden');
    document.title = 'Player';

    // Unlock player if it was locked
    if (window.controlsManager && typeof window.controlsManager.setLock === 'function') {
      window.controlsManager.setLock(false);
    }

    // Cancel autoplay timer and stop playback completely
    this.cancelAutoplay();
    if (this.player) this.player.stop();

    const targetTab = this.lastActiveNav || (this.currentOnlineAnime ? 'web' : 'home');
    this.currentOnlineAnime = null;
    if (window.otakudesuManager && typeof window.otakudesuManager.refreshOnlineHistory === 'function') {
      window.otakudesuManager.refreshOnlineHistory();
    }
    this.switchNavTab(targetTab);
  }

  showPlayerView() {
    this.lastActiveNav = this.activeNav || 'home';
    this.galleryView.classList.add('hidden');
    this.playerView.classList.remove('hidden');
    if (this.btnBackToGallery) this.btnBackToGallery.classList.remove('hidden');
    if (this.btnPlayerBack) this.btnPlayerBack.classList.remove('hidden');
    if (window.controlsManager && typeof window.controlsManager.showControls === 'function') {
      window.controlsManager.showControls();
    }
  }

  setOnlinePlaylist(data) {
    this.currentSeries = null;
    this.currentEpisodePath = null;
    this.currentOnlinePlaylist = data; // { animeDetail, currentEpisode, onSelectEpisode }
  }

  togglePlaylistDrawer() {
    this.playlistDrawer.classList.toggle('hidden');
    if (!this.playlistDrawer.classList.contains('hidden')) {
      this.renderInPlayerPlaylist();
    }
  }

  renderInPlayerPlaylist() {
    // 1. Jika sedang memutar Anime Online Streaming dari Web
    if (this.currentOnlinePlaylist && this.currentOnlinePlaylist.animeDetail) {
      const detail = this.currentOnlinePlaylist.animeDetail;
      const currentEp = this.currentOnlinePlaylist.currentEpisode;
      this.playlistDrawerTitle.textContent = detail.title;
      this.playlistDrawerBody.innerHTML = '';

      const episodes = detail.episodes || [];
      if (episodes.length === 0) {
        this.playlistDrawerBody.innerHTML = '<div style="padding: 12px; color: var(--text-muted);">Tidak ada daftar episode untuk anime ini.</div>';
        return;
      }

      episodes.forEach(ep => {
        const isCurrent = currentEp && (ep.url === currentEp.url || ep.slug === currentEp.slug);
        const item = document.createElement('div');
        item.className = `episode-item ${isCurrent ? 'playing' : ''}`;
        item.innerHTML = `
          <div class="episode-item-left">
            <div class="episode-icon">
              ${isCurrent 
                ? '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>' 
                : '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>'}
            </div>
            <div class="episode-item-info">
              <span class="episode-title-text">${ep.title}</span>
              ${ep.date ? `<span class="episode-date-text" style="font-size: 11px; color: var(--text-muted);">${ep.date}</span>` : ''}
            </div>
          </div>
          ${isCurrent ? '<span class="episode-badge-now" style="font-size: 10px; background: rgba(229, 9, 20, 0.2); color: var(--accent-red); padding: 2px 8px; border-radius: 10px; font-weight: 600;">Diputar</span>' : ''}
        `;

        item.addEventListener('click', () => {
          if (this.currentOnlinePlaylist && typeof this.currentOnlinePlaylist.onSelectEpisode === 'function') {
            this.currentOnlinePlaylist.currentEpisode = ep;
            this.currentOnlinePlaylist.onSelectEpisode(ep);
            this.renderInPlayerPlaylist();
          }
        });

        this.playlistDrawerBody.appendChild(item);
      });
      return;
    }

    // 2. Jika memutar Serial Lokal
    if (!this.currentSeries) {
      this.playlistDrawerBody.innerHTML = '<div style="padding: 12px; color: var(--text-muted);">Tidak ada daftar putar aktif.</div>';
      return;
    }

    this.playlistDrawerTitle.textContent = this.currentSeries.title;
    this.playlistDrawerBody.innerHTML = '';

    this.currentSeries.episodes.forEach(ep => {
      const isCurrent = ep.path === this.currentEpisodePath;
      const item = document.createElement('div');
      item.className = `episode-item ${isCurrent ? 'playing' : ''}`;
      item.innerHTML = `
        <div class="episode-item-left">
          <div class="episode-icon">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
          </div>
          <span class="episode-title-text">${ep.name}</span>
        </div>
      `;

      item.addEventListener('click', () => {
        this.playEpisode(this.currentSeries, ep.path, 0);
      });

      this.playlistDrawerBody.appendChild(item);
    });
  }

  findNextOnlineEpisode(episodes, currentEp) {
    if (!Array.isArray(episodes) || episodes.length === 0 || !currentEp) return null;
    const epRegex = /(?:Episode|Eps?\.?|#|E)\s*(\d+)/i;
    const currentNumMatch = (currentEp.title || '').match(epRegex);
    if (currentNumMatch) {
      const targetNum = parseInt(currentNumMatch[1], 10) + 1;
      const foundNext = episodes.find(e => {
        const m = (e.title || '').match(epRegex);
        return m && parseInt(m[1], 10) === targetNum;
      });
      if (foundNext) return foundNext;
    }
    const curIdx = episodes.findIndex(e => (e.url && currentEp.url && e.url === currentEp.url) || (e.slug && currentEp.slug && e.slug === currentEp.slug));
    if (curIdx === -1) return null;

    // Deteksi apakah playlist disusun secara descending (episode terbaru di indeks 0) atau ascending
    let isDescending = false;
    if (episodes.length >= 2) {
      const mFirst = (episodes[0].title || '').match(epRegex);
      const mLast = (episodes[episodes.length - 1].title || '').match(epRegex);
      if (mFirst && mLast) {
        isDescending = parseInt(mFirst[1], 10) > parseInt(mLast[1], 10);
      }
    }

    if (isDescending) {
      if (curIdx > 0) return episodes[curIdx - 1];
    } else {
      if (curIdx < episodes.length - 1) return episodes[curIdx + 1];
    }
    return null;
  }

  playNextEpisode() {
    // 1. Streaming Anime Online
    if (this.currentOnlinePlaylist && this.currentOnlinePlaylist.animeDetail) {
      const episodes = this.currentOnlinePlaylist.animeDetail.episodes || [];
      const currentEp = this.currentOnlinePlaylist.currentEpisode;
      const nextEpisode = this.findNextOnlineEpisode(episodes, currentEp);
      if (nextEpisode) {
        this.playInstantNextEpisode(nextEpisode, true);
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast(`Memutar: ${nextEpisode.title || 'Episode Berikutnya'}`);
        }
        return true;
      } else {
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast('Tidak ada episode berikutnya');
        }
        return false;
      }
    }

    // 2. Serial Video Lokal
    if (this.currentSeries && this.currentSeries.episodes) {
      const episodes = this.currentSeries.episodes;
      const currentIndex = episodes.findIndex(ep => ep.path === this.currentEpisodePath);
      if (currentIndex >= 0 && currentIndex < episodes.length - 1) {
        const nextEpisode = episodes[currentIndex + 1];
        this.playInstantNextEpisode(nextEpisode, false);
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast(`Memutar: ${nextEpisode.name || 'Episode Berikutnya'}`);
        }
        return true;
      } else {
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast('Tidak ada episode berikutnya');
        }
        return false;
      }
    }

    if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
      window.controlsManager.showToast('Tidak ada episode berikutnya');
    }
    return false;
  }

  handleEpisodeEnded() {
    const isAutoplayOn = localStorage.getItem('vidplayer_autoplay') !== 'false';
    if (!isAutoplayOn) return;

    // 1. Jika streaming anime online
    if (this.currentOnlinePlaylist && this.currentOnlinePlaylist.animeDetail) {
      const episodes = this.currentOnlinePlaylist.animeDetail.episodes || [];
      const currentEp = this.currentOnlinePlaylist.currentEpisode;
      const nextEpisode = this.findNextOnlineEpisode(episodes, currentEp);
      if (nextEpisode) {
        this.playInstantNextEpisode(nextEpisode, true);
      }
      return;
    }

    // 2. Jika serial lokal
    if (!this.currentSeries || !this.currentSeries.episodes) return;

    const episodes = this.currentSeries.episodes;
    const currentIndex = episodes.findIndex(ep => ep.path === this.currentEpisodePath);

    if (currentIndex >= 0 && currentIndex < episodes.length - 1) {
      const nextEpisode = episodes[currentIndex + 1];
      this.playInstantNextEpisode(nextEpisode, false);
    }
  }

  playInstantNextEpisode(nextEpisode, isOnline = false) {
    if (!nextEpisode) return;
    this.cancelAutoplay();

    if (isOnline && this.currentOnlinePlaylist && typeof this.currentOnlinePlaylist.onSelectEpisode === 'function') {
      this.currentOnlinePlaylist.currentEpisode = nextEpisode;
      this.currentOnlinePlaylist.onSelectEpisode(nextEpisode);
      this.renderInPlayerPlaylist();
    } else if (this.currentSeries && nextEpisode.path) {
      this.playEpisode(this.currentSeries, nextEpisode.path, 0);
    }
  }

  startNextEpisodeCountdown(nextEpisode, isOnline = false) {
    // Backward compatibility: langsung eksekusi instan tanpa cooldown
    this.playInstantNextEpisode(nextEpisode, isOnline);
  }

  cancelAutoplay() {
    clearInterval(this.autoplayCountdownTimer);
    this.nextAutoplayToast.classList.add('hidden');
    this.pendingNextEpisode = null;
    this.isPendingNextEpisodeOnline = false;
  }

  executeNextEpisode() {
    if (this.pendingNextEpisode) {
      const next = this.pendingNextEpisode;
      const isOnline = this.isPendingNextEpisodeOnline;
      this.cancelAutoplay();

      if (isOnline && this.currentOnlinePlaylist && typeof this.currentOnlinePlaylist.onSelectEpisode === 'function') {
        this.currentOnlinePlaylist.currentEpisode = next;
        this.currentOnlinePlaylist.onSelectEpisode(next);
        this.renderInPlayerPlaylist();
      } else if (this.currentSeries) {
        this.playEpisode(this.currentSeries, next.path, 0);
      }
    }
  }

  formatTime(totalSec) {
    if (isNaN(totalSec) || totalSec <= 0) return '0:00';
    const secNum = Math.floor(totalSec);
    const hours = Math.floor(secNum / 3600);
    const minutes = Math.floor((secNum % 3600) / 60);
    const seconds = secNum % 60;
    const formattedSec = seconds < 10 ? `0${seconds}` : `${seconds}`;
    if (hours > 0) {
      const formattedMin = minutes < 10 ? `0${minutes}` : `${minutes}`;
      return `${hours}:${formattedMin}:${formattedSec}`;
    }
    return `${minutes}:${formattedSec}`;
  }
}

window.libraryManager = new LibraryManager(window.playerCore);
