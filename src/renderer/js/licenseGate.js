/**
 * KEIOL Desktop License Gate & Settings Controller
 * Fails closed unless main-process DPAPI + Cloudflare verification confirms active license.
 */
(function () {
  const KEY_RE_STRIP = /[^A-Z0-9]/g;

  function formatLicenseMask(raw) {
    const cleaned = String(raw || '').toUpperCase().replace(KEY_RE_STRIP, '');
    if (!cleaned) return '';
    const body = cleaned.startsWith('KEIOL') ? cleaned.slice(5) : cleaned;
    const parts = ['KEIOL'];
    for (let i = 0; i < body.length && i < 20; i += 5) {
      parts.push(body.slice(i, i + 5));
    }
    return parts.join('-');
  }

  function updateSettingsLicenseCard(status) {
    const userEl = document.getElementById('lblLicenseUsername');
    const keyEl = document.getElementById('lblLicenseKeyHint');
    const devEl = document.getElementById('lblLicenseDevice');
    const badgeEl = document.getElementById('lblLicenseBadge');
    if (userEl) userEl.textContent = status?.username || '-';
    if (keyEl) keyEl.textContent = status?.keyHint || '-';
    if (devEl) devEl.textContent = status?.deviceName || '-';
    if (badgeEl) {
      badgeEl.textContent = status?.licensed ? 'AKTIF (1 PERANGKAT)' : 'TIDAK AKTIF';
      badgeEl.className = status?.licensed ? 'license-status-badge is-active' : 'license-status-badge is-locked';
    }
  }

  function showGate(overlay, message) {
    if (!overlay) return;
    const errEl = document.getElementById('desktopLicenseError');
    if (errEl) {
      if (message) {
        errEl.textContent = message;
        errEl.classList.remove('hidden');
      } else {
        errEl.classList.add('hidden');
      }
    }
    overlay.classList.remove('hidden');
  }

  function hideGate(overlay) {
    if (overlay) overlay.classList.add('hidden');
  }

  async function initDesktopLicenseGate() {
    const api = window.electronAPI;
    const overlay = document.getElementById('licenseGateOverlay');
    if (!api || typeof api.getLicenseStatus !== 'function' || !overlay) {
      return;
    }

    const form = document.getElementById('desktopLicenseForm');
    const userInput = document.getElementById('desktopLicenseUsername');
    const keyInput = document.getElementById('desktopLicenseKey');
    const submitBtn = document.getElementById('btnDesktopLicenseSubmit');
    const errEl = document.getElementById('desktopLicenseError');
    const devEl = document.getElementById('desktopLicenseDeviceId');
    const copyDevBtn = document.getElementById('btnDesktopCopyDeviceId');
    const btnVerifyNow = document.getElementById('btnLicenseVerifyNow');
    const btnLogoutLic = document.getElementById('btnLicenseLogout');
    const settingsFeedback = document.getElementById('settingsLicenseFeedback');

    let currentDeviceId = '';

    if (keyInput) {
      keyInput.addEventListener('input', () => {
        const masked = formatLicenseMask(keyInput.value);
        if (masked) keyInput.value = masked;
      });
    }

    if (copyDevBtn) {
      copyDevBtn.addEventListener('click', async () => {
        if (!currentDeviceId) return;
        try {
          await navigator.clipboard.writeText(currentDeviceId);
          copyDevBtn.textContent = 'Disalin';
          setTimeout(() => { copyDevBtn.textContent = 'Salin'; }, 1500);
        } catch (_) {}
      });
    }

    const applyStatus = (status) => {
      if (status && status.deviceId) {
        currentDeviceId = status.deviceId;
        if (devEl) {
          devEl.textContent = `${status.deviceName || 'Desktop'} (${status.deviceId.slice(0, 14)}...)`;
        }
      }
      updateSettingsLicenseCard(status);
      if (status && status.licensed) {
        hideGate(overlay);
        if (window.libraryManager && typeof window.libraryManager.init === 'function') {
          window.libraryManager.init().catch(() => {});
        }
        if (window.otakudesuManager && typeof window.otakudesuManager.preloadWebCatalog === 'function' && navigator.onLine) {
          window.otakudesuManager.preloadWebCatalog().catch(() => {});
        }
      } else {
        if (window.playerCore && typeof window.playerCore.pause === 'function') {
          window.playerCore.pause();
        }
        showGate(overlay, status?.message || '');
      }
    };

    if (typeof api.onLicenseStatusChanged === 'function') {
      api.onLicenseStatusChanged((status) => {
        applyStatus(status);
      });
    }

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (errEl) errEl.classList.add('hidden');
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = 'Memverifikasi ke Cloudflare...';
        }
        try {
          const status = await api.activateLicense(
            userInput ? userInput.value.trim() : '',
            keyInput ? keyInput.value.trim() : ''
          );
          if (keyInput) keyInput.value = '';
          applyStatus(status);
        } catch (err) {
          if (errEl) {
            errEl.textContent = err?.message || 'Aktivasi lisensi gagal.';
            errEl.classList.remove('hidden');
          }
        } finally {
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.textContent = 'Aktifkan Lisensi';
          }
        }
      });
    }

    if (btnVerifyNow) {
      btnVerifyNow.addEventListener('click', async () => {
        btnVerifyNow.disabled = true;
        if (settingsFeedback) {
          settingsFeedback.textContent = 'Memverifikasi lisensi ke Cloudflare...';
          settingsFeedback.className = 'update-feedback-msg';
          settingsFeedback.classList.remove('hidden');
        }
        try {
          const st = await api.verifyLicense();
          applyStatus(st);
          if (settingsFeedback) {
            settingsFeedback.textContent = st.licensed
              ? 'Lisensi terverifikasi aktif untuk perangkat ini.'
              : (st.message || 'Lisensi tidak valid.');
            settingsFeedback.className = st.licensed
              ? 'update-feedback-msg feedback-success'
              : 'update-feedback-msg feedback-error';
          }
        } finally {
          btnVerifyNow.disabled = false;
        }
      });
    }

    if (btnLogoutLic) {
      btnLogoutLic.addEventListener('click', async () => {
        const ok = window.confirm('Keluar dari lisensi KEIOL di komputer ini? Catatan: key tetap terikat ke perangkat ini sampai direset admin.');
        if (!ok) return;
        const st = await api.logoutLicense();
        applyStatus(st);
      });
    }

    try {
      const initial = await api.getLicenseStatus();
      applyStatus(initial);
    } catch (err) {
      // Fail closed on unexpected error
      showGate(overlay, 'Gagal memeriksa status lisensi KEIOL.');
    }
  }

  window.initDesktopLicenseGate = initDesktopLicenseGate;
})();
