const streamHeaderRegistry = require('./streamHeaderRegistry');

const DEFAULT_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';
const SNIFFER_PARTITION = 'persist:embed-sniffer';

// URL iklan/tracker/aset statis yang harus diabaikan saat mengendus stream video
const IGNORED_URL_RE = /\.(?:js|css|png|jpe?g|gif|svg|webp|ico|woff2?|ttf|eot|json|vtt|srt|ass)(?:$|\?)|doubleclick|googlesyndication|googletagmanager|google-analytics|facebook\.net|adsystem|popads|popcash|exoclick|juicyads|trafficjunky|histats|yandex\.ru|mc\.yandex/i;
const MEDIA_URL_RE = /(?:\.m3u8(?:$|\?|#)|\.mp4(?:$|\?|#)|\.mkv(?:$|\?|#)|\/videoplayback\b|\/master\.m3u8|\/index\.m3u8|\/playlist\.m3u8|\/master\.txt(?:$|\?)|\/playlist\.txt(?:$|\?)|\/index\.txt(?:$|\?))/i;
const HLS_URL_RE = /(?:\.m3u8|\/(?:master|playlist|index)\.txt(?:$|\?))/i;

// Antrean agar hanya 1-2 hidden BrowserWindow aktif pada satu waktu
let activeQueue = Promise.resolve();
let listenersAttached = false;

// Callback aktif per webContentsId
const activeSniffers = new Map();

function ensureSessionListeners(ses) {
  if (listenersAttached) return;
  listenersAttached = true;

  ses.webRequest.onBeforeSendHeaders((details, callback) => {
    const headers = { ...details.requestHeaders };
    headers['User-Agent'] = DEFAULT_UA;

    const ctx = activeSniffers.get(details.webContentsId);
    if (ctx) {
      // Untuk request dokumen utama ke embedUrl, gunakan referer sumber (mis. otakudesu.show)
      if (details.resourceType === 'mainFrame' && ctx.initialReferer && !headers['Referer']) {
        headers['Referer'] = ctx.initialReferer;
      }

      if (MEDIA_URL_RE.test(details.url) && !IGNORED_URL_RE.test(details.url)) {
        const capturedRef = headers['Referer'] || headers['referer'] || ctx.lastUrl || ctx.embedUrl;
        const capturedOrigin = headers['Origin'] || headers['origin'] || (() => {
          try { return new URL(capturedRef).origin; } catch (_) { return ''; }
        })();
        ctx.onMediaFound(details.url, {
          referer: capturedRef,
          origin: capturedOrigin,
          userAgent: DEFAULT_UA
        });
      }
    }

    callback({ cancel: false, requestHeaders: headers });
  });

  // Fallback jika media tidak memicu onBeforeSendHeaders (misal blocked/redirect)
  ses.webRequest.onBeforeRequest((details, callback) => {
    const ctx = activeSniffers.get(details.webContentsId);
    if (ctx && MEDIA_URL_RE.test(details.url) && !IGNORED_URL_RE.test(details.url)) {
      const capturedRef = details.referrer || ctx.lastUrl || ctx.embedUrl;
      const capturedOrigin = (() => {
        try { return new URL(capturedRef).origin; } catch (_) { return ''; }
      })();
      ctx.onMediaFound(details.url, {
        referer: capturedRef,
        origin: capturedOrigin,
        userAgent: DEFAULT_UA
      });
    }
    callback({ cancel: false });
  });
}

/**
 * Mengendus direct stream URL (.m3u8 / .mp4) dari halaman embed JS/SPA
 * menggunakan hidden Electron BrowserWindow.
 * @param {string} embedUrl
 * @param {{ referer?: string, timeoutMs?: number }} options
 * @returns {Promise<{ streamUrl: string, streamType: 'hls'|'direct', headers: { referer: string, origin: string, userAgent: string } } | null>}
 */
function sniffEmbedStream(embedUrl, options = {}) {
  if (!embedUrl || !process.versions || !process.versions.electron) {
    return Promise.resolve(null);
  }

  const run = () => _sniffEmbedStreamInternal(embedUrl, options);
  const next = activeQueue.then(run, run);
  activeQueue = next.catch(() => {});
  return next;
}

function _sniffEmbedStreamInternal(embedUrl, options = {}) {
  return new Promise((resolve) => {
    let electron;
    try {
      electron = require('electron');
    } catch (_) {
      return resolve(null);
    }
    const { BrowserWindow, session } = electron;
    if (!BrowserWindow || !session) return resolve(null);

    const timeoutMs = options.timeoutMs || 12000;
    const ses = session.fromPartition(SNIFFER_PARTITION);
    ensureSessionListeners(ses);

    let settled = false;
    let pollTimer = null;
    let timeoutTimer = null;
    let win = null;

    const cleanup = () => {
      if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
      if (timeoutTimer) { clearTimeout(timeoutTimer); timeoutTimer = null; }
      if (win && !win.isDestroyed()) {
        try { activeSniffers.delete(win.webContents.id); } catch (_) {}
        try { win.destroy(); } catch (_) {}
      }
      win = null;
    };

    const finish = (result) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    try {
      win = new BrowserWindow({
        show: false,
        width: 1280,
        height: 720,
        webPreferences: {
          partition: SNIFFER_PARTITION,
          contextIsolation: true,
          nodeIntegration: false,
          autoplayPolicy: 'no-user-gesture-required',
          backgroundThrottling: false
        }
      });
    } catch (_) {
      return resolve(null);
    }

    const wcId = win.webContents.id;
    win.webContents.setAudioMuted(true);

    // Blokir popup iklan dari halaman embed
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));

    const ctx = {
      embedUrl,
      lastUrl: embedUrl,
      initialReferer: options.referer || '',
      onMediaFound: (foundUrl, headers) => {
        if (settled || !foundUrl) return;
        const cleanUrl = foundUrl.replace(/&amp;/g, '&');
        streamHeaderRegistry.register(cleanUrl, headers);
        const isHls = HLS_URL_RE.test(cleanUrl);
        finish({
          streamUrl: cleanUrl,
          streamType: isHls ? 'hls' : 'direct',
          headers
        });
      }
    };

    activeSniffers.set(wcId, ctx);

    win.webContents.on('did-navigate', (_e, navUrl) => {
      if (navUrl && navUrl !== 'about:blank') ctx.lastUrl = navUrl;
    });

    timeoutTimer = setTimeout(() => finish(null), timeoutMs);

    // Poll DOM untuk klik tombol play lazy-load atau baca <video src> langsung
    let clickedPlay = false;
    pollTimer = setInterval(async () => {
      if (settled || !win || win.isDestroyed()) return;
      try {
        const res = await win.webContents.executeJavaScript(`
          (() => {
            const v = document.querySelector('video');
            if (v) {
              const s = v.currentSrc || v.src || (v.querySelector('source') && v.querySelector('source').src) || '';
              if (s && !s.startsWith('blob:') && /^https?:\\/\\//i.test(s)) {
                return { src: s };
              }
            }
            const btn = document.querySelector('.jw-display-icon-container, .vjs-big-play-button, .plyr__control--overlaid, .play-button, #play, button[aria-label*="Play" i]');
            if (btn && !window.__keiolClickedPlay) {
              window.__keiolClickedPlay = true;
              btn.click();
              return { clicked: true };
            }
            return null;
          })();
        `, true);
        if (res && res.src) {
          const currentPageUrl = win.webContents.getURL() || ctx.lastUrl || embedUrl;
          let origin = '';
          try { origin = new URL(currentPageUrl).origin; } catch (_) {}
          ctx.onMediaFound(res.src, { referer: currentPageUrl, origin, userAgent: DEFAULT_UA });
        } else if (res && res.clicked) {
          clickedPlay = true;
        }
      } catch (_) {}
    }, 450);

    const loadOpts = { userAgent: DEFAULT_UA };
    if (options.referer) loadOpts.httpReferrer = options.referer;
    win.loadURL(embedUrl, loadOpts).catch(() => {
      if (!settled && !clickedPlay) finish(null);
    });
  });
}

module.exports = {
  sniffEmbedStream
};
