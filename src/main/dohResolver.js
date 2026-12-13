/**
 * Built-in Cloudflare 1.1.1.1 DNS-over-HTTPS (DoH) Resolver & Fetch Helper
 * Prevents ISP DNS hijacking / transparent blocks by resolving A records via
 * 1.1.1.1 / 1.0.0.1 / cloudflare-dns.com and connecting via TLS SNI with full
 * certificate verification intact (rejectUnauthorized: true).
 */

const http = require('http');
const https = require('https');
const net = require('net');
const zlib = require('zlib');

const DOH_ENDPOINTS = [
  'https://1.1.1.1/dns-query',
  'https://1.0.0.1/dns-query',
  'https://cloudflare-dns.com/dns-query'
];

const dnsCache = new Map();
const inFlightDns = new Map();

function isPrivateOrReservedIp(ip) {
  if (!ip || typeof ip !== 'string') return true;
  const clean = ip.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 addresses (e.g. ::ffff:127.0.0.1)
  if (clean.startsWith('::ffff:')) {
    return isPrivateOrReservedIp(clean.slice(7));
  }

  const family = net.isIP(clean);
  if (family === 6) {
    if (clean === '::' || clean === '::1') return true;
    if (clean.startsWith('fc') || clean.startsWith('fd')) return true;
    if (clean.startsWith('fe80:') || clean.startsWith('fe9') || clean.startsWith('fea') || clean.startsWith('feb')) return true;
    if (clean.startsWith('ff')) return true;
    return false;
  }

  if (family !== 4) return true;
  const parts = clean.split('.').map(n => parseInt(n, 10));
  if (parts.length !== 4 || parts.some(n => Number.isNaN(n) || n < 0 || n > 255)) return true;

  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 0) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true;
  if (a >= 224) return true;
  return false;
}

function httpsGetJsonDirect(endpointUrl, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(endpointUrl);
    const req = https.request({
      hostname: parsed.hostname,
      port: parsed.port || 443,
      path: `${parsed.pathname}${parsed.search}`,
      method: 'GET',
      rejectUnauthorized: true,
      headers: {
        'Accept': 'application/dns-json',
        'User-Agent': 'VidPlayer-DoH/1.0'
      }
    }, (res) => {
      if (res.statusCode < 200 || res.statusCode >= 300) {
        res.resume();
        return reject(new Error(`DoH HTTP ${res.statusCode}`));
      }
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on('error', reject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('DoH request timed out'));
    });
    req.end();
  });
}

async function resolveHostViaDoh(hostname) {
  if (!hostname) throw new Error('Hostname is required');
  const cleanHost = String(hostname).trim().toLowerCase().replace(/^\[|\]$/g, '');

  if (cleanHost === 'localhost') {
    throw new Error('Forbidden local hostname');
  }

  if (net.isIP(cleanHost)) {
    if (isPrivateOrReservedIp(cleanHost)) {
      throw new Error(`Blocked private/reserved IP: ${cleanHost}`);
    }
    return cleanHost;
  }

  const cached = dnsCache.get(cleanHost);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.ip;
  }

  if (inFlightDns.has(cleanHost)) {
    return inFlightDns.get(cleanHost);
  }

  const lookupPromise = (async () => {
    let lastError = null;
    for (const endpoint of DOH_ENDPOINTS) {
      try {
        const url = `${endpoint}?name=${encodeURIComponent(cleanHost)}&type=A`;
        const data = await httpsGetJsonDirect(url);
        const answers = Array.isArray(data?.Answer) ? data.Answer : [];
        const record = answers.find(a => a && a.type === 1 && net.isIP(a.data) === 4 && !isPrivateOrReservedIp(a.data));
        if (record) {
          const ttlSec = Math.max(30, Math.min(3600, Number(record.TTL) || 300));
          dnsCache.set(cleanHost, {
            ip: record.data,
            expiresAt: Date.now() + ttlSec * 1000
          });
          return record.data;
        }
      } catch (err) {
        lastError = err;
      }
    }
    throw new Error(`DoH 1.1.1.1 lookup failed for ${cleanHost}${lastError ? `: ${lastError.message}` : ''}`);
  })();

  inFlightDns.set(cleanHost, lookupPromise);
  try {
    return await lookupPromise;
  } finally {
    inFlightDns.delete(cleanHost);
  }
}

function createDecompressedStream(res) {
  const encoding = String(res.headers['content-encoding'] || '').toLowerCase().trim();
  if (encoding.includes('br')) {
    return res.pipe(zlib.createBrotliDecompress());
  }
  if (encoding.includes('gzip')) {
    return res.pipe(zlib.createGunzip());
  }
  if (encoding.includes('deflate')) {
    return res.pipe(zlib.createInflate());
  }
  return res;
}

function buildHeaderMap(rawHeaders) {
  const map = new Map();
  for (const [k, v] of Object.entries(rawHeaders || {})) {
    map.set(k.toLowerCase(), Array.isArray(v) ? v.join(', ') : String(v));
  }
  return {
    get(name) {
      return map.get(String(name).toLowerCase()) || null;
    },
    has(name) {
      return map.has(String(name).toLowerCase());
    }
  };
}

async function dohFetch(targetUrl, options = {}, redirectCount = 0) {
  if (redirectCount > 5) {
    throw new Error('Too many redirects via DoH fetch');
  }

  const parsed = new URL(targetUrl);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Unsupported protocol: ${parsed.protocol}`);
  }

  const resolvedIp = await resolveHostViaDoh(parsed.hostname);
  if (isPrivateOrReservedIp(resolvedIp)) {
    throw new Error(`Blocked private/reserved resolved IP for ${parsed.hostname}`);
  }

  const isHttps = parsed.protocol === 'https:';
  const transport = isHttps ? https : http;
  const timeoutMs = Number(options.timeoutMs) || 15000;
  const method = String(options.method || 'GET').toUpperCase();

  const reqHeaders = {
    'Accept-Encoding': 'gzip, deflate, br',
    ...(options.headers || {}),
    'Host': parsed.host
  };

  return await new Promise((resolve, reject) => {
    let settled = false;
    const finishReject = (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    };

    const req = transport.request({
      host: resolvedIp,
      port: parsed.port ? parseInt(parsed.port, 10) : (isHttps ? 443 : 80),
      path: `${parsed.pathname}${parsed.search}`,
      method,
      headers: reqHeaders,
      ...(isHttps ? { servername: parsed.hostname, rejectUnauthorized: true } : {})
    }, (res) => {
      const status = res.statusCode || 0;
      const location = res.headers.location;
      const followRedirects = options.redirect !== 'manual';

      if (followRedirects && location && [301, 302, 303, 307, 308].includes(status)) {
        res.resume();
        let nextUrl;
        try {
          nextUrl = new URL(location, parsed.href).href;
        } catch (err) {
          return finishReject(err);
        }
        settled = true;
        const nextMethod = status === 303 ? 'GET' : method;
        return dohFetch(nextUrl, { ...options, method: nextMethod }, redirectCount + 1)
          .then(resolve)
          .catch(reject);
      }

      const stream = createDecompressedStream(res);
      const chunks = [];
      stream.on('data', chunk => chunks.push(chunk));
      stream.on('error', finishReject);
      stream.on('end', () => {
        if (settled) return;
        settled = true;
        const buf = Buffer.concat(chunks);
        resolve({
          ok: status >= 200 && status < 300,
          status,
          statusText: res.statusMessage || '',
          url: parsed.href,
          resolvedIp,
          headers: buildHeaderMap(res.headers),
          async arrayBuffer() {
            return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
          },
          async text() {
            return buf.toString('utf8');
          },
          async json() {
            return JSON.parse(buf.toString('utf8'));
          }
        });
      });
    });

    req.on('error', finishReject);
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error(`DoH request timed out after ${timeoutMs}ms`));
    });

    if (options.signal) {
      if (options.signal.aborted) {
        req.destroy(new Error('Aborted'));
        return;
      }
      options.signal.addEventListener('abort', () => {
        req.destroy(new Error('Aborted'));
      }, { once: true });
    }

    if (options.body !== undefined && options.body !== null) {
      let bodyPayload = options.body;
      if (typeof URLSearchParams !== 'undefined' && bodyPayload instanceof URLSearchParams) {
        bodyPayload = bodyPayload.toString();
      } else if (typeof bodyPayload !== 'string' && !Buffer.isBuffer(bodyPayload) && !(bodyPayload instanceof Uint8Array)) {
        bodyPayload = String(bodyPayload);
      }
      if (!req.getHeader('Content-Length') && !req.getHeader('content-length')) {
        req.setHeader('Content-Length', Buffer.byteLength(bodyPayload));
      }
      req.write(bodyPayload);
    }
    req.end();
  });
}

const dohPreferredHosts = new Set();

function isIspBlockedText(text) {
  if (!text || typeof text !== 'string') return false;
  const low = text.slice(0, 8192).toLowerCase();
  return (
    low.includes('internetbaik') ||
    low.includes('internetpositif') ||
    low.includes('trustpositif') ||
    low.includes('aduankonten') ||
    low.includes('lamanlabuh') ||
    low.includes('uzone.id') ||
    low.includes('situs diblokir') ||
    low.includes('36.86.63.185') ||
    low.includes('114.127.208.84') ||
    (low.includes('kominfo') && low.includes('blokir')) ||
    (low.includes('komdigi') && low.includes('blokir'))
  );
}

/**
 * Fetches via standard fetch first (unless host already known ISP-blocked),
 * automatically falling back to Cloudflare 1.1.1.1 DoH on network/DNS errors or ISP block pages.
 */
async function smartFetch(targetUrl, options = {}) {
  let host = '';
  try { host = new URL(targetUrl).hostname.toLowerCase(); } catch (_) {}
  const timeoutMs = Number(options.timeoutMs) || 12000;

  if (host && dohPreferredHosts.has(host)) {
    return await dohFetch(targetUrl, { ...options, timeoutMs });
  }

  try {
    const fetchOpts = { ...options };
    if (!fetchOpts.signal) {
      fetchOpts.signal = AbortSignal.timeout(timeoutMs);
    }
    const res = await fetch(targetUrl, fetchOpts);
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    if (ct.includes('text/html') && res.status >= 200 && res.status < 400) {
      const cloned = res.clone();
      const preview = await cloned.text().catch(() => '');
      if (isIspBlockedText(preview)) {
        if (host) dohPreferredHosts.add(host);
        return await dohFetch(targetUrl, { ...options, timeoutMs });
      }
    }
    return res;
  } catch (err) {
    if (options.signal && options.signal.aborted) throw err;
    if (host) dohPreferredHosts.add(host);
    return await dohFetch(targetUrl, { ...options, timeoutMs });
  }
}

function clearDnsCache() {
  dnsCache.clear();
  dohPreferredHosts.clear();
}

module.exports = {
  DOH_ENDPOINTS,
  isPrivateOrReservedIp,
  isIspBlockedText,
  resolveHostViaDoh,
  dohFetch,
  smartFetch,
  clearDnsCache
};
