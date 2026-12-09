/**
 * Server-rendered HTML UIs for KEIOL Private Download Portal (/) and Admin Console (/admin).
 * Uses KEIOL DESIGN.md palette (#141414, #181818, #232323, #E50914) with WCAG AA contrast and 44px+ targets.
 */

const SHARED_STYLES = `
  :root {
    --bg: #141414;
    --surface: #181818;
    --elevated: #232323;
    --border: rgba(255, 255, 255, 0.12);
    --primary: #E50914;
    --primary-hover: #C80812;
    --text: #FFFFFF;
    --muted: #B3B3B3;
    --ok: #22C55E;
    --warn: #F59E0B;
    --err: #EF4444;
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    background: var(--bg);
    color: var(--text);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    line-height: 1.5;
    -webkit-font-smoothing: antialiased;
  }
  a { color: #FFFFFF; }
  :focus-visible {
    outline: 2px solid #FFFFFF;
    outline-offset: 2px;
  }
  .container {
    width: 100%;
    max-width: 1040px;
    margin: 0 auto;
    padding: 20px 16px 48px;
  }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-bottom: 18px;
    border-bottom: 1px solid var(--border);
    margin-bottom: 24px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 10px;
    font-weight: 800;
    font-size: 20px;
    letter-spacing: 0.04em;
  }
  .brand-mark {
    width: 34px;
    height: 34px;
    border-radius: 6px;
    background: var(--primary);
    color: #FFFFFF;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 18px;
    font-weight: 900;
  }
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 20px;
  }
  .btn {
    min-height: 44px;
    padding: 0 18px;
    border-radius: 6px;
    border: 1px solid transparent;
    font-family: inherit;
    font-size: 14px;
    font-weight: 700;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    text-decoration: none;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }
  .btn-primary {
    background: var(--primary);
    color: #FFFFFF;
  }
  .btn-primary:hover:not(:disabled) {
    background: var(--primary-hover);
  }
  .btn-secondary {
    background: var(--elevated);
    color: #FFFFFF;
    border-color: var(--border);
  }
  .btn-secondary:hover:not(:disabled) {
    background: #2E2E2E;
  }
  .btn-danger {
    background: rgba(239, 68, 68, 0.15);
    color: #FCA5A5;
    border-color: rgba(239, 68, 68, 0.45);
  }
  .btn-danger:hover:not(:disabled) {
    background: rgba(239, 68, 68, 0.28);
  }
  .btn:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }
  .input, .select, .textarea {
    width: 100%;
    min-height: 44px;
    padding: 10px 12px;
    background: #121212;
    border: 1px solid rgba(255, 255, 255, 0.22);
    border-radius: 6px;
    color: #FFFFFF;
    font-family: inherit;
    font-size: 14px;
  }
  .textarea {
    min-height: 96px;
    resize: vertical;
  }
  .label {
    display: block;
    font-size: 13px;
    font-weight: 600;
    color: #E5E5E5;
    margin-bottom: 6px;
  }
  .muted { color: var(--muted); }
  .hidden { display: none !important; }
  .alert {
    padding: 12px 14px;
    border-radius: 6px;
    font-size: 13px;
    margin-bottom: 14px;
    border: 1px solid var(--border);
  }
  .alert-error {
    background: rgba(239, 68, 68, 0.14);
    border-color: rgba(239, 68, 68, 0.5);
    color: #FECACA;
  }
  .alert-ok {
    background: rgba(34, 197, 94, 0.14);
    border-color: rgba(34, 197, 94, 0.45);
    color: #BBF7D0;
  }
  .status-pill {
    display: inline-block;
    padding: 3px 8px;
    border-radius: 4px;
    font-size: 12px;
    font-weight: 700;
  }
  .status-active {
    background: rgba(34, 197, 94, 0.16);
    color: #86EFAC;
    border: 1px solid rgba(34, 197, 94, 0.4);
  }
  .status-revoked {
    background: rgba(239, 68, 68, 0.16);
    color: #FCA5A5;
    border: 1px solid rgba(239, 68, 68, 0.4);
  }
  .status-unbound {
    background: rgba(245, 158, 11, 0.16);
    color: #FDE68A;
    border: 1px solid rgba(245, 158, 11, 0.4);
  }
`;

export function renderDownloadPortalHtml({ desktopRelease, mobileRelease, turnstileSiteKey }) {
  const esc = escapeHtml;
  const mobileVer = esc(mobileRelease?.version || '1.0.0');
  const mobileDate = esc(mobileRelease?.release_date || '2026-12-09');
  const mobileFile = esc(mobileRelease?.asset_filename || `KEIOL-Mobile-${mobileRelease?.version || '1.0.0'}.apk`);
  const desktopVer = esc(desktopRelease?.version || '2.4.0');
  const desktopDate = esc(desktopRelease?.release_date || '2026-12-09');
  const desktopFile = esc(desktopRelease?.asset_filename || `KEIOL-Setup-${desktopRelease?.version || '2.4.0'}.exe`);

  const brandLogoSvg = `
    <svg viewBox="0 0 28 28" width="32" height="32" aria-hidden="true">
      <rect width="28" height="28" rx="6" fill="#0F0F14"/>
      <rect width="28" height="28" rx="6" fill="none" stroke="#E50914" stroke-width="1.5"/>
      <rect x="7" y="6" width="3.5" height="16" rx="1.5" fill="#FFFFFF"/>
      <polygon points="13,8 22,14 13,20" fill="#E50914"/>
      <polygon points="12,14 21,22 18,22 10,15" fill="#FFFFFF"/>
    </svg>
  `;

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KEIOL | Pemutar Video Desktop &amp; Mobile</title>
  <link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'%3E%3Crect width='28' height='28' rx='6' fill='%230F0F14'/%3E%3Crect width='28' height='28' rx='6' fill='none' stroke='%23E50914' stroke-width='1.5'/%3E%3Crect x='7' y='6' width='3.5' height='16' rx='1.5' fill='%23FFFFFF'/%3E%3Cpolygon points='13,8 22,14 13,20' fill='%23E50914'/%3E%3Cpolygon points='12,14 21,22 18,22 10,15' fill='%23FFFFFF'/%3E%3C/svg%3E" />
  <meta name="description" content="KEIOL adalah pemutar video modern untuk Windows dan Android dengan dukungan codec universal FFmpeg, kontrol kecepatan hingga 4x, dan subtitle lengkap." />
  <style>
    ${SHARED_STYLES}
    html { scroll-behavior: smooth; }
    body {
      background: #141414;
      color: #FFFFFF;
      min-height: 100vh;
      overflow-x: hidden;
    }

    /* Sticky Top Navigation (glass accent 1/2) */
    .nav-shell {
      position: sticky;
      top: 0;
      z-index: 50;
      background: rgba(20, 20, 20, 0.84);
      backdrop-filter: blur(14px);
      -webkit-backdrop-filter: blur(14px);
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .nav-inner {
      max-width: 1200px;
      margin: 0 auto;
      padding: 10px 20px;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
    }
    .brand-link {
      display: inline-flex;
      align-items: center;
      gap: 10px;
      text-decoration: none;
      font-weight: 800;
      font-size: 19px;
      letter-spacing: 0.04em;
      color: #FFFFFF;
      min-height: 44px;
    }
    .nav-desktop-links {
      display: none;
      align-items: center;
      gap: 8px;
    }
    .nav-link {
      color: #D4D4D4;
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
      padding: 10px 14px;
      min-height: 44px;
      display: inline-flex;
      align-items: center;
      border-radius: 8px;
      transition: color 0.15s ease, background-color 0.15s ease;
    }
    .nav-link:hover {
      color: #FFFFFF;
      background: rgba(255, 255, 255, 0.08);
    }
    .nav-mobile-toggle {
      min-height: 44px;
      padding: 0 14px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: #1C1C1F;
      color: #FFFFFF;
      font-family: inherit;
      font-size: 14px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
    }
    .mobile-nav-drawer {
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      padding: 10px 20px 16px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      background: #141414;
    }
    @media (min-width: 760px) {
      .nav-desktop-links { display: flex; }
      .nav-mobile-toggle { display: none; }
      .mobile-nav-drawer { display: none !important; }
    }

    /* Apple-Inspired Full-Bleed Hero Video Stage */
    .hero-section {
      position: relative;
      background: #0B0B0D;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      overflow: hidden;
    }
    .hero-media-layer {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #0E0E10;
      overflow: hidden;
    }
    .hero-bg-video {
      width: 100%;
      height: 100%;
      object-fit: cover;
      display: block;
    }
    .hero-scrim {
      position: absolute;
      inset: 0;
      pointer-events: none;
      background: linear-gradient(180deg, rgba(11, 11, 13, 0.12) 0%, rgba(11, 11, 13, 0.72) 100%);
    }
    .hero-content-wrap {
      position: relative;
      z-index: 10;
      max-width: 1200px;
      margin: 0 auto;
      padding: 28px 20px 44px;
    }
    .hero-copy {
      max-width: 540px;
    }
    .hero-heading {
      margin: 0 0 8px;
      font-size: clamp(40px, 6.2vw, 68px);
      line-height: 1.02;
      font-weight: 900;
      letter-spacing: -0.03em;
      color: #FFFFFF;
    }
    .hero-tagline {
      margin: 0 0 14px;
      font-size: clamp(18px, 2.2vw, 24px);
      font-weight: 700;
      color: #F5F5F7;
      letter-spacing: -0.01em;
    }
    .hero-desc {
      margin: 0 0 26px;
      font-size: clamp(15px, 1.4vw, 17px);
      line-height: 1.6;
      color: #D4D4D4;
    }
    .hero-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-bottom: 20px;
    }
    .hero-actions .btn {
      min-height: 48px;
      padding: 0 22px;
      font-size: 15px;
      border-radius: 8px;
    }
    .hero-video-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    .btn-ghost {
      min-height: 44px;
      padding: 0 14px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(24, 24, 27, 0.76);
      backdrop-filter: blur(10px);
      -webkit-backdrop-filter: blur(10px);
      color: #F5F5F7;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 600;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 8px;
      transition: background-color 0.15s ease, border-color 0.15s ease;
    }
    .btn-ghost:hover {
      background: rgba(39, 39, 44, 0.9);
      border-color: rgba(255, 255, 255, 0.4);
    }

    @media (min-width: 880px) {
      .hero-section {
        min-height: min(88svh, 820px);
        display: flex;
        align-items: center;
      }
      .hero-media-layer {
        position: absolute;
        inset: 0;
        aspect-ratio: auto;
        height: 100%;
      }
      .hero-bg-video {
        object-position: 62% center;
      }
      .hero-scrim {
        background:
          linear-gradient(90deg, rgba(14, 14, 16, 0.96) 0%, rgba(14, 14, 16, 0.86) 34%, rgba(14, 14, 16, 0.36) 62%, rgba(14, 14, 16, 0.14) 100%),
          linear-gradient(180deg, rgba(14, 14, 16, 0.25) 0%, transparent 25%, transparent 75%, #141414 100%);
      }
      .hero-content-wrap {
        width: 100%;
        padding: 72px 24px;
      }
    }

    /* Main Content Sections */
    .page-main {
      max-width: 1200px;
      margin: 0 auto;
      padding: 56px 20px 72px;
    }
    @media (min-width: 880px) {
      .page-main {
        padding: 80px 24px 96px;
      }
    }
    .section-block {
      margin-bottom: 72px;
    }
    .section-block:last-child {
      margin-bottom: 0;
    }
    .section-intro {
      max-width: 660px;
      margin-bottom: 32px;
    }
    .section-title {
      margin: 0 0 10px;
      font-size: clamp(26px, 3.6vw, 38px);
      line-height: 1.15;
      font-weight: 800;
      letter-spacing: -0.02em;
      color: #FFFFFF;
    }
    .section-subtitle {
      margin: 0;
      font-size: 16px;
      line-height: 1.6;
      color: #B3B3B3;
    }

    /* Section 1: Flagship Spotlight Split (Codec + Speed Interactive Panel) */
    .spotlight-panel {
      display: grid;
      grid-template-columns: 1fr;
      gap: 28px;
      background: #181818;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      padding: 28px 22px;
      margin-bottom: 24px;
    }
    @media (min-width: 860px) {
      .spotlight-panel {
        grid-template-columns: 1.15fr 0.85fr;
        gap: 40px;
        padding: 40px;
        align-items: center;
      }
    }
    .spotlight-title {
      margin: 0 0 12px;
      font-size: clamp(22px, 2.6vw, 28px);
      font-weight: 800;
      letter-spacing: -0.015em;
      color: #FFFFFF;
    }
    .spotlight-text {
      margin: 0 0 20px;
      font-size: 15.5px;
      line-height: 1.65;
      color: #D4D4D4;
    }
    .format-list {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .format-chip {
      padding: 6px 11px;
      border-radius: 6px;
      background: #232323;
      border: 1px solid rgba(255, 255, 255, 0.12);
      font-size: 12.5px;
      font-weight: 700;
      color: #F5F5F7;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }

    /* Interactive Speed Control Box inside Spotlight */
    .speed-tester {
      background: #121214;
      border: 1px solid rgba(255, 255, 255, 0.14);
      border-radius: 12px;
      padding: 20px;
    }
    .speed-tester-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 14px;
    }
    .speed-tester-label {
      font-size: 13.5px;
      font-weight: 700;
      color: #E5E5E5;
    }
    .speed-readout {
      font-size: 20px;
      font-weight: 800;
      color: #FFFFFF;
      font-variant-numeric: tabular-nums;
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    }
    .speed-bar-track {
      height: 6px;
      border-radius: 999px;
      background: #2A2A2E;
      overflow: hidden;
      margin-bottom: 16px;
    }
    .speed-bar-fill {
      height: 100%;
      width: 25%;
      background: #E50914;
      transition: width 0.2s ease;
    }
    .speed-btn-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .speed-btn {
      min-height: 44px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.16);
      background: #1C1C20;
      color: #D4D4D4;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .speed-btn[aria-pressed="true"] {
      background: #E50914;
      border-color: #E50914;
      color: #FFFFFF;
    }
    .speed-hint {
      margin: 0;
      font-size: 13px;
      color: #B3B3B3;
      line-height: 1.5;
    }

    /* Section 1B: 2x2 Video Player Capability Rows */
    .capability-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 18px;
    }
    @media (min-width: 720px) {
      .capability-grid {
        grid-template-columns: 1fr 1fr;
        gap: 20px;
      }
    }
    .capability-item {
      background: #181818;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 14px;
      padding: 26px 24px;
      min-width: 0;
    }
    .capability-icon {
      width: 40px;
      height: 40px;
      border-radius: 10px;
      background: #232323;
      border: 1px solid rgba(255, 255, 255, 0.12);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      margin-bottom: 16px;
    }
    .capability-item h3 {
      margin: 0 0 8px;
      font-size: 18px;
      font-weight: 700;
      color: #FFFFFF;
    }
    .capability-item p {
      margin: 0;
      font-size: 14.5px;
      line-height: 1.65;
      color: #B3B3B3;
    }

    /* Section 2: Platform Showcase & Direct Download */
    .platform-shell {
      background: #181818;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 16px;
      padding: 28px 22px;
    }
    @media (min-width: 860px) {
      .platform-shell {
        padding: 40px;
      }
    }
    .platform-header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      margin-bottom: 28px;
      padding-bottom: 20px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.1);
    }
    .platform-toggle-group {
      display: inline-grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      padding: 4px;
      border-radius: 10px;
      background: #121214;
      border: 1px solid rgba(255, 255, 255, 0.12);
    }
    .platform-view-btn {
      min-height: 44px;
      padding: 0 18px;
      border-radius: 7px;
      border: none;
      background: transparent;
      color: #B3B3B3;
      font-family: inherit;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    .platform-view-btn[aria-selected="true"] {
      background: #E50914;
      color: #FFFFFF;
    }
    .platform-detail-grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 28px;
      align-items: start;
    }
    @media (min-width: 820px) {
      .platform-detail-grid {
        grid-template-columns: 1fr 1fr;
        gap: 36px;
      }
    }
    .spec-list {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .spec-row {
      display: flex;
      justify-content: space-between;
      align-items: baseline;
      gap: 12px;
      padding: 12px 14px;
      border-radius: 8px;
      background: #121214;
      border: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 14px;
    }
    .spec-key { color: #B3B3B3; }
    .spec-val { color: #FFFFFF; font-weight: 700; text-align: right; }

    .platform-cta-box {
      background: #121214;
      border: 1px solid rgba(255, 255, 255, 0.1);
      border-radius: 12px;
      padding: 24px;
    }
    .platform-cta-box h3 {
      margin: 0 0 8px;
      font-size: 20px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .platform-cta-box p {
      margin: 0 0 20px;
      font-size: 14.5px;
      line-height: 1.6;
      color: #B3B3B3;
    }

    /* Footer */
    .site-footer {
      border-top: 1px solid rgba(255, 255, 255, 0.1);
      background: #101012;
      padding: 28px 20px;
    }
    .footer-inner {
      max-width: 1200px;
      margin: 0 auto;
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
    }
    .footer-meta {
      font-size: 13.5px;
      color: #B3B3B3;
    }
    .footer-links {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }

    /* Modals (Download Verification & Fullscreen Video Preview) */
    .modal-backdrop {
      position: fixed;
      inset: 0;
      z-index: 100;
      background: rgba(0, 0, 0, 0.82);
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }
    .modal-dialog {
      width: 100%;
      max-width: 460px;
      background: #181818;
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 14px;
      padding: 24px;
      box-shadow: 0 28px 70px rgba(0, 0, 0, 0.78);
    }
    .modal-dialog-wide {
      max-width: 960px;
      padding: 18px;
    }
    .modal-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .modal-title {
      margin: 0;
      font-size: 20px;
      font-weight: 800;
      color: #FFFFFF;
    }
    .modal-close {
      min-width: 44px;
      min-height: 44px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.18);
      background: #232323;
      color: #FFFFFF;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 20px;
      font-weight: 700;
    }
    .modal-close:hover { background: #333333; }
    .platform-switch {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
      margin-bottom: 16px;
    }
    .platform-tab {
      min-height: 44px;
      padding: 8px 12px;
      border-radius: 8px;
      border: 1px solid rgba(255, 255, 255, 0.14);
      background: #121212;
      color: #B3B3B3;
      font-family: inherit;
      font-size: 13.5px;
      font-weight: 700;
      cursor: pointer;
    }
    .platform-tab[aria-pressed="true"] {
      background: rgba(229, 9, 20, 0.22);
      border-color: #E50914;
      color: #FFFFFF;
    }
    .field-group { margin-bottom: 14px; }
    .key-input {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      letter-spacing: 0.04em;
      text-transform: uppercase;
    }
    .modal-note {
      margin: 0 0 16px;
      font-size: 12.5px;
      color: #B3B3B3;
      background: #121212;
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 8px;
      padding: 10px 12px;
    }
    .preview-video-player {
      width: 100%;
      aspect-ratio: 16 / 9;
      border-radius: 10px;
      background: #000000;
      display: block;
    }
  </style>
  ${turnstileSiteKey ? '<script src="https://challenges.cloudflare.com/turnstile/v0/api.js" async defer></script>' : ''}
</head>
<body>
  <nav class="nav-shell" aria-label="Navigasi Utama">
    <div class="nav-inner">
      <a href="#top" class="brand-link">
        ${brandLogoSvg}
        <span>KEIOL</span>
      </a>
      <div class="nav-desktop-links">
        <a href="#fitur" class="nav-link">Fitur</a>
        <a href="#platform" class="nav-link">Android &amp; Windows</a>
      </div>
      <button type="button" id="mobile-nav-toggle" class="nav-mobile-toggle" aria-expanded="false" aria-controls="mobile-nav-drawer">
        <span>Menu</span>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>
    </div>
    <div id="mobile-nav-drawer" class="mobile-nav-drawer hidden">
      <a href="#fitur" class="nav-link mobile-nav-item">Fitur Pemutar Video</a>
      <a href="#platform" class="nav-link mobile-nav-item">Unduh Android &amp; Windows</a>
    </div>
  </nav>

  <header id="top" class="hero-section" aria-labelledby="hero-title">
    <div class="hero-media-layer">
      <video
        id="hero-showcase-video"
        class="hero-bg-video"
        src="/media/keiol-showcase.mp4"
        poster="/media/keiol-poster.jpg"
        autoplay
        muted
        loop
        playsinline
        preload="auto"
        aria-label="Rekaman simulasi antarmuka pemutar video KEIOL versi Desktop dan Mobile"
      ></video>
      <div class="hero-scrim" aria-hidden="true"></div>
    </div>

    <div class="hero-content-wrap">
      <div class="hero-copy">
        <h1 id="hero-title" class="hero-heading">KEIOL</h1>
        <p class="hero-tagline">Pemutar Video Desktop &amp; Mobile</p>
        <p class="hero-desc">
          Putar file video MKV, MP4, AVI, hingga 4K 10-bit langsung dengan mesin FFmpeg bawaan.
          Dilengkapi akselerasi 2x sentuh tahan, kecepatan 0.25x sampai 4.0x, serta kontrol gestur dan pintasan keyboard penuh.
        </p>

        <div class="hero-actions">
          <button type="button" class="btn btn-primary open-dl-modal" data-platform="mobile">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="6" y="2" width="12" height="20" rx="2.5" />
              <line x1="10" y1="18" x2="14" y2="18" />
            </svg>
            Unduh Android (.apk)
          </button>
          <button type="button" class="btn btn-secondary open-dl-modal" data-platform="desktop">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="2" y="3" width="20" height="14" rx="2" />
              <line x1="8" y1="21" x2="16" y2="21" />
              <line x1="12" y1="17" x2="12" y2="21" />
            </svg>
            Unduh PC Windows (.exe)
          </button>
        </div>

        <div class="hero-video-controls">
          <button type="button" id="btn-toggle-hero-video" class="btn-ghost" aria-pressed="false">
            <span id="hero-video-btn-label">Jeda Video Latar</span>
          </button>
          <button type="button" id="btn-open-video-modal" class="btn-ghost">
            Tonton Demo Layar Penuh
          </button>
        </div>
      </div>
    </div>
  </header>

  <main class="page-main">
    <section id="fitur" class="section-block" aria-labelledby="fitur-heading">
      <div class="section-intro">
        <h2 id="fitur-heading" class="section-title">Fitur Pemutar Video</h2>
        <p class="section-subtitle">
          Dirancang khusus untuk memutar video lokal maupun berkas resolusi tinggi dengan kontrol yang cepat di Windows dan Android.
        </p>
      </div>

      <article class="spotlight-panel" aria-labelledby="spotlight-heading">
        <div>
          <h3 id="spotlight-heading" class="spotlight-title">Codec Universal FFmpeg &amp; Akselerasi 2x sampai 4.0x</h3>
          <p class="spotlight-text">
            Tidak perlu memasang paket codec tambahan. Mesin FFmpeg terintegrasi langsung memutar berbagai kontainer video,
            video 10-bit, dan trek audio multi-kanal. Tahan tombol Spasi atau tahan sentuhan di layar untuk akselerasi 2.0x seketika,
            atau atur kecepatan putar bebas dari 0.25x hingga 4.0x.
          </p>
          <div class="format-list" aria-label="Format video yang didukung">
            <span class="format-chip">MKV</span>
            <span class="format-chip">MP4</span>
            <span class="format-chip">AVI</span>
            <span class="format-chip">WEBM</span>
            <span class="format-chip">MOV</span>
            <span class="format-chip">TS</span>
            <span class="format-chip">FLV</span>
            <span class="format-chip">10-bit</span>
          </div>
        </div>

        <div class="speed-tester" aria-label="Simulasi kontrol kecepatan putar">
          <div class="speed-tester-head">
            <span class="speed-tester-label">Kontrol Kecepatan Putar</span>
            <span id="speed-readout" class="speed-readout">1.0x</span>
          </div>
          <div class="speed-bar-track" aria-hidden="true">
            <div id="speed-bar-fill" class="speed-bar-fill"></div>
          </div>
          <div class="speed-btn-row" role="group" aria-label="Pilih simulasi kecepatan">
            <button type="button" class="speed-btn" data-speed="0.5" aria-pressed="false">0.5x</button>
            <button type="button" class="speed-btn" data-speed="1.0" aria-pressed="true">1.0x</button>
            <button type="button" class="speed-btn" data-speed="2.0" aria-pressed="false">2.0x</button>
            <button type="button" class="speed-btn" data-speed="4.0" aria-pressed="false">4.0x</button>
          </div>
          <p id="speed-hint" class="speed-hint">
            Kecepatan normal 1.0x. Tekan Shift + &gt; atau tahan Spasi/sentuhan untuk mempercepat.
          </p>
        </div>
      </article>

      <div class="capability-grid">
        <article class="capability-item">
          <div class="capability-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <path d="M8 13V4.5a1.5 1.5 0 0 1 3 0V12" />
              <path d="M11 11.5v-2a1.5 1.5 0 0 1 3 0V12" />
              <path d="M14 10.5a1.5 1.5 0 0 1 3 0V12" />
              <path d="M17 11.5a1.5 1.5 0 0 1 3 0V16a6 6 0 0 1-6 6h-2 .208a6 6 0 0 1-5.012-2.7L7 19c-.312-.479-1.407-2.388-3.286-5.728a1.5 1.5 0 0 1 .536-2.022 1.867 1.867 0 0 1 2.28.28L8 13" />
            </svg>
          </div>
          <h3>Gestur Layar Penuh di Android</h3>
          <p>
            Ketuk ganda sisi kiri atau kanan untuk mundur dan maju 10 detik. Geser vertikal di sisi kiri untuk kecerahan,
            geser sisi kanan untuk volume, cubit layar untuk mode Fit/Fill, dan aktifkan kunci layar sentuh agar bebas salah tekan.
          </p>
        </article>

        <article class="capability-item">
          <div class="capability-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="5" width="20" height="14" rx="2" />
              <line x1="6" y1="10" x2="6.01" y2="10" />
              <line x1="10" y1="10" x2="10.01" y2="10" />
              <line x1="14" y1="10" x2="14.01" y2="10" />
              <line x1="18" y1="10" x2="18.01" y2="10" />
              <line x1="7" y1="15" x2="17" y2="15" />
            </svg>
          </div>
          <h3>Pintasan Keyboard Lengkap di Windows</h3>
          <p>
            Navigasi cepat dengan Spasi/K untuk jeda, J/L untuk lompat 10 detik, F untuk layar penuh, I untuk Miniplayer (Picture-in-Picture),
            serta titik (.) dan koma (,) untuk melangkah frame demi frame saat video dijeda. Tombol pintasan dapat disesuaikan ulang.
          </p>
        </article>

        <article class="capability-item">
          <div class="capability-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <rect x="2" y="4" width="20" height="16" rx="2" />
              <path d="M7 15h4M15 15h2M7 11h2M13 11h4" />
            </svg>
          </div>
          <h3>Subtitle Bawaan &amp; Eksternal</h3>
          <p>
            Mendukung trek subtitle tersemat di dalam video maupun file eksternal .srt, .vtt, dan .ass lewat tombol atau seret dan lepas.
            Sesuaikan ukuran font, warna, latar belakang, serta sinkronisasi offset waktu subtitle secara langsung.
          </p>
        </article>

        <article class="capability-item">
          <div class="capability-icon" aria-hidden="true">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
              <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
            </svg>
          </div>
          <h3>Audio Boost 200%, Kecerahan &amp; System Tray</h3>
          <p>
            Tingkatkan volume hingga 200% dan atur kecerahan video langsung dari dalam pemutar. Di Windows, atur skala antarmuka dengan
            Ctrl + +/-/0 dan minimalkan pemutar ke System Tray agar kontrol putar tetap mudah diakses.
          </p>
        </article>
      </div>
    </section>

    <section id="platform" class="section-block" aria-labelledby="platform-heading">
      <div class="platform-shell">
        <div class="platform-header">
          <div>
            <h2 id="platform-heading" class="section-title" style="margin-bottom: 6px;">Unduh Aplikasi KEIOL</h2>
            <p class="section-subtitle">
              Tersedia untuk PC Windows dan perangkat Android. Verifikasi Username dan License Key dibutuhkan saat mengunduh installer.
            </p>
          </div>

          <div class="platform-toggle-group" role="tablist" aria-label="Pilih informasi platform">
            <button type="button" id="pv-btn-mobile" class="platform-view-btn" role="tab" aria-selected="true" data-view="mobile">
              Android (.apk)
            </button>
            <button type="button" id="pv-btn-desktop" class="platform-view-btn" role="tab" aria-selected="false" data-view="desktop">
              Windows (.exe)
            </button>
          </div>
        </div>

        <div id="pv-panel-mobile" class="platform-detail-grid" role="tabpanel" aria-labelledby="pv-btn-mobile">
          <ul class="spec-list">
            <li class="spec-row"><span class="spec-key">Platform</span><span class="spec-val">Android Mobile</span></li>
            <li class="spec-row"><span class="spec-key">Versi Rilis</span><span class="spec-val">v${mobileVer}</span></li>
            <li class="spec-row"><span class="spec-key">Berkas Installer</span><span class="spec-val">${mobileFile}</span></li>
            <li class="spec-row"><span class="spec-key">Tanggal Rilis</span><span class="spec-val">${mobileDate}</span></li>
            <li class="spec-row"><span class="spec-key">Kontrol Utama</span><span class="spec-val">Gestur Sentuh, 2x Hold, Pinch Fit/Fill</span></li>
          </ul>
          <div class="platform-cta-box">
            <h3>KEIOL Mobile untuk Android</h3>
            <p>
              Pemutar video layar penuh dengan gestur kecerahan dan volume, ketuk ganda lompat 10 detik, kunci layar sentuh,
              penguat audio 200%, serta pengaturan subtitle lengkap.
            </p>
            <button type="button" class="btn btn-primary open-dl-modal" style="width: 100%; min-height: 48px;" data-platform="mobile">
              Unduh Installer Android (.apk)
            </button>
          </div>
        </div>

        <div id="pv-panel-desktop" class="platform-detail-grid hidden" role="tabpanel" aria-labelledby="pv-btn-desktop">
          <ul class="spec-list">
            <li class="spec-row"><span class="spec-key">Platform</span><span class="spec-val">Windows Desktop (64-bit)</span></li>
            <li class="spec-row"><span class="spec-key">Versi Rilis</span><span class="spec-val">v${desktopVer}</span></li>
            <li class="spec-row"><span class="spec-key">Berkas Installer</span><span class="spec-val">${desktopFile}</span></li>
            <li class="spec-row"><span class="spec-key">Tanggal Rilis</span><span class="spec-val">${desktopDate}</span></li>
            <li class="spec-row"><span class="spec-key">Kontrol Utama</span><span class="spec-val">Pintasan Keyboard, PiP, Frame-Step, Tray</span></li>
          </ul>
          <div class="platform-cta-box">
            <h3>KEIOL Desktop untuk Windows</h3>
            <p>
              Pemutar video desktop dengan mesin FFmpeg terintegrasi, dukungan drag-and-drop video maupun subtitle (.srt/.vtt/.ass),
              akselerasi 2x sampai 4x, dan pembaruan otomatis.
            </p>
            <button type="button" class="btn btn-primary open-dl-modal" style="width: 100%; min-height: 48px;" data-platform="desktop">
              Unduh Installer Windows (.exe)
            </button>
          </div>
        </div>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="footer-inner">
      <div style="display: flex; align-items: center; gap: 12px; flex-wrap: wrap;">
        ${brandLogoSvg}
        <div>
          <div style="font-weight: 800; font-size: 15px;">KEIOL Video Player</div>
          <div class="footer-meta">Portal unduhan resmi Windows (.exe) dan Android (.apk). Maksimal 1 perangkat per License Key.</div>
        </div>
      </div>
      <div class="footer-links">
        <a href="#top" class="nav-link">Atas</a>
        <a href="#fitur" class="nav-link">Fitur</a>
        <a href="#platform" class="nav-link">Platform</a>
      </div>
    </div>
  </footer>

  <!-- Modal Verifikasi Lisensi Unduhan -->
  <div id="download-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="dl-modal-title">
    <div class="modal-dialog">
      <div class="modal-header">
        <div>
          <h2 id="dl-modal-title" class="modal-title">Verifikasi Lisensi Unduhan</h2>
          <p id="dl-modal-file" class="muted" style="margin: 4px 0 0; font-size: 13px;"></p>
        </div>
        <button type="button" id="dl-modal-close" class="modal-close" aria-label="Tutup dialog">&times;</button>
      </div>

      <div class="platform-switch" role="group" aria-label="Pilih platform installer">
        <button type="button" id="tab-mobile" class="platform-tab" aria-pressed="true" data-platform="mobile">Android (.apk)</button>
        <button type="button" id="tab-desktop" class="platform-tab" aria-pressed="false" data-platform="desktop">Windows (.exe)</button>
      </div>

      <div id="portal-status" class="alert hidden" role="status" aria-live="polite"></div>

      <form id="dl-form" novalidate>
        <div class="field-group">
          <label for="dl-username" class="label">Username</label>
          <input
            id="dl-username"
            name="username"
            type="text"
            class="input"
            placeholder="Contoh: budi_01"
            minlength="3"
            maxlength="32"
            autocomplete="username"
            required
          />
        </div>

        <div class="field-group">
          <label for="dl-license-key" class="label">License Key</label>
          <input
            id="dl-license-key"
            name="licenseKey"
            type="text"
            class="input key-input"
            placeholder="KEIOL-XXXXX-XXXXX-XXXXX-XXXXX"
            maxlength="29"
            autocomplete="off"
            spellcheck="false"
            required
          />
        </div>

        ${turnstileSiteKey ? `<div class="field-group"><div class="cf-turnstile" data-sitekey="${esc(turnstileSiteKey)}" data-theme="dark"></div></div>` : ''}

        <p class="modal-note">
          Verifikasi di halaman ini hanya memeriksa keaktifan Username dan Key untuk membuka tiket unduhan 120 detik (tidak mengunci perangkat Anda).
        </p>

        <button type="submit" id="dl-submit-btn" class="btn btn-primary" style="width: 100%; min-height: 48px;">
          Verifikasi &amp; Unduh Installer
        </button>
      </form>
    </div>
  </div>

  <!-- Modal Demo Video Layar Penuh -->
  <div id="video-preview-modal" class="modal-backdrop hidden" role="dialog" aria-modal="true" aria-labelledby="video-modal-title">
    <div class="modal-dialog modal-dialog-wide">
      <div class="modal-header" style="margin-bottom: 12px;">
        <div>
          <h2 id="video-modal-title" class="modal-title">Pratinjau KEIOL Desktop &amp; Mobile</h2>
          <p class="muted" style="margin: 2px 0 0; font-size: 13px;">Simulasi pemutaran video pada versi Windows dan Android.</p>
        </div>
        <button type="button" id="video-modal-close" class="modal-close" aria-label="Tutup pratinjau">&times;</button>
      </div>
      <video
        id="preview-modal-video"
        class="preview-video-player"
        src="/media/keiol-showcase.mp4"
        poster="/media/keiol-poster.jpg"
        controls
        loop
        playsinline
      ></video>
    </div>
  </div>

  <script>
    (function () {
      const releases = {
        mobile: { label: 'KEIOL Mobile Android', version: '${mobileVer}', file: '${mobileFile}' },
        desktop: { label: 'KEIOL Desktop Windows', version: '${desktopVer}', file: '${desktopFile}' }
      };

      let selectedPlatform = 'mobile';
      let lastTriggerBtn = null;

      /* Mobile Navigation Drawer */
      const mobileNavToggle = document.getElementById('mobile-nav-toggle');
      const mobileNavDrawer = document.getElementById('mobile-nav-drawer');
      if (mobileNavToggle && mobileNavDrawer) {
        mobileNavToggle.addEventListener('click', function () {
          const isOpen = !mobileNavDrawer.classList.contains('hidden');
          mobileNavDrawer.classList.toggle('hidden', isOpen);
          mobileNavToggle.setAttribute('aria-expanded', String(!isOpen));
        });
        mobileNavDrawer.querySelectorAll('.mobile-nav-item').forEach(function (link) {
          link.addEventListener('click', function () {
            mobileNavDrawer.classList.add('hidden');
            mobileNavToggle.setAttribute('aria-expanded', 'false');
          });
        });
      }

      /* Hero Background Video Controls + Reduced Motion */
      const heroVideo = document.getElementById('hero-showcase-video');
      const toggleHeroVideoBtn = document.getElementById('btn-toggle-hero-video');
      const heroVideoBtnLabel = document.getElementById('hero-video-btn-label');

      function updateHeroVideoButton() {
        if (!heroVideo || !toggleHeroVideoBtn || !heroVideoBtnLabel) return;
        const paused = heroVideo.paused;
        toggleHeroVideoBtn.setAttribute('aria-pressed', String(paused));
        heroVideoBtnLabel.textContent = paused ? 'Putar Video Latar' : 'Jeda Video Latar';
      }

      if (heroVideo && toggleHeroVideoBtn) {
        const prefersReduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (prefersReduced) {
          heroVideo.pause();
        }
        updateHeroVideoButton();

        toggleHeroVideoBtn.addEventListener('click', function () {
          if (heroVideo.paused) {
            heroVideo.play().catch(function () {});
          } else {
            heroVideo.pause();
          }
          updateHeroVideoButton();
        });
        heroVideo.addEventListener('play', updateHeroVideoButton);
        heroVideo.addEventListener('pause', updateHeroVideoButton);
      }

      /* Fullscreen Video Preview Modal */
      const videoModal = document.getElementById('video-preview-modal');
      const openVideoModalBtn = document.getElementById('btn-open-video-modal');
      const closeVideoModalBtn = document.getElementById('video-modal-close');
      const previewModalVideo = document.getElementById('preview-modal-video');
      let lastVideoTrigger = null;

      function openVideoModal() {
        if (!videoModal) return;
        lastVideoTrigger = openVideoModalBtn;
        videoModal.classList.remove('hidden');
        if (previewModalVideo) {
          previewModalVideo.currentTime = heroVideo ? heroVideo.currentTime : 0;
          previewModalVideo.play().catch(function () {});
        }
        if (closeVideoModalBtn) closeVideoModalBtn.focus();
      }

      function closeVideoModal() {
        if (!videoModal) return;
        videoModal.classList.add('hidden');
        if (previewModalVideo) previewModalVideo.pause();
        if (lastVideoTrigger && typeof lastVideoTrigger.focus === 'function') {
          lastVideoTrigger.focus();
        }
      }

      if (openVideoModalBtn) openVideoModalBtn.addEventListener('click', openVideoModal);
      if (closeVideoModalBtn) closeVideoModalBtn.addEventListener('click', closeVideoModal);
      if (videoModal) {
        videoModal.addEventListener('click', function (ev) {
          if (ev.target === videoModal) closeVideoModal();
        });
      }

      /* Interactive Speed Tester in Features Section */
      const speedReadout = document.getElementById('speed-readout');
      const speedBarFill = document.getElementById('speed-bar-fill');
      const speedHint = document.getElementById('speed-hint');
      const speedHints = {
        '0.5': 'Gerak lambat 0.5x untuk mengamati detail gerakan atau dialog cepat.',
        '1.0': 'Kecepatan normal 1.0x. Tekan Shift + > atau tahan Spasi/sentuhan untuk mempercepat.',
        '2.0': 'Akselerasi 2.0x aktif otomatis selama Spasi atau layar ditahan.',
        '4.0': 'Kecepatan maksimum 4.0x untuk melewati bagian panjang dengan cepat.'
      };
      document.querySelectorAll('.speed-btn').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const val = this.getAttribute('data-speed') || '1.0';
          const num = parseFloat(val) || 1.0;
          document.querySelectorAll('.speed-btn').forEach(function (b) {
            b.setAttribute('aria-pressed', String(b === btn));
          });
          if (speedReadout) speedReadout.textContent = val + 'x';
          if (speedBarFill) speedBarFill.style.width = Math.min(100, (num / 4) * 100) + '%';
          if (speedHint && speedHints[val]) speedHint.textContent = speedHints[val];
        });
      });

      /* Platform Tab Switcher (#platform) */
      const pvBtnMobile = document.getElementById('pv-btn-mobile');
      const pvBtnDesktop = document.getElementById('pv-btn-desktop');
      const pvPanelMobile = document.getElementById('pv-panel-mobile');
      const pvPanelDesktop = document.getElementById('pv-panel-desktop');

      function switchPlatformView(view) {
        const isMobile = view !== 'desktop';
        if (pvBtnMobile) pvBtnMobile.setAttribute('aria-selected', String(isMobile));
        if (pvBtnDesktop) pvBtnDesktop.setAttribute('aria-selected', String(!isMobile));
        if (pvPanelMobile) pvPanelMobile.classList.toggle('hidden', !isMobile);
        if (pvPanelDesktop) pvPanelDesktop.classList.toggle('hidden', isMobile);
      }

      if (pvBtnMobile) pvBtnMobile.addEventListener('click', function () { switchPlatformView('mobile'); });
      if (pvBtnDesktop) pvBtnDesktop.addEventListener('click', function () { switchPlatformView('desktop'); });

      /* Download Verification Modal */
      const modal = document.getElementById('download-modal');
      const closeBtn = document.getElementById('dl-modal-close');
      const fileLabel = document.getElementById('dl-modal-file');
      const tabMobile = document.getElementById('tab-mobile');
      const tabDesktop = document.getElementById('tab-desktop');
      const form = document.getElementById('dl-form');
      const userInput = document.getElementById('dl-username');
      const keyInput = document.getElementById('dl-license-key');
      const submitBtn = document.getElementById('dl-submit-btn');
      const statusEl = document.getElementById('portal-status');

      function showStatus(msg, isErr) {
        statusEl.textContent = msg;
        statusEl.className = 'alert ' + (isErr ? 'alert-error' : 'alert-ok');
      }

      function clearStatus() {
        statusEl.textContent = '';
        statusEl.className = 'alert hidden';
      }

      function formatKeyValue(raw) {
        const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 25);
        if (!clean) return '';
        if (clean.startsWith('KEIOL')) {
          const rest = clean.slice(5);
          const groups = ['KEIOL'];
          for (let i = 0; i < rest.length; i += 5) {
            groups.push(rest.slice(i, i + 5));
          }
          return groups.join('-');
        }
        const parts = [];
        for (let i = 0; i < clean.length; i += 5) {
          parts.push(clean.slice(i, i + 5));
        }
        return parts.join('-');
      }

      function setPlatform(platform) {
        selectedPlatform = platform === 'desktop' ? 'desktop' : 'mobile';
        const info = releases[selectedPlatform];
        fileLabel.textContent = info.label + ' v' + info.version + ' (' + info.file + ')';
        tabMobile.setAttribute('aria-pressed', String(selectedPlatform === 'mobile'));
        tabDesktop.setAttribute('aria-pressed', String(selectedPlatform === 'desktop'));
      }

      function openModal(platform, triggerBtn) {
        lastTriggerBtn = triggerBtn || null;
        clearStatus();
        setPlatform(platform);
        modal.classList.remove('hidden');
        userInput.focus();
      }

      function closeModal() {
        modal.classList.add('hidden');
        if (lastTriggerBtn && typeof lastTriggerBtn.focus === 'function') {
          lastTriggerBtn.focus();
        }
      }

      document.querySelectorAll('.open-dl-modal').forEach(function (btn) {
        btn.addEventListener('click', function () {
          openModal(this.getAttribute('data-platform'), this);
        });
      });

      tabMobile.addEventListener('click', function () { setPlatform('mobile'); });
      tabDesktop.addEventListener('click', function () { setPlatform('desktop'); });
      closeBtn.addEventListener('click', closeModal);
      modal.addEventListener('click', function (ev) {
        if (ev.target === modal) closeModal();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape') {
          if (!modal.classList.contains('hidden')) closeModal();
          if (videoModal && !videoModal.classList.contains('hidden')) closeVideoModal();
          if (mobileNavDrawer && !mobileNavDrawer.classList.contains('hidden')) {
            mobileNavDrawer.classList.add('hidden');
            if (mobileNavToggle) mobileNavToggle.setAttribute('aria-expanded', 'false');
          }
        }
      });

      keyInput.addEventListener('input', function () {
        this.value = formatKeyValue(this.value);
      });

      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        clearStatus();

        const username = userInput.value.trim();
        const licenseKey = keyInput.value.trim();
        if (!username || !licenseKey) {
          showStatus('Masukkan Username dan License Key Anda terlebih dahulu.', true);
          return;
        }

        const origText = submitBtn.textContent;
        submitBtn.disabled = true;
        submitBtn.textContent = 'Memeriksa lisensi & menyiapkan unduhan...';

        try {
          let turnstileToken = '';
          const tsInput = document.querySelector('input[name="cf-turnstile-response"]');
          if (tsInput) turnstileToken = tsInput.value || '';

          const res = await fetch('/api/web/download-ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              platform: selectedPlatform,
              username: username,
              licenseKey: licenseKey,
              turnstileToken: turnstileToken
            })
          });
          const data = await res.json().catch(function () { return {}; });
          if (!res.ok || !data.downloadUrl) {
            throw new Error(data.error || 'Gagal memverifikasi License Key untuk unduhan.');
          }
          showStatus('Lisensi valid! Unduhan dimulai (' + (data.filename || selectedPlatform) + ').', false);
          window.location.assign(data.downloadUrl);
        } catch (err) {
          showStatus(err.message || 'Gagal mengunduh file.', true);
        } finally {
          submitBtn.disabled = false;
          submitBtn.textContent = origText;
        }
      });
    })();
  </script>
</body>
</html>`;
}

export function renderAdminPanelHtml() {
  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>KEIOL Admin: Lisensi &amp; Rilis</title>
  <style>
    ${SHARED_STYLES}
    .auth-wrap {
      max-width: 420px;
      margin: 48px auto;
    }
    .tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      margin-bottom: 18px;
    }
    .tab-btn {
      min-height: 44px;
      padding: 0 16px;
      border-radius: 6px;
      background: var(--elevated);
      border: 1px solid var(--border);
      color: var(--muted);
      font-weight: 700;
      font-size: 14px;
      cursor: pointer;
    }
    .tab-btn.active {
      background: var(--primary);
      color: #FFFFFF;
      border-color: var(--primary);
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr;
      gap: 14px;
    }
    @media (min-width: 720px) {
      .grid-2 {
        grid-template-columns: 1fr 1fr;
      }
    }
    .form-row {
      margin-bottom: 14px;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      margin-bottom: 14px;
    }
    .license-list {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .license-item {
      background: var(--elevated);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    @media (min-width: 780px) {
      .license-item {
        flex-direction: row;
        align-items: center;
        justify-content: space-between;
      }
    }
    .license-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .key-box {
      background: #101010;
      border: 1px solid rgba(34, 197, 94, 0.55);
      border-radius: 8px;
      padding: 14px;
      margin-top: 14px;
    }
    .key-value {
      font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
      font-size: 16px;
      font-weight: 700;
      letter-spacing: 0.04em;
      word-break: break-all;
      color: #86EFAC;
      margin: 8px 0;
    }
  </style>
</head>
<body>
  <div class="container">
    <header class="topbar">
      <div class="brand">
        <span class="brand-mark">K</span>
        <span>KEIOL Admin</span>
      </div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap;">
        <a href="/" class="btn btn-secondary">Portal Unduhan</a>
        <button id="btn-admin-logout" class="btn btn-danger hidden">Keluar</button>
      </div>
    </header>

    <section id="admin-login-section" class="auth-wrap card">
      <h1 style="margin: 0 0 6px; font-size: 20px;">Masuk Panel Admin</h1>
      <p class="muted" style="margin: 0 0 16px; font-size: 13px;">
        Masukkan Password Admin yang tersimpan pada Cloudflare Worker Secrets.
      </p>
      <div id="login-error" class="alert alert-error hidden" role="alert"></div>
      <form id="admin-login-form">
        <div class="form-row">
          <label for="admin-password" class="label">Password Admin</label>
          <input id="admin-password" type="password" class="input" required autocomplete="current-password" />
        </div>
        <button type="submit" id="btn-admin-login" class="btn btn-primary" style="width: 100%;">Masuk Panel</button>
      </form>
    </section>

    <main id="admin-dashboard" class="hidden">
      <div class="tabs" role="tablist">
        <button class="tab-btn active" data-tab="licenses" role="tab" aria-selected="true">Lisensi Pengguna</button>
        <button class="tab-btn" data-tab="releases" role="tab" aria-selected="false">Versi &amp; Rilis Privat</button>
        <button class="tab-btn" data-tab="audit" role="tab" aria-selected="false">Log Aktivitas</button>
      </div>

      <div id="admin-feedback" class="alert hidden" role="status" aria-live="polite"></div>

      <section id="tab-licenses">
        <div class="card" style="margin-bottom: 18px;">
          <h2 style="margin: 0 0 12px; font-size: 17px;">Generate License Key Baru</h2>
          <form id="create-license-form">
            <div class="grid-2">
              <div class="form-row">
                <label for="new-username" class="label">Username Pengguna (wajib untuk pelacakan)</label>
                <input id="new-username" type="text" class="input" placeholder="misal: budi_santoso" required minlength="3" maxlength="32" />
              </div>
              <div class="form-row">
                <label for="new-expires" class="label">Masa Berlaku (hari, kosong = selamanya)</label>
                <input id="new-expires" type="number" class="input" placeholder="Kosongkan untuk lifetime" min="1" max="3650" />
              </div>
            </div>
            <div class="form-row">
              <label for="new-note" class="label">Catatan (opsional, misal tipe HP / perangkat)</label>
              <input id="new-note" type="text" class="input" placeholder="misal: Permintaan awal via WA" maxlength="200" />
            </div>
            <label style="display: flex; align-items: center; gap: 10px; min-height: 44px; cursor: pointer; margin-bottom: 12px;">
              <input id="new-revoke-prev" type="checkbox" style="width: 20px; height: 20px;" checked />
              <span style="font-size: 13.5px;">Cabut otomatis key lama milik username ini (disarankan saat ganti perangkat)</span>
            </label>
            <button type="submit" id="btn-generate-key" class="btn btn-primary">Generate Key (Max 1 Perangkat)</button>
          </form>

          <div id="generated-key-box" class="key-box hidden">
            <div style="font-size: 13px; color: #BBF7D0; font-weight: 700;">
              License Key berhasil dibuat untuk <span id="gen-username"></span> (salin sekarang, tidak ditampilkan ulang):
            </div>
            <div id="gen-key-value" class="key-value"></div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
              <button type="button" id="btn-copy-key" class="btn btn-secondary">Salin Key</button>
              <button type="button" id="btn-copy-invite" class="btn btn-secondary">Salin Pesan Lengkap untuk User</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="toolbar">
            <input id="search-username" type="search" class="input" placeholder="Cari berdasarkan username..." style="flex: 1; min-width: 200px;" />
            <select id="filter-status" class="select" style="width: 170px;" aria-label="Filter status">
              <option value="all">Semua Status</option>
              <option value="active">Aktif</option>
              <option value="revoked">Dicabut</option>
            </select>
            <button type="button" id="btn-refresh-licenses" class="btn btn-secondary">Muat Ulang</button>
          </div>
          <div id="licenses-list" class="license-list">
            <p class="muted">Memuat daftar lisensi...</p>
          </div>
        </div>
      </section>

      <section id="tab-releases" class="hidden">
        <div class="grid-2">
          <form id="release-form-mobile" class="card">
            <h2 style="margin: 0 0 12px; font-size: 17px;">Rilis Mobile (Android APK)</h2>
            <div class="form-row">
              <label for="mob-version" class="label">Versi Terbaru</label>
              <input id="mob-version" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="mob-min-ver" class="label">Minimum Versi Didukung</label>
              <input id="mob-min-ver" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="mob-filename" class="label">Nama File APK</label>
              <input id="mob-filename" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="mob-r2" class="label">R2 Object Key (jika pakai Cloudflare R2)</label>
              <input id="mob-r2" type="text" class="input" />
            </div>
            <div class="form-row">
              <label for="mob-tag" class="label">GitHub Release Tag (jika pakai Private Repo Proxy)</label>
              <input id="mob-tag" type="text" class="input" />
            </div>
            <div class="form-row">
              <label for="mob-changelog" class="label">Changelog</label>
              <textarea id="mob-changelog" class="textarea"></textarea>
            </div>
            <label style="display: flex; align-items: center; gap: 10px; min-height: 44px; margin-bottom: 12px;">
              <input id="mob-force" type="checkbox" style="width: 20px; height: 20px;" />
              <span style="font-size: 13.5px;">Wajibkan Update (Force Update)</span>
            </label>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Simpan Rilis Mobile</button>
          </form>

          <form id="release-form-desktop" class="card">
            <h2 style="margin: 0 0 12px; font-size: 17px;">Rilis Desktop (Windows EXE)</h2>
            <div class="form-row">
              <label for="desk-version" class="label">Versi Terbaru</label>
              <input id="desk-version" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="desk-min-ver" class="label">Minimum Versi Didukung</label>
              <input id="desk-min-ver" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="desk-filename" class="label">Nama File Installer (.exe)</label>
              <input id="desk-filename" type="text" class="input" required />
            </div>
            <div class="form-row">
              <label for="desk-r2" class="label">R2 Object Key (jika pakai Cloudflare R2)</label>
              <input id="desk-r2" type="text" class="input" />
            </div>
            <div class="form-row">
              <label for="desk-tag" class="label">GitHub Release Tag (jika pakai Private Repo Proxy)</label>
              <input id="desk-tag" type="text" class="input" />
            </div>
            <div class="form-row">
              <label for="desk-changelog" class="label">Changelog</label>
              <textarea id="desk-changelog" class="textarea"></textarea>
            </div>
            <label style="display: flex; align-items: center; gap: 10px; min-height: 44px; margin-bottom: 12px;">
              <input id="desk-force" type="checkbox" style="width: 20px; height: 20px;" />
              <span style="font-size: 13.5px;">Wajibkan Update (Force Update)</span>
            </label>
            <button type="submit" class="btn btn-primary" style="width: 100%;">Simpan Rilis Desktop</button>
          </form>
        </div>
      </section>

      <section id="tab-audit" class="hidden">
        <div class="card">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
            <h2 style="margin: 0; font-size: 17px;">Riwayat Keamanan &amp; Aktivasi Terbaru</h2>
            <button type="button" id="btn-refresh-audit" class="btn btn-secondary">Muat Ulang</button>
          </div>
          <div id="audit-list" class="license-list">
            <p class="muted">Memuat log...</p>
          </div>
        </div>
      </section>
    </main>
  </div>

  <script>
    (function () {
      const loginSection = document.getElementById('admin-login-section');
      const dashboard = document.getElementById('admin-dashboard');
      const logoutBtn = document.getElementById('btn-admin-logout');
      const feedbackEl = document.getElementById('admin-feedback');
      const loginErrEl = document.getElementById('login-error');

      let lastGenerated = { username: '', key: '' };

      function showFeedback(msg, isErr) {
        feedbackEl.textContent = msg;
        feedbackEl.className = 'alert ' + (isErr ? 'alert-error' : 'alert-ok');
      }

      function esc(val) {
        const div = document.createElement('div');
        div.textContent = String(val == null ? '' : val);
        return div.innerHTML;
      }

      function fmtDate(ms) {
        if (!ms) return '-';
        try { return new Date(Number(ms)).toLocaleString('id-ID'); } catch { return '-'; }
      }

      async function api(path, opts) {
        const res = await fetch(path, Object.assign({ credentials: 'same-origin' }, opts || {}));
        const data = await res.json().catch(() => ({}));
        if (res.status === 401) {
          showLogin();
          throw new Error(data.error || 'Sesi admin berakhir. Silakan login ulang.');
        }
        if (!res.ok) {
          throw new Error(data.error || 'Permintaan gagal (' + res.status + ')');
        }
        return data;
      }

      function showLogin() {
        loginSection.classList.remove('hidden');
        dashboard.classList.add('hidden');
        logoutBtn.classList.add('hidden');
      }

      function showDashboard() {
        loginSection.classList.add('hidden');
        dashboard.classList.remove('hidden');
        logoutBtn.classList.remove('hidden');
        loadLicenses();
        loadReleases();
      }

      async function checkSession() {
        try {
          await api('/api/admin/licenses?limit=1');
          showDashboard();
        } catch {
          showLogin();
        }
      }

      document.getElementById('admin-login-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        loginErrEl.classList.add('hidden');
        const pw = document.getElementById('admin-password').value;
        const btn = document.getElementById('btn-admin-login');
        btn.disabled = true;
        try {
          await api('/api/admin/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ password: pw })
          });
          document.getElementById('admin-password').value = '';
          showDashboard();
        } catch (err) {
          loginErrEl.textContent = err.message;
          loginErrEl.classList.remove('hidden');
        } finally {
          btn.disabled = false;
        }
      });

      logoutBtn.addEventListener('click', async () => {
        await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' }).catch(() => {});
        showLogin();
      });

      document.querySelectorAll('.tab-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const target = btn.getAttribute('data-tab');
          document.querySelectorAll('.tab-btn').forEach((b) => {
            const active = b === btn;
            b.classList.toggle('active', active);
            b.setAttribute('aria-selected', String(active));
          });
          ['licenses', 'releases', 'audit'].forEach((t) => {
            document.getElementById('tab-' + t).classList.toggle('hidden', t !== target);
          });
          if (target === 'audit') loadAudit();
          if (target === 'releases') loadReleases();
        });
      });

      document.getElementById('create-license-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const username = document.getElementById('new-username').value.trim();
        const expiresDays = document.getElementById('new-expires').value.trim();
        const note = document.getElementById('new-note').value.trim();
        const revokePrevious = document.getElementById('new-revoke-prev').checked;
        const btn = document.getElementById('btn-generate-key');
        btn.disabled = true;
        try {
          const data = await api('/api/admin/licenses', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              username,
              note,
              expiresDays: expiresDays ? Number(expiresDays) : null,
              revokePrevious
            })
          });
          lastGenerated = { username: data.license.username, key: data.licenseKey };
          document.getElementById('gen-username').textContent = data.license.username;
          document.getElementById('gen-key-value').textContent = data.licenseKey;
          document.getElementById('generated-key-box').classList.remove('hidden');
          showFeedback('License Key baru untuk ' + data.license.username + ' berhasil diterbitkan.', false);
          document.getElementById('create-license-form').reset();
          document.getElementById('new-revoke-prev').checked = true;
          await loadLicenses();
        } catch (err) {
          showFeedback(err.message, true);
        } finally {
          btn.disabled = false;
        }
      });

      document.getElementById('btn-copy-key').addEventListener('click', async () => {
        if (!lastGenerated.key) return;
        await navigator.clipboard.writeText(lastGenerated.key);
        showFeedback('Key disalin ke clipboard.', false);
      });

      document.getElementById('btn-copy-invite').addEventListener('click', async () => {
        if (!lastGenerated.key) return;
        const msg =
          'Akses KEIOL Anda sudah aktif:\\n' +
          'Username: ' + lastGenerated.username + '\\n' +
          'License Key: ' + lastGenerated.key + '\\n' +
          'Portal Unduhan: ' + window.location.origin + '/\\n' +
          'Catatan: Maksimal 1 perangkat per key.';
        await navigator.clipboard.writeText(msg);
        showFeedback('Pesan lengkap + key disalin ke clipboard.', false);
      });

      async function loadLicenses() {
        const listEl = document.getElementById('licenses-list');
        const q = document.getElementById('search-username').value.trim();
        const status = document.getElementById('filter-status').value;
        listEl.innerHTML = '<p class="muted">Memuat...</p>';
        try {
          const data = await api('/api/admin/licenses?q=' + encodeURIComponent(q) + '&status=' + encodeURIComponent(status));
          const items = data.licenses || [];
          if (items.length === 0) {
            listEl.innerHTML = '<p class="muted">Belum ada lisensi yang cocok dengan filter.</p>';
            return;
          }
          listEl.innerHTML = items.map((lic) => {
            const isRevoked = lic.status !== 'active';
            const isBound = Boolean(lic.bound_device_id);
            const badge = isRevoked
              ? '<span class="status-pill status-revoked">DICABUT</span>'
              : isBound
                ? '<span class="status-pill status-active">AKTIF (1 PERANGKAT)</span>'
                : '<span class="status-pill status-unbound">BELUM DIAKTIFKAN</span>';
            const deviceDesc = isBound
              ? esc(lic.bound_device_name || '-') + ' (' + esc(lic.bound_platform || '-') + ' v' + esc(lic.bound_app_version || '-') + ')'
              : 'Belum terikat perangkat';
            return '<div class="license-item">' +
              '<div style="min-width: 0;">' +
                '<div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
                  '<strong style="font-size:15px;">' + esc(lic.username) + '</strong>' +
                  badge +
                  '<code style="font-size:12px; color:#D4D4D4;">' + esc(lic.key_hint) + '</code>' +
                '</div>' +
                '<div class="muted" style="font-size:12.5px; margin-top:4px;">' +
                  'Perangkat: ' + deviceDesc + ' | Terakhir cek: ' + esc(fmtDate(lic.last_seen_at)) +
                '</div>' +
                (lic.note ? '<div class="muted" style="font-size:12px;">Catatan: ' + esc(lic.note) + '</div>' : '') +
              '</div>' +
              '<div class="license-actions">' +
                (!isRevoked && isBound ? '<button type="button" class="btn btn-secondary btn-reset-dev" data-id="' + esc(lic.id) + '">Reset Perangkat</button>' : '') +
                (!isRevoked ? '<button type="button" class="btn btn-danger btn-revoke-lic" data-id="' + esc(lic.id) + '" data-user="' + esc(lic.username) + '">Cabut Key</button>' : '<button type="button" class="btn btn-danger btn-delete-lic" data-id="' + esc(lic.id) + '">Hapus Permanen</button>') +
              '</div>' +
            '</div>';
          }).join('');

          listEl.querySelectorAll('.btn-reset-dev').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const id = btn.getAttribute('data-id');
              await api('/api/admin/licenses/' + encodeURIComponent(id) + '/reset-device', { method: 'POST' });
              showFeedback('Ikatan perangkat direset. Key bisa diaktifkan di 1 perangkat baru.', false);
              loadLicenses();
            });
          });
          listEl.querySelectorAll('.btn-revoke-lic').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const id = btn.getAttribute('data-id');
              const user = btn.getAttribute('data-user');
              if (!confirm('Cabut key milik ' + user + '? Perangkat lama akan langsung terblokir.')) return;
              await api('/api/admin/licenses/' + encodeURIComponent(id) + '/revoke', { method: 'POST' });
              showFeedback('Key milik ' + user + ' telah dicabut.', false);
              loadLicenses();
            });
          });
          listEl.querySelectorAll('.btn-delete-lic').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const id = btn.getAttribute('data-id');
              if (!confirm('Hapus permanen data key ini dari database?')) return;
              await api('/api/admin/licenses/' + encodeURIComponent(id), { method: 'DELETE' });
              showFeedback('Data key berhasil dihapus.', false);
              loadLicenses();
            });
          });
        } catch (err) {
          listEl.innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
        }
      }

      async function loadReleases() {
        try {
          const data = await api('/api/admin/releases');
          for (const rel of (data.releases || [])) {
            const p = rel.platform === 'desktop' ? 'desk' : 'mob';
            document.getElementById(p + '-version').value = rel.version || '';
            document.getElementById(p + '-min-ver').value = rel.min_supported_version || '';
            document.getElementById(p + '-filename').value = rel.asset_filename || '';
            document.getElementById(p + '-r2').value = rel.r2_key || '';
            document.getElementById(p + '-tag').value = rel.github_tag || '';
            document.getElementById(p + '-changelog').value = rel.changelog || '';
            document.getElementById(p + '-force').checked = Boolean(rel.force_update);
          }
        } catch (_) {}
      }

      function bindReleaseForm(formId, platform, prefix) {
        document.getElementById(formId).addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await api('/api/admin/releases/' + platform, {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                version: document.getElementById(prefix + '-version').value.trim(),
                minSupportedVersion: document.getElementById(prefix + '-min-ver').value.trim(),
                assetFilename: document.getElementById(prefix + '-filename').value.trim(),
                r2Key: document.getElementById(prefix + '-r2').value.trim(),
                githubTag: document.getElementById(prefix + '-tag').value.trim(),
                changelog: document.getElementById(prefix + '-changelog').value.trim(),
                forceUpdate: document.getElementById(prefix + '-force').checked,
                releaseDate: new Date().toISOString().slice(0, 10)
              })
            });
            showFeedback('Metadata rilis ' + platform + ' berhasil diperbarui.', false);
          } catch (err) {
            showFeedback(err.message, true);
          }
        });
      }

      bindReleaseForm('release-form-mobile', 'mobile', 'mob');
      bindReleaseForm('release-form-desktop', 'desktop', 'desk');

      async function loadAudit() {
        const listEl = document.getElementById('audit-list');
        listEl.innerHTML = '<p class="muted">Memuat log...</p>';
        try {
          const data = await api('/api/admin/audit');
          const logs = data.logs || [];
          if (logs.length === 0) {
            listEl.innerHTML = '<p class="muted">Belum ada aktivitas tercatat.</p>';
            return;
          }
          listEl.innerHTML = logs.map((l) => {
            return '<div class="license-item">' +
              '<div><strong>' + esc(l.event_type) + '</strong> - ' + esc(l.username || '-') +
              '<div class="muted" style="font-size:12px;">' + esc(l.detail || '') + '</div></div>' +
              '<div class="muted" style="font-size:12px;">' + esc(fmtDate(l.created_at)) + '</div>' +
            '</div>';
          }).join('');
        } catch (err) {
          listEl.innerHTML = '<p class="muted">' + esc(err.message) + '</p>';
        }
      }

      document.getElementById('btn-refresh-licenses').addEventListener('click', loadLicenses);
      document.getElementById('search-username').addEventListener('input', loadLicenses);
      document.getElementById('filter-status').addEventListener('change', loadLicenses);
      document.getElementById('btn-refresh-audit').addEventListener('click', loadAudit);

      checkSession();
    })();
  </script>
</body>
</html>`;
}

function escapeHtml(str) {
  return String(str == null ? '' : str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
