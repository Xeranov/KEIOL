/**
 * Registry dinamis untuk menyimpan header Referer/Origin/User-Agent yang dibutuhkan
 * oleh URL stream hasil ekstraksi/sniffing agar pemutaran di <video> / Hls.js tidak terkena 403.
 */
class StreamHeaderRegistry {
  constructor() {
    this.hostRules = new Map();
    this.TTL_MS = 2 * 60 * 60 * 1000; // 2 jam
  }

  /**
   * Daftarkan header untuk URL stream (dan host CDN-nya)
   * @param {string} streamUrl
   * @param {{ referer?: string, origin?: string, userAgent?: string }} headers
   */
  register(streamUrl, headers = {}) {
    if (!streamUrl || typeof streamUrl !== 'string') return;
    if (!headers || (!headers.referer && !headers.origin && !headers.userAgent)) return;

    try {
      const parsed = new URL(streamUrl);
      const hostname = parsed.hostname.toLowerCase();
      if (!hostname || hostname === '127.0.0.1' || hostname === 'localhost') return;

      this.hostRules.set(hostname, {
        referer: headers.referer || '',
        origin: headers.origin || '',
        userAgent: headers.userAgent || '',
        ts: Date.now()
      });
    } catch (_) {}
  }

  /**
   * Ambil header yang terdaftar untuk suatu URL (berdasarkan hostname persis atau parent domain)
   * @param {string} targetUrl
   * @returns {{ referer?: string, origin?: string, userAgent?: string } | null}
   */
  get(targetUrl) {
    if (!targetUrl || typeof targetUrl !== 'string') return null;
    try {
      const parsed = new URL(targetUrl);
      const hostname = parsed.hostname.toLowerCase();
      const now = Date.now();

      const exact = this.hostRules.get(hostname);
      if (exact) {
        if (now - exact.ts <= this.TTL_MS) return exact;
        this.hostRules.delete(hostname);
      }

      // Cek parent domain (misal seg-1.cdn.example.com -> cdn.example.com)
      for (const [registeredHost, rule] of this.hostRules.entries()) {
        if (now - rule.ts > this.TTL_MS) {
          this.hostRules.delete(registeredHost);
          continue;
        }
        if (hostname === registeredHost || hostname.endsWith('.' + registeredHost)) {
          return rule;
        }
      }
    } catch (_) {}
    return null;
  }
}

module.exports = new StreamHeaderRegistry();
