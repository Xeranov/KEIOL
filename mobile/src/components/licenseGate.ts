/**
 * KEIOL Mobile License Gate & Private Update Modal
 * Follows DESIGN.md (#141414, #181818, #E50914, #FFFFFF, #B3B3B3) & antislop rules.
 */

import {
  formatLicenseKeyMask,
  mobileLicenseService,
  MobileUpdateCheckResult
} from '../services/licenseService';
import { keiolBridge } from '../services/keiolBridge';
import { showToast } from './toast';

const GATE_ID = 'mobile-license-gate-overlay';
const UPDATE_MODAL_ID = 'mobile-update-modal-overlay';

export async function ensureMobileLicensed(): Promise<void> {
  const initialStatus = await mobileLicenseService.verifySession();
  if (initialStatus.licensed) {
    removeLicenseGate();
    return;
  }

  await showLicenseGateBlocking(initialStatus.message || '');
}

export function removeLicenseGate(): void {
  document.getElementById(GATE_ID)?.remove();
}

export function showLicenseGateBlocking(initialErrorMessage = ''): Promise<void> {
  return new Promise((resolve) => {
    document.getElementById(GATE_ID)?.remove();

    const overlay = document.createElement('div');
    overlay.id = GATE_ID;
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-labelledby', 'mobile-license-title');
    overlay.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 9500;
      background: #141414;
      color: #FFFFFF;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: max(20px, var(--safe-top, 20px)) 16px max(24px, var(--safe-bottom, 24px));
      overflow-y: auto;
    `;

    overlay.innerHTML = `
      <div style="
        width: 100%;
        max-width: 400px;
        background: #181818;
        border: 1px solid rgba(255,255,255,0.14);
        border-radius: 12px;
        padding: 22px 18px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      ">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div style="
            width: 42px;
            height: 42px;
            border-radius: 8px;
            background: #E50914;
            color: #FFFFFF;
            font-size: 20px;
            font-weight: 900;
            display: flex;
            align-items: center;
            justify-content: center;
            flex-shrink: 0;
          ">K</div>
          <div>
            <h1 id="mobile-license-title" style="margin: 0; font-size: 18px; font-weight: 800; color: #FFFFFF;">
              Aktivasi Lisensi KEIOL
            </h1>
            <p style="margin: 2px 0 0; font-size: 12.5px; color: #B3B3B3;">
              Maksimal 1 perangkat per License Key
            </p>
          </div>
        </div>

        <p style="margin: 0; font-size: 13px; color: #D4D4D4; line-height: 1.5;">
          Masukkan Username dan License Key yang diberikan admin untuk membuka akses aplikasi KEIOL Mobile.
        </p>

        <div id="mob-lic-error" role="alert" style="
          display: ${initialErrorMessage ? 'block' : 'none'};
          background: rgba(229,9,20,0.16);
          border: 1px solid rgba(229,9,20,0.55);
          color: #FECACA;
          font-size: 12.5px;
          padding: 10px 12px;
          border-radius: 8px;
          line-height: 1.4;
        ">${escapeHtml(initialErrorMessage)}</div>

        <form id="mob-lic-form" style="display: flex; flex-direction: column; gap: 12px;">
          <div>
            <label for="mob-lic-username" style="display: block; font-size: 12.5px; font-weight: 700; color: #E5E5E5; margin-bottom: 6px;">
              Username
            </label>
            <input
              id="mob-lic-username"
              type="text"
              autocomplete="username"
              required
              minlength="3"
              maxlength="32"
              placeholder="Contoh: budi_01"
              style="
                width: 100%;
                min-height: 46px;
                padding: 0 12px;
                background: #121212;
                border: 1px solid rgba(255,255,255,0.22);
                border-radius: 8px;
                color: #FFFFFF;
                font-size: 14px;
              "
            />
          </div>

          <div>
            <label for="mob-lic-key" style="display: block; font-size: 12.5px; font-weight: 700; color: #E5E5E5; margin-bottom: 6px;">
              License Key
            </label>
            <input
              id="mob-lic-key"
              type="text"
              autocomplete="off"
              autocapitalize="characters"
              spellcheck="false"
              required
              placeholder="KEIOL-XXXXX-XXXXX-XXXXX-XXXXX"
              style="
                width: 100%;
                min-height: 46px;
                padding: 0 12px;
                background: #121212;
                border: 1px solid rgba(255,255,255,0.22);
                border-radius: 8px;
                color: #FFFFFF;
                font-size: 14px;
                font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
                letter-spacing: 0.04em;
              "
            />
          </div>

          <button
            type="submit"
            id="mob-lic-submit"
            class="action-btn primary"
            style="width: 100%; min-height: 46px; font-size: 14px; font-weight: 800; background: #E50914; color: #FFFFFF; border-radius: 8px;"
          >
            Aktifkan Lisensi
          </button>
        </form>

        <div style="
          background: #141414;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 8px;
          padding: 10px 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        ">
          <div style="min-width: 0;">
            <div style="font-size: 11px; color: #B3B3B3;">ID Perangkat</div>
            <div id="mob-lic-device-id" style="font-size: 12px; color: #FFFFFF; font-family: monospace; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">
              Memuat identitas perangkat...
            </div>
          </div>
          <button
            type="button"
            id="mob-lic-copy-dev"
            class="action-btn secondary"
            style="min-height: 44px; min-width: 64px; padding: 0 12px; font-size: 12px; flex-shrink: 0;"
          >
            Salin
          </button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const devIdEl = overlay.querySelector('#mob-lic-device-id') as HTMLElement;
    const copyDevBtn = overlay.querySelector('#mob-lic-copy-dev') as HTMLButtonElement;
    const keyInput = overlay.querySelector('#mob-lic-key') as HTMLInputElement;
    const userInput = overlay.querySelector('#mob-lic-username') as HTMLInputElement;
    const errEl = overlay.querySelector('#mob-lic-error') as HTMLElement;
    const submitBtn = overlay.querySelector('#mob-lic-submit') as HTMLButtonElement;
    const form = overlay.querySelector('#mob-lic-form') as HTMLFormElement;

    let resolvedDeviceId = '';
    mobileLicenseService.getDeviceIdentity().then((idInfo) => {
      resolvedDeviceId = idInfo.deviceId;
      devIdEl.textContent = `${idInfo.deviceName} (${idInfo.deviceId.slice(0, 14)}...)`;
    }).catch(() => {
      devIdEl.textContent = 'Perangkat tidak terbaca';
    });

    copyDevBtn.addEventListener('click', async () => {
      if (!resolvedDeviceId) return;
      try {
        await navigator.clipboard.writeText(resolvedDeviceId);
        showToast('ID Perangkat disalin', 'success');
      } catch (_) {}
    });

    keyInput.addEventListener('input', () => {
      const masked = formatLicenseKeyMask(keyInput.value);
      if (masked) keyInput.value = masked;
    });

    // Ensure focused inputs stay visible above Android soft keyboard
    [userInput, keyInput].forEach((inp) => {
      inp.addEventListener('focus', () => {
        setTimeout(() => inp.scrollIntoView({ behavior: 'smooth', block: 'center' }), 200);
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errEl.style.display = 'none';
      submitBtn.disabled = true;
      submitBtn.textContent = 'Memverifikasi ke Cloudflare...';

      try {
        const session = await mobileLicenseService.activate(userInput.value, keyInput.value);
        showToast(`Lisensi aktif untuk ${session.username}`, 'success');
        overlay.remove();
        resolve();
      } catch (err: any) {
        errEl.textContent = err?.message || 'Gagal mengaktifkan lisensi.';
        errEl.style.display = 'block';
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Aktifkan Lisensi';
      }
    });
  });
}

export function showMobileUpdateModal(info: MobileUpdateCheckResult): void {
  document.getElementById(UPDATE_MODAL_ID)?.remove();
  const overlay = document.createElement('div');
  overlay.id = UPDATE_MODAL_ID;
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.style.cssText = `
    position: fixed;
    inset: 0;
    z-index: 9400;
    background: rgba(0, 0, 0, 0.85);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 20px;
  `;

  overlay.innerHTML = `
    <div style="
      width: 100%;
      max-width: 400px;
      background: #181818;
      border: 1px solid rgba(255,255,255,0.16);
      border-radius: 12px;
      padding: 20px;
      color: #FFFFFF;
      display: flex;
      flex-direction: column;
      gap: 12px;
    ">
      <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
        <h2 style="margin: 0; font-size: 17px; font-weight: 800;">
          ${info.forceUpdate ? 'Pembaruan Wajib KEIOL' : 'Pembaruan KEIOL Tersedia'}
        </h2>
        ${info.forceUpdate ? '' : '<button id="btn-close-mob-upd" class="icon-btn" aria-label="Tutup" style="min-width:44px; min-height:44px;">✕</button>'}
      </div>

      <div style="font-size: 13px; color: #D4D4D4;">
        Versi terpasang: <strong>v${escapeHtml(info.currentVersion)}</strong> | Versi baru: <strong style="color: #86EFAC;">v${escapeHtml(info.latestVersion)}</strong>
      </div>

      ${info.forceUpdate ? `
        <div style="background: rgba(229,9,20,0.16); border: 1px solid rgba(229,9,20,0.5); color: #FECACA; font-size: 12.5px; padding: 10px; border-radius: 8px;">
          ${escapeHtml(info.forceUpdateMessage || 'Versi ini memerlukan pembaruan wajib untuk melanjutkan penggunaan aplikasi.')}
        </div>
      ` : ''}

      <div style="
        background: #121212;
        border: 1px solid rgba(255,255,255,0.1);
        border-radius: 8px;
        padding: 10px 12px;
        font-size: 12.5px;
        color: #D4D4D4;
        white-space: pre-wrap;
        max-height: 160px;
        overflow-y: auto;
      ">${escapeHtml(info.changelog || 'Peningkatan keamanan dan stabilitas.')}</div>

      <div style="display: flex; flex-direction: column; gap: 8px; margin-top: 4px;">
        <button id="btn-mob-upd-direct" class="action-btn primary" style="width: 100%; min-height: 44px; background: #E50914; color: #FFFFFF; font-weight: 700;">
          Unduh APK Resmi (Privat)
        </button>
        <button id="btn-mob-upd-web" class="action-btn secondary" style="width: 100%; min-height: 44px;">
          Buka Portal Web Resmi
        </button>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);

  const close = () => {
    if (!info.forceUpdate) overlay.remove();
  };
  overlay.querySelector('#btn-close-mob-upd')?.addEventListener('click', close);
  const escHandler = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !info.forceUpdate) {
      close();
      document.removeEventListener('keydown', escHandler);
    }
  };
  document.addEventListener('keydown', escHandler);

  overlay.querySelector('#btn-mob-upd-direct')?.addEventListener('click', async (ev) => {
    const btn = ev.currentTarget as HTMLButtonElement;
    btn.disabled = true;
    btn.textContent = 'Menyiapkan tiket unduhan...';
    try {
      const signedUrl = await mobileLicenseService.requestPrivateApkDownloadUrl();
      await keiolBridge.openExternalUrl(signedUrl);
      showToast('Membuka unduhan APK resmi di browser', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal menyiapkan unduhan APK', 'error');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Unduh APK Resmi (Privat)';
    }
  });

  overlay.querySelector('#btn-mob-upd-web')?.addEventListener('click', async () => {
    if (info.downloadUrl) {
      await keiolBridge.openExternalUrl(info.downloadUrl).catch(() => {});
    }
  });
}

function escapeHtml(str: any): string {
  const div = document.createElement('div');
  div.textContent = String(str ?? '');
  return div.innerHTML;
}
