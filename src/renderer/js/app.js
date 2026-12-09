/**
 * VidPlayer Main Application Entry
 * Binds window controls, drag-and-drop file loading, empty state,
 * loading and error transitions, titlebar information, and anime library.
 */
document.addEventListener('DOMContentLoaded', async () => {
  const startupLoadingEl = document.getElementById('appStartupLoading');
  const startupLoadingText = document.getElementById('startupLoadingText');

  const player = window.playerCore;
  await player.init();

  if (window.libraryManager) {
    await window.libraryManager.init();
  }

  if (typeof window.initOtakudesu === 'function') {
    window.initOtakudesu(player, window.libraryManager);
  }

  if (typeof window.initIdlix === 'function') {
    window.initIdlix(player, window.libraryManager);
  }

  if (typeof window.initLk21 === 'function') {
    window.initLk21(player, window.libraryManager);
  }

  if (window.comicManager && typeof window.comicManager.init === 'function') {
    await window.comicManager.init();
  }

  if (typeof window.initDesktopLicenseGate === 'function') {
    await window.initDesktopLicenseGate();
  }

  // Preload web catalog di latar belakang tanpa memblokir masuk aplikasi (seperti sistem loading Film)
  if (startupLoadingEl) {
    startupLoadingEl.classList.add('fade-out', 'hidden');
  }
  if (navigator.onLine && window.otakudesuManager && typeof window.otakudesuManager.preloadWebCatalog === 'function') {
    window.otakudesuManager.preloadWebCatalog().catch(() => {});
  }

  const emptyState = document.getElementById('emptyState');
  const errorState = document.getElementById('errorState');
  const loadingSpinner = document.getElementById('loadingSpinner');
  const loadingSpinnerText = document.getElementById('loadingSpinnerText');
  const errorMessage = document.getElementById('errorMessage');

  const videoTitleDisplay = document.getElementById('videoTitleDisplay');
  const codecBadge = document.getElementById('codecBadge');

  const btnOpenFileTop = document.getElementById('btnOpenFileTop');
  const btnOpenSubTop = document.getElementById('btnOpenSubTop');
  const btnEmptyBrowse = document.getElementById('btnEmptyBrowse');
  const btnRetryTranscode = document.getElementById('btnRetryTranscode');
  const btnErrorBackHome = document.getElementById('btnErrorBackHome') || document.getElementById('btnErrorBrowse');
  const errorCodeBadge = document.getElementById('errorCodeBadge');

  const btnWinMinimize = document.getElementById('btnWinMinimize');
  const btnWinMaximize = document.getElementById('btnWinMaximize');
  const btnWinClose = document.getElementById('btnWinClose');

  // Apply saved theme & appearance settings on boot
  try {
    const savedColor = localStorage.getItem('keiol_theme_accent') || '#E50914';
    const savedBg = localStorage.getItem('keiol_theme_bg') || 'slate';
    const savedDensity = localStorage.getItem('keiol_theme_density') || 'comfortable';

    document.documentElement.style.setProperty('--accent-color', savedColor);
    document.documentElement.style.setProperty('--accent-hover', savedColor);
    document.documentElement.style.setProperty('--netflix-red', savedColor);

    if (savedBg === 'oled') {
      document.documentElement.style.setProperty('--bg-primary', '#000000');
      document.documentElement.style.setProperty('--bg-secondary', '#050505');
    } else if (savedBg === 'midnight') {
      document.documentElement.style.setProperty('--bg-primary', '#0B0F19');
      document.documentElement.style.setProperty('--bg-secondary', '#111827');
    } else {
      document.documentElement.style.setProperty('--bg-primary', '#0F0F14');
      document.documentElement.style.setProperty('--bg-secondary', '#141419');
    }

    if (savedDensity === 'compact') {
      document.body.classList.add('density-compact');
    }
  } catch (e) {}

  // Titlebar Action Buttons (Refresh, Downloads, Settings)
  const btnTitlebarRefresh = document.getElementById('btnTitlebarRefresh');
  if (btnTitlebarRefresh) {
    btnTitlebarRefresh.addEventListener('click', () => {
      player.stop();
      btnTitlebarRefresh.style.transform = 'rotate(360deg)';
      btnTitlebarRefresh.style.transition = 'transform 0.4s ease';
      // Hard refresh seluruh halaman aplikasi
      setTimeout(() => {
        window.location.reload();
      }, 150);
    });
  }

  if (window.electronAPI && typeof window.electronAPI.onStopPlayback === 'function') {
    window.electronAPI.onStopPlayback(() => {
      player.stop();
      if (window.libraryManager && typeof window.libraryManager.showGalleryView === 'function') {
        window.libraryManager.showGalleryView();
      }
    });
  }

  const btnTitlebarDownloads = document.getElementById('btnTitlebarDownloads');
  if (btnTitlebarDownloads) {
    btnTitlebarDownloads.addEventListener('click', () => {
      if (window.libraryManager && typeof window.libraryManager.switchNavTab === 'function') {
        window.libraryManager.switchNavTab('downloads');
      }
    });
  }

  const btnTitlebarSettings = document.getElementById('btnTitlebarSettings');
  if (btnTitlebarSettings) {
    btnTitlebarSettings.addEventListener('click', () => {
      if (window.libraryManager && typeof window.libraryManager.switchNavTab === 'function') {
        window.libraryManager.switchNavTab('settings');
      }
    });
  }

  /* ==========================================================================
     Window Controls (Electron IPC)
     ========================================================================== */
  if (window.electronAPI) {
    btnWinMinimize.addEventListener('click', () => {
      window.electronAPI.minimizeWindow();
    });

    btnWinMaximize.addEventListener('click', () => {
      window.electronAPI.maximizeWindow();
    });

    btnWinClose.addEventListener('click', () => {
      window.electronAPI.closeWindow();
    });

    // Listen for file passed on launch via CLI
    window.electronAPI.onFileDropFromMain((filePath) => {
      if (filePath) {
        if (window.libraryManager) window.libraryManager.showPlayerView();
        player.loadFile(filePath);
      }
    });

    // Listen to Fullscreen changes
    window.electronAPI.onFullScreenChanged(({ isFullScreen }) => {
      document.body.classList.toggle('is-fullscreen', isFullScreen);
      if (window.controlsManager) {
        window.controlsManager.updateFullscreenIcon(isFullScreen);
      }
    });

    // Listen to Window Maximized state (prevents taskbar overlap)
    window.electronAPI.onWindowStateChanged(({ isMaximized }) => {
      document.body.classList.toggle('window-maximized', isMaximized);
    });
  }

  /* ==========================================================================
     File Loading (Dialog & Drag and Drop)
     ========================================================================== */
  async function promptOpenFile() {
    if (window.electronAPI) {
      const selectedPath = await window.electronAPI.openFileDialog();
      if (selectedPath) {
        if (window.libraryManager) window.libraryManager.showPlayerView();
        player.loadFile(selectedPath);
      }
    }
  }

  async function promptOpenSubtitle() {
    if (window.electronAPI) {
      const selectedPath = await window.electronAPI.openSubtitleDialog();
      if (selectedPath) {
        const subFileName = selectedPath.split(/[\\/]/).pop();
        window.controlsManager.showToast(`Subtitle dimuat: ${subFileName}`);
      }
    }
  }

  if (btnOpenFileTop) {
    btnOpenFileTop.addEventListener('click', promptOpenFile);
  }
  btnEmptyBrowse.addEventListener('click', promptOpenFile);
  if (btnErrorBackHome) {
    btnErrorBackHome.addEventListener('click', () => {
      errorState.classList.add('hidden');
      player.stop();
      if (window.libraryManager) {
        window.libraryManager.showGalleryView();
      }
    });
  }
  btnOpenSubTop.addEventListener('click', promptOpenSubtitle);

  window.addEventListener('app:promptopenfile', promptOpenFile);

  btnRetryTranscode.addEventListener('click', () => {
    errorState.classList.add('hidden');
    player.setPlaybackMode('transcode');
    player.reloadStreamAt(0);
  });

  // Drag and Drop
  window.addEventListener('dragover', (e) => {
    e.preventDefault();
    emptyState.classList.add('drag-over');
  });

  window.addEventListener('dragleave', (e) => {
    if (e.clientX <= 0 || e.clientY <= 0) {
      emptyState.classList.remove('drag-over');
    }
  });

  window.addEventListener('drop', (e) => {
    e.preventDefault();
    emptyState.classList.remove('drag-over');

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const filePath = file.path;

    const ext = (file.name.split('.').pop() || '').toLowerCase();
    const subExtensions = ['srt', 'vtt', 'ass', 'ssa'];

    if (subExtensions.includes(ext)) {
      // External subtitle dropped
      player.loadExternalSubtitle(file);
      window.controlsManager.showToast(`Subtitle dimuat: ${file.name}`);
      window.controlsManager.updateSubtitleUI(true, file.name);
    } else {
      // Video file dropped
      if (filePath) {
        if (window.libraryManager) window.libraryManager.showPlayerView();
        player.loadFile(filePath);
      }
    }
  });

  /* ==========================================================================
     UI State Synchronization
     ========================================================================== */
  window.addEventListener('player:medialoaded', (e) => {
    const { fileName, mediaInfo, playbackMode } = e.detail;

    emptyState.classList.add('hidden');
    errorState.classList.add('hidden');
    videoTitleDisplay.textContent = fileName;

    // Show codec badge (e.g. MKV • H.264 • AAC)
    const vCodec = (mediaInfo?.video?.codec || '').toUpperCase();
    const aCodec = (mediaInfo?.audioStreams?.[0]?.codec || '').toUpperCase();
    const modeLabel = playbackMode === 'direct' ? 'Direct' : (playbackMode === 'transmux' ? 'Transmux' : 'Transcode');

    codecBadge.textContent = `${modeLabel} ${vCodec ? '• ' + vCodec : ''} ${aCodec ? '• ' + aCodec : ''}`.trim();
    codecBadge.classList.remove('hidden');

    document.title = fileName || 'Player';
  });

  window.addEventListener('player:loading', (e) => {
    if (e.detail.isLoading) {
      loadingSpinner.classList.remove('hidden');
      document.body.classList.add('app-loading-state');
      if (loadingSpinnerText) {
        loadingSpinnerText.textContent = e.detail.message || 'Menghubungkan stream...';
      }
    } else {
      loadingSpinner.classList.add('hidden');
      document.body.classList.remove('app-loading-state');
    }
  });

  window.addEventListener('player:buffering', (e) => {
    if (e.detail.isBuffering) {
      loadingSpinner.classList.remove('hidden');
      document.body.classList.add('app-loading-state');
      if (loadingSpinnerText) {
        loadingSpinnerText.textContent = 'Memuat video...';
      }
    } else {
      loadingSpinner.classList.add('hidden');
      document.body.classList.remove('app-loading-state');
    }
  });

  window.addEventListener('player:error', (e) => {
    loadingSpinner.classList.add('hidden');
    document.body.classList.remove('app-loading-state');
    errorMessage.textContent = e.detail.message || 'Gagal memutar video.';
    if (errorCodeBadge) {
      if (e.detail.codeName) {
        errorCodeBadge.textContent = `Kode Error: ${e.detail.codeName}`;
        errorCodeBadge.classList.remove('hidden');
      } else {
        errorCodeBadge.classList.add('hidden');
      }
    }
    // Sembunyikan tombol transcode ulang untuk streaming web karena tidak relevan
    const btnFallbackKusonime = document.getElementById('btnFallbackKusonime');
    const btnFallbackOpenWeb = document.getElementById('btnFallbackOpenWeb');
    const errorServerSwitchContainer = document.getElementById('errorServerSwitchContainer');
    const errorServerSwitchList = document.getElementById('errorServerSwitchList');
    const btnErrorTryNextServer = document.getElementById('btnErrorTryNextServer');

    if (errorServerSwitchContainer && errorServerSwitchList) {
      errorServerSwitchList.innerHTML = '';
      errorServerSwitchContainer.classList.add('hidden');
    }
    if (btnErrorTryNextServer) {
      btnErrorTryNextServer.classList.add('hidden');
      btnErrorTryNextServer.onclick = null;
    }

    if (player.remoteStreamUrl && !player.currentFilePath) {
      const currentSrc = player.remoteStreamOptions?.source || 'anime';
      if (player.currentServer && window.ServerAffinityHelper && e.detail?.codeName !== 'SERVER_SWITCH_FAILED') {
        window.ServerAffinityHelper.recordFailure(currentSrc, player.currentServer);
      }

      const rawServers = Array.isArray(player.availableServers) ? player.availableServers : [];
      const rankedServers = window.ServerAffinityHelper
        ? window.ServerAffinityHelper.rankServers(currentSrc, rawServers, player.currentServer || '')
        : rawServers;
      const altServers = rankedServers.filter(s => s.name !== player.currentServer);

      if (altServers.length > 0 && btnErrorTryNextServer) {
        const nextBest = altServers[0];
        btnErrorTryNextServer.textContent = `↻ Ganti ke ${nextBest.name}`;
        btnErrorTryNextServer.classList.remove('hidden');
        btnErrorTryNextServer.onclick = async () => {
          errorState.classList.add('hidden');
          await player.switchServer(nextBest);
        };
      }

      if (rankedServers.length > 0 && errorServerSwitchContainer && errorServerSwitchList) {
        errorServerSwitchContainer.classList.remove('hidden');
        rankedServers.forEach(srv => {
          const isFailedCurrent = srv.name === player.currentServer;
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = `error-server-chip${srv.isRecommended ? ' is-recommended' : ''}${isFailedCurrent ? ' is-current-failed' : ''}`;
          chip.title = isFailedCurrent ? 'Server ini gagal diputar' : `Putar lewat ${srv.name}`;
          chip.innerHTML = `<span>${srv.label || srv.name}</span>${srv.isRecommended ? '<span class="server-affinity-badge">Lancar</span>' : ''}`;
          chip.addEventListener('click', async () => {
            errorState.classList.add('hidden');
            await player.switchServer(srv);
          });
          errorServerSwitchList.appendChild(chip);
        });
      }

      btnRetryTranscode.classList.add('hidden');
      if (btnFallbackKusonime && window.libraryManager && window.libraryManager.currentOnlineAnime) {
        btnFallbackKusonime.classList.remove('hidden');
        btnFallbackKusonime.onclick = () => {
          errorState.classList.add('hidden');
          window.libraryManager.switchNavTab('web');
          if (window.otakudesuManager) {
            window.otakudesuManager.executeSearch(window.libraryManager.currentOnlineAnime.animeTitle, 'kusonime');
          }
        };
      }
      if (btnFallbackOpenWeb && (e.detail?.webUrl || e.detail?.codeName === 'IDLIX_STREAM_ERROR' || e.detail?.codeName === 'LK21_STREAM_ERROR')) {
        btnFallbackOpenWeb.classList.remove('hidden');
        const targetUrl = e.detail?.webUrl || 'https://z3.idlixku.com/';
        btnFallbackOpenWeb.onclick = () => {
          if (window.electronAPI && typeof window.electronAPI.openExternal === 'function') {
            window.electronAPI.openExternal(targetUrl);
          }
        };
      } else if (btnFallbackOpenWeb) {
        btnFallbackOpenWeb.classList.add('hidden');
      }
    } else {
      btnRetryTranscode.classList.remove('hidden');
      if (btnFallbackKusonime) btnFallbackKusonime.classList.add('hidden');
      if (btnFallbackOpenWeb) btnFallbackOpenWeb.classList.add('hidden');
    }
    errorState.classList.remove('hidden');
  });

  /* ==========================================================================
     KEIOL: System Tray & Settings Integration
     ========================================================================== */
  const toggleCloseToTray = document.getElementById('toggleCloseToTray');
  const btnCheckUpdateManual = document.getElementById('btnCheckUpdateManual');
  const settingsUpdateFeedback = document.getElementById('settingsUpdateFeedback');
  const lblSettingsAppVersion = document.getElementById('lblSettingsAppVersion');

  if (window.electronAPI) {
    // Dynamic App Version Display
    if (lblSettingsAppVersion && window.electronAPI.getAppVersion) {
      window.electronAPI.getAppVersion().then(ver => {
        if (ver) lblSettingsAppVersion.textContent = `KEIOL v${ver}`;
      }).catch(err => console.warn('Gagal memuat app version:', err));
    }

    // Sync close to tray setting
    if (toggleCloseToTray && window.electronAPI.getCloseToTray) {
      try {
        const isEnabled = await window.electronAPI.getCloseToTray();
        toggleCloseToTray.checked = Boolean(isEnabled);
      } catch (err) {
        console.warn('Failed to load closeToTray setting:', err);
      }

      toggleCloseToTray.addEventListener('change', async (e) => {
        try {
          await window.electronAPI.setCloseToTray(e.target.checked);
        } catch (err) {
          console.warn('Failed to set closeToTray setting:', err);
        }
      });
    }

    // Main process tray menu triggers
    if (window.electronAPI.onTogglePlayFromMain) {
      window.electronAPI.onTogglePlayFromMain(() => {
        player.togglePlay();
      });
    }

    if (window.electronAPI.onOpenSettingsFromMain) {
      window.electronAPI.onOpenSettingsFromMain(() => {
        const tabSettings = document.getElementById('tabSettings');
        if (tabSettings) tabSettings.click();
      });
    }

    // Manual check for update button in settings
    if (btnCheckUpdateManual && window.electronAPI.checkForUpdates) {
      btnCheckUpdateManual.addEventListener('click', async () => {
        if (settingsUpdateFeedback) {
          settingsUpdateFeedback.textContent = 'Memeriksa pembaruan ke server KEIOL Cloudflare...';
          settingsUpdateFeedback.className = 'update-feedback-msg';
          settingsUpdateFeedback.classList.remove('hidden');
        }
        btnCheckUpdateManual.disabled = true;
        try {
          await window.electronAPI.checkForUpdates(true);
        } catch (e) {
          if (settingsUpdateFeedback) {
            settingsUpdateFeedback.textContent = 'Gagal memeriksa update: ' + e.message;
            settingsUpdateFeedback.className = 'update-feedback-msg feedback-error';
          }
        } finally {
          btnCheckUpdateManual.disabled = false;
        }
      });
    }

    if (window.electronAPI.onUpdateCheckResult && settingsUpdateFeedback) {
      window.electronAPI.onUpdateCheckResult((res) => {
        if (res.status === 'ready-to-install') {
          settingsUpdateFeedback.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span style="color:#23a55a; font-weight:600;">✓ Pembaruan v${res.newVersion || ''} telah selesai diunduh dan siap dipasang!</span>
              <button id="btnSettingsRestartNow" class="btn-primary btn-update-ready" style="padding:6px 14px;">Restart &amp; Pasang Sekarang</button>
            </div>
          `;
          settingsUpdateFeedback.className = 'update-feedback-msg feedback-success';
          settingsUpdateFeedback.classList.remove('hidden');
          const btnRestart = document.getElementById('btnSettingsRestartNow');
          if (btnRestart) {
            btnRestart.addEventListener('click', () => {
              if (window.electronAPI && window.electronAPI.installUpdateAndRestart) {
                window.electronAPI.installUpdateAndRestart();
              }
            });
          }
          const btnTitlebarUpdate = document.getElementById('btnTitlebarUpdateReady');
          if (btnTitlebarUpdate) {
            btnTitlebarUpdate.classList.remove('hidden');
          }
        } else {
          settingsUpdateFeedback.textContent = res.message;
          settingsUpdateFeedback.className = (res.status === 'up-to-date' || res.status === 'download-started')
            ? 'update-feedback-msg feedback-success'
            : 'update-feedback-msg feedback-error';
          settingsUpdateFeedback.classList.remove('hidden');
        }
      });
    }
  }

  /* ==========================================================================
     KEIOL: Update & Force Update Modal Logic
     ========================================================================== */
  const updateModal = document.getElementById('updateModal');
  const btnUpdateCloseX = document.getElementById('btnUpdateCloseX');
  const updateTypeBadge = document.getElementById('updateTypeBadge');
  const updateModalTitle = document.getElementById('updateModalTitle');
  const forceUpdateAlertBox = document.getElementById('forceUpdateAlertBox');
  const forceUpdateAlertText = document.getElementById('forceUpdateAlertText');
  const lblCurrentVer = document.getElementById('lblCurrentVer');
  const lblTargetVer = document.getElementById('lblTargetVer');
  const updateChangelogContent = document.getElementById('updateChangelogContent');
  const updateProgressContainer = document.getElementById('updateProgressContainer');
  const updateProgressStatusText = document.getElementById('updateProgressStatusText');
  const updateProgressPercent = document.getElementById('updateProgressPercent');
  const updateProgressBar = document.getElementById('updateProgressBar');
  const btnSkipVersion = document.getElementById('btnSkipVersion');
  const btnUpdateLater = document.getElementById('btnUpdateLater');
  const btnUpdateNow = document.getElementById('btnUpdateNow');

  let isForceUpdateActive = false;
  let targetUpdateVersion = null;
  let isDownloadFinished = false;

  function showUpdateModal(data, isForce = false) {
    if (!updateModal) return;
    isForceUpdateActive = isForce;
    targetUpdateVersion = data.newVersion || 'latest';
    isDownloadFinished = false;

    if (lblCurrentVer) lblCurrentVer.textContent = 'v' + (data.currentVersion || '1.0.0');
    if (lblTargetVer) lblTargetVer.textContent = 'v' + targetUpdateVersion;
    if (updateChangelogContent) {
      updateChangelogContent.textContent = data.changelog || 'Pembaruan keamanan & perbaikan performa.';
    }

    // Reset progress container
    if (updateProgressContainer) updateProgressContainer.classList.add('hidden');
    if (updateProgressBar) updateProgressBar.style.width = '0%';
    if (updateProgressPercent) updateProgressPercent.textContent = '0%';
    if (btnUpdateNow) {
      btnUpdateNow.disabled = false;
      btnUpdateNow.textContent = isForce ? 'Update Sekarang (Wajib)' : 'Update Sekarang';
    }

    if (isForce) {
      // Pause playback if running
      if (player && typeof player.pause === 'function') {
        player.pause();
      }
      if (updateTypeBadge) {
        updateTypeBadge.textContent = 'UPDATE WAJIB';
        updateTypeBadge.className = 'update-badge badge-force';
      }
      if (updateModalTitle) {
        updateModalTitle.textContent = `KEIOL v${targetUpdateVersion} (Wajib)`;
      }
      if (forceUpdateAlertBox) {
        forceUpdateAlertBox.classList.remove('hidden');
        if (forceUpdateAlertText) {
          forceUpdateAlertText.textContent = data.forceMessage || 'Pembaruan wajib diperlukan untuk memperbaiki bug fatal pada versi sebelumnya.';
        }
      }
      if (btnSkipVersion) btnSkipVersion.classList.add('hidden');
      if (btnUpdateLater) btnUpdateLater.classList.add('hidden');
      if (btnUpdateCloseX) btnUpdateCloseX.classList.add('hidden');
    } else {
      if (updateTypeBadge) {
        updateTypeBadge.textContent = 'Pembaruan Tersedia';
        updateTypeBadge.className = 'update-badge';
      }
      if (updateModalTitle) {
        updateModalTitle.textContent = `KEIOL v${targetUpdateVersion}`;
      }
      if (forceUpdateAlertBox) forceUpdateAlertBox.classList.add('hidden');
      if (btnSkipVersion) btnSkipVersion.classList.remove('hidden');
      if (btnUpdateLater) btnUpdateLater.classList.remove('hidden');
      if (btnUpdateCloseX) btnUpdateCloseX.classList.remove('hidden');
    }

    updateModal.classList.remove('hidden');
  }

  const btnTitlebarUpdateReady = document.getElementById('btnTitlebarUpdateReady');

  function showUpdateReadyPrompt(version, changelog) {
    if (!updateModal) return;
    isForceUpdateActive = false;
    isDownloadFinished = true;
    targetUpdateVersion = version || targetUpdateVersion || 'latest';

    if (lblCurrentVer) {
      lblCurrentVer.textContent = 'v' + (window.electronAPI?.appVersion || '2.0.0');
    }
    if (lblTargetVer) lblTargetVer.textContent = 'v' + targetUpdateVersion;
    if (updateChangelogContent && changelog) {
      updateChangelogContent.textContent = changelog;
    }

    if (updateTypeBadge) {
      updateTypeBadge.textContent = 'Pembaruan Siap Dipasang';
      updateTypeBadge.className = 'update-badge badge-ready';
    }
    if (updateModalTitle) {
      updateModalTitle.textContent = `KEIOL v${targetUpdateVersion}`;
    }
    if (forceUpdateAlertBox) forceUpdateAlertBox.classList.add('hidden');
    if (btnUpdateLater) {
      btnUpdateLater.classList.remove('hidden');
      btnUpdateLater.textContent = 'Nanti Saja';
    }
    if (btnSkipVersion) btnSkipVersion.classList.add('hidden');
    if (btnUpdateCloseX) btnUpdateCloseX.classList.remove('hidden');

    if (updateProgressContainer) {
      updateProgressContainer.classList.remove('hidden');
    }
    if (updateProgressBar) updateProgressBar.style.width = '100%';
    if (updateProgressPercent) updateProgressPercent.textContent = '100%';
    if (updateProgressStatusText) {
      updateProgressStatusText.textContent = 'Pembaruan telah berhasil diunduh secara hening di latar belakang. Klik tombol di bawah untuk langsung me-restart aplikasi dan memasang pembaruan otomatis tanpa setup manual yang rumit.';
    }

    if (btnUpdateNow) {
      btnUpdateNow.disabled = false;
      btnUpdateNow.textContent = 'Restart & Pasang Sekarang';
      btnUpdateNow.className = 'btn-primary btn-update-ready';
    }

    updateModal.classList.remove('hidden');
  }

  if (btnTitlebarUpdateReady) {
    btnTitlebarUpdateReady.addEventListener('click', () => {
      showUpdateReadyPrompt(targetUpdateVersion);
    });
  }

  if (window.electronAPI) {
    // Normal update available event (silent in background by default, like Discord)
    if (window.electronAPI.onUpdateAvailable) {
      window.electronAPI.onUpdateAvailable((data) => {
        targetUpdateVersion = data.newVersion || 'latest';
        const skippedVer = localStorage.getItem('keiol_skipped_version');
        if (!data.manual && skippedVer && skippedVer === data.newVersion) {
          return; // Skipped by user previously
        }
        // In silent mode (Discord style), do NOT pop up modal unprompted
        if (data.silent) {
          console.log('[Updater] Mode silent aktif: Mengunduh pembaruan v' + data.newVersion + ' di latar belakang...');
          return;
        }
        showUpdateModal(data, false);
      });
    }

    // Force update required event
    if (window.electronAPI.onForceUpdate) {
      window.electronAPI.onForceUpdate((data) => {
        showUpdateModal(data, true);
      });
    }

    // Update progress
    if (window.electronAPI.onUpdateProgress) {
      window.electronAPI.onUpdateProgress((prog) => {
        if (updateProgressContainer) updateProgressContainer.classList.remove('hidden');
        if (updateProgressBar) updateProgressBar.style.width = `${prog.percent}%`;
        if (updateProgressPercent) updateProgressPercent.textContent = `${prog.percent}%`;
        if (updateProgressStatusText) {
          if (prog.statusText) {
            updateProgressStatusText.textContent = prog.statusText;
          } else if (prog.percent >= 100) {
            updateProgressStatusText.textContent = 'Menyelesaikan unduhan...';
          } else if (prog.transferred && prog.total) {
            const mbTransferred = (prog.transferred / (1024 * 1024)).toFixed(1);
            const mbTotal = (prog.total / (1024 * 1024)).toFixed(1);
            const mbSpeed = prog.bytesPerSecond ? ` • ${(prog.bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s` : '';
            updateProgressStatusText.textContent = `Mengunduh: ${mbTransferred} MB / ${mbTotal} MB (${prog.percent}%)${mbSpeed}`;
          } else {
            updateProgressStatusText.textContent = `Mengunduh pembaruan... (${prog.percent}%)`;
          }
        }
      });
    }

    // Update complete (Silent download done, show button beside minimize)
    if (window.electronAPI.onUpdateComplete) {
      window.electronAPI.onUpdateComplete((info) => {
        isDownloadFinished = true;
        targetUpdateVersion = info.version || targetUpdateVersion;

        // Tampilkan tombol unduh di samping tombol minimize (seperti Discord)
        if (btnTitlebarUpdateReady) {
          btnTitlebarUpdateReady.classList.remove('hidden');
          btnTitlebarUpdateReady.title = `Pembaruan KEIOL v${targetUpdateVersion || ''} Siap! Klik untuk me-restart dan memasang pembaruan.`;
        }

        // Tampilkan notifikasi toast hening
        if (window.controlsManager && typeof window.controlsManager.showToast === 'function') {
          window.controlsManager.showToast(`Pembaruan v${targetUpdateVersion || ''} selesai diunduh. Klik tombol Update di samping minimize untuk me-restart.`);
        }

        // Jika modal sedang terbuka, perbarui tampilannya ke siap pasang
        if (updateModal && !updateModal.classList.contains('hidden')) {
          if (updateProgressContainer) updateProgressContainer.classList.remove('hidden');
          if (updateProgressBar) updateProgressBar.style.width = '100%';
          if (updateProgressPercent) updateProgressPercent.textContent = '100%';
          if (updateProgressStatusText) {
            updateProgressStatusText.textContent = info.external
              ? 'Unduhan rilis dibuka di browser Anda.'
              : 'Pembaruan berhasil diunduh dan siap dipasang!';
          }
          if (btnUpdateNow) {
            btnUpdateNow.disabled = false;
            btnUpdateNow.textContent = info.external ? 'Buka Folder Rilis' : 'Restart & Pasang Sekarang';
            btnUpdateNow.className = 'btn-primary btn-update-ready';
          }
        }

        // Perbarui feedback di tab pengaturan jika ada
        if (settingsUpdateFeedback) {
          settingsUpdateFeedback.innerHTML = `
            <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
              <span style="color:#23a55a; font-weight:600;">✓ Pembaruan v${targetUpdateVersion || ''} telah selesai diunduh dan siap dipasang!</span>
              <button id="btnSettingsRestartNow" class="btn-primary btn-update-ready" style="padding:6px 14px;">Restart &amp; Pasang Sekarang</button>
            </div>
          `;
          settingsUpdateFeedback.className = 'update-feedback-msg feedback-success';
          settingsUpdateFeedback.classList.remove('hidden');
          const btnRestart = document.getElementById('btnSettingsRestartNow');
          if (btnRestart) {
            btnRestart.addEventListener('click', () => {
              if (window.electronAPI && window.electronAPI.installUpdateAndRestart) {
                window.electronAPI.installUpdateAndRestart();
              }
            });
          }
        }

        // Jika pembaruan wajib (force update), pasang otomatis setelah 3 detik
        if (isForceUpdateActive && !info.external) {
          let count = 3;
          const countTimer = setInterval(() => {
            if (updateProgressStatusText) {
              updateProgressStatusText.textContent = `Memasang otomatis dalam ${count} detik...`;
            }
            count--;
            if (count < 0) {
              clearInterval(countTimer);
              if (window.electronAPI && window.electronAPI.installUpdateAndRestart) {
                window.electronAPI.installUpdateAndRestart();
              }
            }
          }, 1000);
        }
      });
    }

    // Cek status unduhan pembaruan saat startup jika sudah tersedia
    if (typeof window.electronAPI.getUpdateStatus === 'function') {
      window.electronAPI.getUpdateStatus().then((status) => {
        if (status && status.ready) {
          isDownloadFinished = true;
          targetUpdateVersion = status.targetVersion || 'latest';
          if (btnTitlebarUpdateReady) {
            btnTitlebarUpdateReady.classList.remove('hidden');
            btnTitlebarUpdateReady.title = `Pembaruan KEIOL v${targetUpdateVersion || ''} Siap! Klik untuk me-restart dan memasang pembaruan.`;
          }
        }
      }).catch(() => {});
    }
  }

  // Modal Buttons Listeners
  if (btnSkipVersion) {
    btnSkipVersion.addEventListener('click', () => {
      if (targetUpdateVersion) {
        localStorage.setItem('keiol_skipped_version', targetUpdateVersion);
      }
      if (updateModal) updateModal.classList.add('hidden');
    });
  }

  if (btnUpdateLater) {
    btnUpdateLater.addEventListener('click', () => {
      if (updateModal) updateModal.classList.add('hidden');
    });
  }

  if (btnUpdateCloseX) {
    btnUpdateCloseX.addEventListener('click', () => {
      if (!isForceUpdateActive && updateModal) {
        updateModal.classList.add('hidden');
      }
    });
  }

  if (btnUpdateNow) {
    btnUpdateNow.addEventListener('click', async () => {
      if (isDownloadFinished) {
        btnUpdateNow.disabled = true;
        btnUpdateNow.textContent = 'Memasang...';
        if (updateProgressStatusText) {
          updateProgressStatusText.textContent = 'Memulai pemasangan otomatis & menutup aplikasi...';
        }
        if (window.electronAPI && window.electronAPI.installUpdateAndRestart) {
          window.electronAPI.installUpdateAndRestart();
        }
        return;
      }

      btnUpdateNow.disabled = true;
      btnUpdateNow.textContent = 'Mengunduh...';
      if (updateProgressContainer) updateProgressContainer.classList.remove('hidden');
      if (updateProgressStatusText) updateProgressStatusText.textContent = 'Menghubungkan ke GitHub...';

      if (window.electronAPI && window.electronAPI.startUpdateDownload) {
        try {
          await window.electronAPI.startUpdateDownload();
        } catch (err) {
          if (updateProgressStatusText) {
            updateProgressStatusText.textContent = 'Gagal mengunduh: ' + err.message;
          }
          btnUpdateNow.disabled = false;
          btnUpdateNow.textContent = 'Coba Lagi';
        }
      }
    });
  }

  // Prevent closing force update modal with ESC
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && updateModal && !updateModal.classList.contains('hidden')) {
      if (isForceUpdateActive) {
        e.preventDefault();
        e.stopPropagation();
      } else {
        updateModal.classList.add('hidden');
      }
    }
  }, true);
});
