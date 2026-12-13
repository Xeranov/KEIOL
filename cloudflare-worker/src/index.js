/**
 * KEIOL Cloudflare Worker:
 * - Single-device license activation, cryptographic PoP verification, & revocation (D1)
 * - Username-based manual key issuance & lifecycle management (/admin)
 * - Private update manifest & signed APK/EXE delivery via R2 or Private GitHub Proxy
 */

import {
  buildKeyHint,
  constantTimeEqual,
  generateId,
  generateLicenseKey,
  hashClientIp,
  hashLicenseKey,
  sha256Hex,
  signJwt,
  signServerPayload,
  verifyDevicePopSignature,
  verifyJwt
} from './crypto.js';
import { checkRateLimit } from './rateLimit.js';
import { renderAdminPanelHtml, renderDownloadPortalHtml } from './ui.js';
import {
  readStrictJsonBody,
  validateActivatePayload,
  validateCreateLicensePayload,
  validateReleaseUpdatePayload,
  validateUpdateTicketPayload,
  validateVerifyPayload,
  validateWebDownloadPayload
} from './validation.js';

const LICENSE_TOKEN_TTL_SEC = 30 * 24 * 60 * 60; // 30d session TTL (still PoP-verified every check)
const ADMIN_SESSION_TTL_SEC = 4 * 60 * 60; // 4h

function parseAllowedOrigins(env) {
  return String(env.ALLOWED_WEB_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = parseAllowedOrigins(env);
  const headers = {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains'
  };
  if (origin && (allowed.includes(origin) || origin === 'http://localhost' || origin === 'capacitor://localhost')) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Credentials'] = 'true';
    headers['Vary'] = 'Origin';
  }
  headers['Access-Control-Allow-Methods'] = 'GET, POST, PUT, DELETE, OPTIONS';
  headers['Access-Control-Allow-Headers'] = 'Content-Type, Authorization, X-Admin-Token';
  return headers;
}

function jsonResponse(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...extraHeaders
    }
  });
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy':
        "default-src 'self' https://challenges.cloudflare.com; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; frame-src https://challenges.cloudflare.com; img-src 'self' data:; media-src 'self'; connect-src 'self';",
      ...extraHeaders
    }
  });
}

function parseCookies(request) {
  const raw = request.headers.get('Cookie') || '';
  const map = {};
  for (const part of raw.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      map[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return map;
}

async function logAudit(db, { eventType, username, licenseId, deviceId, ipHash, detail }) {
  try {
    await db
      .prepare(
        'INSERT INTO audit_logs (id, event_type, username, license_id, device_id, ip_hash, detail, created_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .bind(
        generateId('aud'),
        eventType,
        username || null,
        licenseId || null,
        deviceId || null,
        ipHash || null,
        String(detail || '').slice(0, 400),
        Date.now()
      )
      .run();
  } catch (_) {}
}

async function requireAdminAuth(request, env) {
  const cookies = parseCookies(request);
  const cookieToken = cookies.keiol_admin_session || '';
  const headerToken = request.headers.get('X-Admin-Token') || '';

  if (cookieToken) {
    const verified = await verifyJwt(cookieToken, env.JWT_SECRET, 'admin');
    if (verified) return true;
  }

  if (headerToken && env.ADMIN_PASSWORD_HASH) {
    const hashed = await sha256Hex(headerToken);
    if (constantTimeEqual(hashed, env.ADMIN_PASSWORD_HASH.trim().toLowerCase())) {
      return true;
    }
  }

  return false;
}

async function verifyTurnstileIfConfigured(env, token, remoteIp) {
  if (!env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET);
  form.set('response', token);
  if (remoteIp) form.set('remoteip', remoteIp);

  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form
  });
  const data = await res.json().catch(() => ({}));
  return Boolean(data && data.success);
}

async function handleActivate(request, env, corsHeaders) {
  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);
  const ipLimit = await checkRateLimit(env.DB, `act:ip:${ipHash}`, 12, 900);
  if (!ipLimit.allowed) {
    return jsonResponse(
      { valid: false, code: 'RATE_LIMITED', error: 'Terlalu banyak percobaan. Coba lagi nanti.' },
      429,
      { ...corsHeaders, 'Retry-After': String(ipLimit.retryAfterSec) }
    );
  }

  const parsed = await readStrictJsonBody(request);
  if (parsed.error) return jsonResponse({ valid: false, error: parsed.error }, 400, corsHeaders);

  const validated = validateActivatePayload(parsed.data);
  if (validated.error) return jsonResponse({ valid: false, error: validated.error }, 400, corsHeaders);

  const {
    username,
    usernameNorm,
    normalizedKey,
    deviceId,
    devicePublicKeyJson,
    devicePublicKeyObj,
    deviceName,
    platform,
    appVersion,
    nonce,
    timestamp,
    popSignature
  } = validated.data;

  const userLimit = await checkRateLimit(env.DB, `act:usr:${usernameNorm}`, 8, 900);
  if (!userLimit.allowed) {
    return jsonResponse(
      { valid: false, code: 'RATE_LIMITED', error: 'Terlalu banyak percobaan aktivasi untuk username ini.' },
      429,
      { ...corsHeaders, 'Retry-After': String(userLimit.retryAfterSec) }
    );
  }

  // Verify Proof-of-Possession signature of the submitting device
  const popMsg = `keiol-activate:${nonce}:${timestamp}:${usernameNorm}:${deviceId}`;
  const popValid = await verifyDevicePopSignature(devicePublicKeyObj, popMsg, popSignature);
  if (!popValid) {
    await logAudit(env.DB, {
      eventType: 'ACTIVATE_BAD_POP',
      username,
      deviceId,
      ipHash,
      detail: 'Proof-of-possession signature invalid'
    });
    return jsonResponse({ valid: false, code: 'INVALID_SIGNATURE', error: 'Verifikasi kriptografi perangkat gagal.' }, 401, corsHeaders);
  }

  const keyHash = await hashLicenseKey(normalizedKey, env.LICENSE_PEPPER);
  const license = await env.DB
    .prepare('SELECT * FROM licenses WHERE key_hash = ?')
    .bind(keyHash)
    .first();

  if (!license || !constantTimeEqual(license.username_norm, usernameNorm)) {
    await logAudit(env.DB, {
      eventType: 'ACTIVATE_FAILED',
      username,
      deviceId,
      ipHash,
      detail: 'Unknown license key or username mismatch'
    });
    return jsonResponse(
      { valid: false, code: 'INVALID_CREDENTIALS', error: 'Username atau License Key tidak valid.' },
      401,
      corsHeaders
    );
  }

  if (license.status !== 'active') {
    await logAudit(env.DB, {
      eventType: 'ACTIVATE_REVOKED',
      username,
      licenseId: license.id,
      deviceId,
      ipHash,
      detail: 'Attempted activation on revoked key'
    });
    return jsonResponse(
      { valid: false, code: 'LICENSE_REVOKED', error: 'License Key ini sudah dicabut oleh admin.' },
      403,
      corsHeaders
    );
  }

  const now = Date.now();
  if (license.expires_at && Number(license.expires_at) < now) {
    return jsonResponse(
      { valid: false, code: 'LICENSE_EXPIRED', error: 'Masa berlaku License Key telah habis.' },
      403,
      corsHeaders
    );
  }

  // If already bound to this deviceId, ensure the public key ALSO matches (prevents deviceId cloning!)
  if (license.bound_device_id === deviceId && license.bound_device_pubkey) {
    if (!constantTimeEqual(license.bound_device_pubkey, devicePublicKeyJson)) {
      await logAudit(env.DB, {
        eventType: 'ACTIVATE_PUBKEY_MISMATCH',
        username,
        licenseId: license.id,
        deviceId,
        ipHash,
        detail: 'Same deviceId but different cryptographic public key'
      });
      return jsonResponse(
        {
          valid: false,
          code: 'DEVICE_LIMIT_REACHED',
          error: 'Kunci perangkat tidak cocok dengan perangkat terdaftar (maks 1 perangkat).'
        },
        403,
        corsHeaders
      );
    }
  }

  // Atomic 1-device binding update in D1
  const bindResult = await env.DB
    .prepare(
      'UPDATE licenses ' +
      'SET bound_device_id = ?, bound_device_pubkey = ?, bound_device_name = ?, ' +
      'bound_platform = ?, bound_app_version = ?, activated_at = COALESCE(activated_at, ?), last_seen_at = ? ' +
      'WHERE id = ? AND status = \'active\' AND (bound_device_id IS NULL OR bound_device_id = ?)'
    )
    .bind(
      deviceId,
      devicePublicKeyJson,
      deviceName,
      platform,
      appVersion,
      now,
      now,
      license.id,
      deviceId
    )
    .run();

  const changes = bindResult?.meta?.changes ?? 0;
  if (changes === 0) {
    await logAudit(env.DB, {
      eventType: 'ACTIVATE_DEVICE_CONFLICT',
      username,
      licenseId: license.id,
      deviceId,
      ipHash,
      detail: `Blocked second device (${deviceName})`
    });
    return jsonResponse(
      {
        valid: false,
        code: 'DEVICE_LIMIT_REACHED',
        error: 'License Key ini sudah aktif di perangkat lain. Maksimal 1 perangkat per key.'
      },
      403,
      corsHeaders
    );
  }

  const pubThumb = (await sha256Hex(devicePublicKeyJson)).slice(0, 16);
  const licenseToken = await signJwt(
    {
      typ: 'license',
      sub: license.username,
      lid: license.id,
      did: deviceId,
      dpk: pubThumb
    },
    env.JWT_SECRET,
    LICENSE_TOKEN_TTL_SEC
  );

  const serverTime = Date.now();
  const payloadObj = {
    valid: true,
    licenseId: license.id,
    username: license.username,
    keyHint: license.key_hint,
    deviceId,
    nonce,
    issuedAt: serverTime,
    expiresAt: serverTime + LICENSE_TOKEN_TTL_SEC * 1000,
    licenseExpiresAt: license.expires_at || null,
    serverTime
  };
  const signed = await signServerPayload(payloadObj, env.SERVER_SIGNING_PRIVATE_JWK);

  await logAudit(env.DB, {
    eventType: 'LICENSE_ACTIVATED',
    username: license.username,
    licenseId: license.id,
    deviceId,
    ipHash,
    detail: `${platform} (${deviceName}) v${appVersion}`
  });

  return jsonResponse(
    {
      valid: true,
      licenseToken,
      ...signed
    },
    200,
    corsHeaders
  );
}

async function verifyActiveLicenseAndPop(request, env, bodyData, popPrefix, extraPopSegment = '', jwtOptions = {}) {
  const { token, deviceId, nonce, timestamp, popSignature } = bodyData;
  const jwtPayload = await verifyJwt(token, env.JWT_SECRET, 'license', jwtOptions);
  if (!jwtPayload || !constantTimeEqual(jwtPayload.did, deviceId)) {
    return { errorStatus: 401, code: 'TOKEN_INVALID', error: 'Sesi lisensi tidak valid atau kedaluwarsa.' };
  }

  const license = await env.DB
    .prepare('SELECT * FROM licenses WHERE id = ?')
    .bind(jwtPayload.lid)
    .first();

  if (!license || license.status !== 'active') {
    return { errorStatus: 403, code: 'LICENSE_REVOKED', error: 'License Key telah dicabut atau dihapus oleh admin.' };
  }

  const now = Date.now();
  if (license.expires_at && Number(license.expires_at) < now) {
    return { errorStatus: 403, code: 'LICENSE_EXPIRED', error: 'Masa berlaku License Key telah habis.' };
  }

  if (!license.bound_device_id || !constantTimeEqual(license.bound_device_id, deviceId) || !license.bound_device_pubkey) {
    return { errorStatus: 403, code: 'DEVICE_MISMATCH', error: 'Perangkat tidak lagi terikat pada lisensi ini.' };
  }

  const expectedThumb = (await sha256Hex(license.bound_device_pubkey)).slice(0, 16);
  if (!constantTimeEqual(expectedThumb, jwtPayload.dpk)) {
    return { errorStatus: 403, code: 'DEVICE_MISMATCH', error: 'Kunci kriptografi perangkat tidak cocok.' };
  }

  const popMsg = extraPopSegment
    ? `${popPrefix}:${nonce}:${timestamp}:${deviceId}:${extraPopSegment}:${token}`
    : `${popPrefix}:${nonce}:${timestamp}:${deviceId}:${token}`;
  const popOk = await verifyDevicePopSignature(license.bound_device_pubkey, popMsg, popSignature);
  if (!popOk) {
    return { errorStatus: 401, code: 'INVALID_SIGNATURE', error: 'Verifikasi tanda tangan perangkat gagal.' };
  }

  return { license, jwtPayload };
}

async function handleVerify(request, env, corsHeaders) {
  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);
  const ipLimit = await checkRateLimit(env.DB, `ver:ip:${ipHash}`, 60, 60);
  if (!ipLimit.allowed) {
    return jsonResponse({ valid: false, code: 'RATE_LIMITED', error: 'Terlalu banyak permintaan verifikasi.' }, 429, corsHeaders);
  }

  const parsed = await readStrictJsonBody(request);
  if (parsed.error) return jsonResponse({ valid: false, error: parsed.error }, 400, corsHeaders);

  const validated = validateVerifyPayload(parsed.data);
  if (validated.error) return jsonResponse({ valid: false, error: validated.error }, 400, corsHeaders);

  const check = await verifyActiveLicenseAndPop(request, env, validated.data, 'keiol-verify', '', { allowExpired: true });
  if (check.errorStatus) {
    return jsonResponse({ valid: false, code: check.code, error: check.error }, check.errorStatus, corsHeaders);
  }

  const { license } = check;
  const now = Date.now();
  await env.DB
    .prepare('UPDATE licenses SET last_seen_at = ?, bound_app_version = COALESCE(NULLIF(?, \'\'), bound_app_version) WHERE id = ?')
    .bind(now, validated.data.appVersion || '', license.id)
    .run();

  const pubThumb = (await sha256Hex(license.bound_device_pubkey)).slice(0, 16);
  const refreshedToken = await signJwt(
    {
      typ: 'license',
      sub: license.username,
      lid: license.id,
      did: validated.data.deviceId,
      dpk: pubThumb
    },
    env.JWT_SECRET,
    LICENSE_TOKEN_TTL_SEC
  );

  const serverTime = Date.now();
  const payloadObj = {
    valid: true,
    licenseId: license.id,
    username: license.username,
    keyHint: license.key_hint,
    deviceId: validated.data.deviceId,
    nonce: validated.data.nonce,
    issuedAt: serverTime,
    expiresAt: serverTime + LICENSE_TOKEN_TTL_SEC * 1000,
    licenseExpiresAt: license.expires_at || null,
    serverTime
  };
  const signed = await signServerPayload(payloadObj, env.SERVER_SIGNING_PRIVATE_JWK);

  return jsonResponse(
    {
      valid: true,
      licenseToken: refreshedToken,
      ...signed
    },
    200,
    corsHeaders
  );
}

async function handleLicenseLogout(request, env, corsHeaders) {
  const parsed = await readStrictJsonBody(request);
  if (parsed.error) return jsonResponse({ ok: false, error: parsed.error }, 400, corsHeaders);
  const validated = validateVerifyPayload(parsed.data);
  if (validated.error) return jsonResponse({ ok: false, error: validated.error }, 400, corsHeaders);

  const check = await verifyActiveLicenseAndPop(request, env, validated.data, 'keiol-logout', '', { allowExpired: true });
  if (check.license) {
    const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);
    await logAudit(env.DB, {
      eventType: 'CLIENT_LOGOUT',
      username: check.license.username,
      licenseId: check.license.id,
      deviceId: validated.data.deviceId,
      ipHash,
      detail: 'User cleared local session (device binding preserved)'
    });
  }
  return jsonResponse({ ok: true }, 200, corsHeaders);
}

async function handleUpdateCheck(request, env, url, corsHeaders) {
  const platformParam = (url.searchParams.get('platform') || 'desktop').toLowerCase();
  const desktop = await env.DB.prepare("SELECT * FROM app_releases WHERE platform = 'desktop'").first();
  const mobile = await env.DB.prepare("SELECT * FROM app_releases WHERE platform = 'mobile'").first();

  const active = platformParam === 'mobile' ? mobile : desktop;
  if (!active) {
    return jsonResponse({ error: 'Metadata rilis tidak ditemukan' }, 404, corsHeaders);
  }

  return jsonResponse(
    {
      name: 'KEIOL',
      platform: active.platform,
      version: active.version,
      mobileVersion: mobile ? mobile.version : active.version,
      desktopVersion: desktop ? desktop.version : active.version,
      minSupportedVersion: active.min_supported_version,
      forceUpdate: Boolean(active.force_update),
      forceUpdateMessage: active.force_update_message || '',
      changelog: active.changelog || '',
      releaseDate: active.release_date,
      assetFilename: active.asset_filename,
      downloadUrl: env.WEB_DOWNLOAD_URL || `${url.origin}/`
    },
    200,
    corsHeaders
  );
}

async function handleUpdateDownloadTicket(request, env, url, corsHeaders) {
  const parsed = await readStrictJsonBody(request);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400, corsHeaders);

  const validated = validateUpdateTicketPayload(parsed.data);
  if (validated.error) return jsonResponse({ error: validated.error }, 400, corsHeaders);

  const check = await verifyActiveLicenseAndPop(
    request,
    env,
    validated.data,
    'keiol-dl',
    validated.data.platform
  );
  if (check.errorStatus) {
    return jsonResponse({ code: check.code, error: check.error }, check.errorStatus, corsHeaders);
  }

  const release = await env.DB
    .prepare('SELECT asset_filename FROM app_releases WHERE platform = ?')
    .bind(validated.data.platform)
    .first();
  if (!release) {
    return jsonResponse({ error: 'Rilis tidak ditemukan' }, 404, corsHeaders);
  }

  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);
  const ttlSec = Math.max(30, Math.min(300, Number(env.DOWNLOAD_TICKET_TTL_SEC || '120')));
  const ticket = await signJwt(
    {
      typ: 'download',
      plt: validated.data.platform,
      iph: ipHash,
      jti: generateId('dl')
    },
    env.JWT_SECRET,
    ttlSec
  );

  return jsonResponse(
    {
      ticket,
      filename: release.asset_filename,
      downloadUrl: `${url.origin}/api/download/${validated.data.platform}?ticket=${encodeURIComponent(ticket)}`
    },
    200,
    corsHeaders
  );
}

async function handleWebDownloadTicket(request, env, url, corsHeaders) {
  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);
  const ipLimit = await checkRateLimit(env.DB, `webdl:ip:${ipHash}`, 15, 900);
  if (!ipLimit.allowed) {
    return jsonResponse({ error: 'Terlalu banyak permintaan unduhan. Coba lagi nanti.' }, 429, corsHeaders);
  }

  // Enforce same-origin or allowed web origin ("hanya bisa di download melalui web ku")
  const origin = request.headers.get('Origin') || '';
  const referer = request.headers.get('Referer') || '';
  const allowedOrigins = parseAllowedOrigins(env);
  allowedOrigins.push(url.origin);

  const originMatches = origin && allowedOrigins.includes(origin);
  const refererMatches = referer && allowedOrigins.some((o) => referer.startsWith(o));
  if (!originMatches && !refererMatches) {
    return jsonResponse(
      { error: 'Unduhan hanya diizinkan melalui halaman web resmi KEIOL.' },
      403,
      corsHeaders
    );
  }

  const parsed = await readStrictJsonBody(request, 4096);
  if (parsed.error) return jsonResponse({ error: parsed.error }, 400, corsHeaders);

  const validated = validateWebDownloadPayload(parsed.data);
  if (validated.error) {
    return jsonResponse({ error: validated.error }, 400, corsHeaders);
  }

  const userLimit = await checkRateLimit(
    env.DB,
    `webdl:usr:${ipHash}:${validated.data.usernameNorm}`,
    15,
    900
  );
  if (!userLimit.allowed) {
    return jsonResponse({ error: 'Terlalu banyak percobaan untuk username ini. Coba lagi nanti.' }, 429, corsHeaders);
  }

  const remoteIp = request.headers.get('CF-Connecting-IP') || '';
  const tsOk = await verifyTurnstileIfConfigured(env, validated.data.turnstileToken, remoteIp);
  if (!tsOk) {
    return jsonResponse({ error: 'Verifikasi anti-bot Turnstile gagal. Muat ulang halaman.' }, 403, corsHeaders);
  }

  // Verify username + active non-expired License Key WITHOUT locking/binding a device
  const keyHash = await hashLicenseKey(validated.data.normalizedKey, env.LICENSE_PEPPER);
  const license = await env.DB
    .prepare(
      'SELECT id, username, username_norm, status, expires_at FROM licenses WHERE key_hash = ?'
    )
    .bind(keyHash)
    .first();

  if (!license || !constantTimeEqual(license.username_norm, validated.data.usernameNorm)) {
    return jsonResponse({ error: 'Username atau License Key tidak valid.' }, 401, corsHeaders);
  }

  if (license.status !== 'active') {
    return jsonResponse(
      { error: 'License Key Anda telah dicabut. Hubungi admin untuk key baru.' },
      403,
      corsHeaders
    );
  }

  if (license.expires_at && Number(license.expires_at) < Date.now()) {
    return jsonResponse({ error: 'License Key Anda telah kedaluwarsa.' }, 403, corsHeaders);
  }

  const release = await env.DB
    .prepare('SELECT asset_filename FROM app_releases WHERE platform = ?')
    .bind(validated.data.platform)
    .first();
  if (!release) {
    return jsonResponse({ error: 'File rilis belum tersedia' }, 404, corsHeaders);
  }

  await logAudit(env.DB, {
    eventType: 'WEB_DOWNLOAD_TICKET',
    username: license.username,
    licenseId: license.id,
    ipHash,
    detail: `platform=${validated.data.platform}`
  });

  const ttlSec = Math.max(30, Math.min(300, Number(env.DOWNLOAD_TICKET_TTL_SEC || '120')));
  const ticket = await signJwt(
    {
      typ: 'download',
      plt: validated.data.platform,
      iph: ipHash,
      lic: license.id,
      jti: generateId('wdl')
    },
    env.JWT_SECRET,
    ttlSec
  );

  return jsonResponse(
    {
      filename: release.asset_filename,
      downloadUrl: `${url.origin}/api/download/${validated.data.platform}?ticket=${encodeURIComponent(ticket)}`
    },
    200,
    corsHeaders
  );
}

async function handlePrivateDownload(request, env, platform, url) {
  if (platform !== 'desktop' && platform !== 'mobile') {
    return new Response('Platform tidak valid', { status: 400 });
  }
  const ticket = url.searchParams.get('ticket') || '';
  const payload = await verifyJwt(ticket, env.JWT_SECRET, 'download');
  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);

  if (!payload || payload.plt !== platform || !constantTimeEqual(payload.iph, ipHash)) {
    return new Response('Tiket unduhan tidak valid, kedaluwarsa, atau berasal dari jaringan berbeda.', { status: 403 });
  }

  const release = await env.DB
    .prepare('SELECT * FROM app_releases WHERE platform = ?')
    .bind(platform)
    .first();
  if (!release) {
    return new Response('Rilis tidak ditemukan', { status: 404 });
  }

  const contentType = platform === 'mobile'
    ? 'application/vnd.android.package-archive'
    : 'application/octet-stream';

  // Option 1: Private Cloudflare R2 Bucket
  if (env.RELEASES_BUCKET && release.r2_key) {
    const obj = await env.RELEASES_BUCKET.get(release.r2_key);
    if (obj) {
      return new Response(obj.body, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(obj.size),
          'Content-Disposition': `attachment; filename="${release.asset_filename}"`,
          'Cache-Control': 'no-store'
        }
      });
    }
  }

  // Option 2: Private GitHub Repository Release Proxy (Free, no credit card needed)
  if (env.GITHUB_TOKEN && env.GITHUB_REPO && release.github_tag) {
    const ghHeaders = {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      'User-Agent': 'KEIOL-Private-Release-Proxy',
      Accept: 'application/vnd.github+json'
    };
    const relRes = await fetch(
      `https://api.github.com/repos/${env.GITHUB_REPO}/releases/tags/${encodeURIComponent(release.github_tag)}`,
      { headers: ghHeaders }
    );
    if (relRes.ok) {
      const relJson = await relRes.json();
      const assets = Array.isArray(relJson.assets) ? relJson.assets : [];
      const ext = platform === 'mobile' ? '.apk' : '.exe';
      const targetAsset =
        assets.find((a) => a.name === release.asset_filename) ||
        assets.find((a) => typeof a.name === 'string' && a.name.toLowerCase().endsWith(ext));

      if (targetAsset && targetAsset.url) {
        const assetRes = await fetch(targetAsset.url, {
          headers: {
            Authorization: `Bearer ${env.GITHUB_TOKEN}`,
            'User-Agent': 'KEIOL-Private-Release-Proxy',
            Accept: 'application/octet-stream'
          },
          redirect: 'manual'
        });

        let finalRes = assetRes;
        if ([301, 302, 303, 307, 308].includes(assetRes.status)) {
          const loc = assetRes.headers.get('location');
          if (loc) {
            // Follow signed blob redirect WITHOUT Authorization header
            finalRes = await fetch(loc, { redirect: 'follow' });
          }
        }

        if (finalRes.ok && finalRes.body) {
          const respHeaders = new Headers({
            'Content-Type': contentType,
            'Content-Disposition': `attachment; filename="${release.asset_filename}"`,
            'Cache-Control': 'no-store'
          });
          const cl = finalRes.headers.get('content-length');
          if (cl) respHeaders.set('Content-Length', cl);
          return new Response(finalRes.body, { status: 200, headers: respHeaders });
        }
      }
    }
  }

  return new Response('Paket rilis privat belum diunggah ke R2 atau Private GitHub Release.', { status: 404 });
}

async function handleAdminRoutes(request, env, url, corsHeaders) {
  const path = url.pathname;
  const ipHash = await hashClientIp(request, env.LICENSE_PEPPER);

  if (path === '/api/admin/login' && request.method === 'POST') {
    const limit = await checkRateLimit(env.DB, `adm:ip:${ipHash}`, 8, 900);
    if (!limit.allowed) {
      return jsonResponse({ error: 'Terlalu banyak percobaan login admin.' }, 429, corsHeaders);
    }

    const parsed = await readStrictJsonBody(request, 2048);
    if (parsed.error) return jsonResponse({ error: parsed.error }, 400, corsHeaders);
    const password = String(parsed.data.password || '');
    if (!password || !env.ADMIN_PASSWORD_HASH) {
      return jsonResponse({ error: 'Kredensial admin tidak valid' }, 401, corsHeaders);
    }
    const candidateHash = await sha256Hex(password);
    if (!constantTimeEqual(candidateHash, env.ADMIN_PASSWORD_HASH.trim().toLowerCase())) {
      await logAudit(env.DB, { eventType: 'ADMIN_LOGIN_FAILED', ipHash, detail: 'Invalid admin password' });
      return jsonResponse({ error: 'Password admin salah' }, 401, corsHeaders);
    }

    const adminToken = await signJwt({ typ: 'admin', role: 'admin' }, env.JWT_SECRET, ADMIN_SESSION_TTL_SEC);
    const secureFlag = url.protocol === 'https:' ? '; Secure' : '';
    return jsonResponse(
      { ok: true },
      200,
      {
        ...corsHeaders,
        'Set-Cookie': `keiol_admin_session=${encodeURIComponent(adminToken)}; Path=/; HttpOnly; SameSite=Strict${secureFlag}; Max-Age=${ADMIN_SESSION_TTL_SEC}`
      }
    );
  }

  if (path === '/api/admin/logout' && request.method === 'POST') {
    return jsonResponse(
      { ok: true },
      200,
      {
        ...corsHeaders,
        'Set-Cookie': 'keiol_admin_session=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0'
      }
    );
  }

  const authorized = await requireAdminAuth(request, env);
  if (!authorized) {
    return jsonResponse({ error: 'Unauthorized' }, 401, corsHeaders);
  }

  if (path === '/api/admin/licenses' && request.method === 'GET') {
    const q = String(url.searchParams.get('q') || '').trim().toLowerCase();
    const status = String(url.searchParams.get('status') || 'all').toLowerCase();
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') || '50')));

    const clauses = [];
    const binds = [];
    if (q) {
      clauses.push('username_norm LIKE ?');
      binds.push(`%${q}%`);
    }
    if (status === 'active' || status === 'revoked') {
      clauses.push('status = ?');
      binds.push(status);
    }
    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const sql = `SELECT id, username, key_hint, status, max_devices, bound_device_id, bound_device_name, bound_platform, bound_app_version, note, created_at, activated_at, last_seen_at, expires_at, revoked_at FROM licenses ${whereSql} ORDER BY created_at DESC LIMIT ?`;
    binds.push(limit);

    const rows = await env.DB.prepare(sql).bind(...binds).all();
    return jsonResponse({ licenses: rows?.results || [] }, 200, corsHeaders);
  }

  if (path === '/api/admin/licenses' && request.method === 'POST') {
    const parsed = await readStrictJsonBody(request, 4096);
    if (parsed.error) return jsonResponse({ error: parsed.error }, 400, corsHeaders);
    const validated = validateCreateLicensePayload(parsed.data);
    if (validated.error) return jsonResponse({ error: validated.error }, 400, corsHeaders);

    const { username, usernameNorm, note, expiresAt, revokePrevious } = validated.data;
    const now = Date.now();

    if (revokePrevious) {
      await env.DB
        .prepare(
          "UPDATE licenses SET status = 'revoked', revoked_at = ?, revoke_reason = 'Diganti dengan key baru' " +
          "WHERE username_norm = ? AND status = 'active'"
        )
        .bind(now, usernameNorm)
        .run();
    }

    const rawKey = generateLicenseKey();
    const keyHash = await hashLicenseKey(rawKey, env.LICENSE_PEPPER);
    const keyHint = buildKeyHint(rawKey);
    const id = generateId('lic');

    await env.DB
      .prepare(
        'INSERT INTO licenses (id, username, username_norm, key_hash, key_hint, status, max_devices, note, created_at, expires_at) ' +
        "VALUES (?, ?, ?, ?, ?, 'active', 1, ?, ?, ?)"
      )
      .bind(id, username, usernameNorm, keyHash, keyHint, note, now, expiresAt)
      .run();

    await logAudit(env.DB, {
      eventType: 'ADMIN_LICENSE_CREATED',
      username,
      licenseId: id,
      ipHash,
      detail: revokePrevious ? 'Created new key and revoked previous active keys' : 'Created new key'
    });

    return jsonResponse(
      {
        licenseKey: rawKey,
        license: {
          id,
          username,
          key_hint: keyHint,
          status: 'active',
          created_at: now,
          expires_at: expiresAt
        }
      },
      201,
      corsHeaders
    );
  }

  const actionMatch = path.match(/^\/api\/admin\/licenses\/([a-zA-Z0-9_-]+)(?:\/(revoke|reset-device))?$/);
  if (actionMatch) {
    const licenseId = actionMatch[1];
    const action = actionMatch[2] || '';

    if (request.method === 'POST' && action === 'revoke') {
      const now = Date.now();
      const res = await env.DB
        .prepare("UPDATE licenses SET status = 'revoked', revoked_at = ?, revoke_reason = 'Dicabut oleh admin' WHERE id = ?")
        .bind(now, licenseId)
        .run();
      if ((res?.meta?.changes ?? 0) === 0) return jsonResponse({ error: 'Lisensi tidak ditemukan' }, 404, corsHeaders);
      await logAudit(env.DB, { eventType: 'ADMIN_LICENSE_REVOKED', licenseId, ipHash, detail: 'Manual revoke' });
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    if (request.method === 'POST' && action === 'reset-device') {
      const res = await env.DB
        .prepare(
          'UPDATE licenses SET bound_device_id = NULL, bound_device_pubkey = NULL, bound_device_name = NULL, bound_platform = NULL, bound_app_version = NULL WHERE id = ? AND status = \'active\''
        )
        .bind(licenseId)
        .run();
      if ((res?.meta?.changes ?? 0) === 0) return jsonResponse({ error: 'Lisensi aktif tidak ditemukan' }, 404, corsHeaders);
      await logAudit(env.DB, { eventType: 'ADMIN_DEVICE_RESET', licenseId, ipHash, detail: 'Device binding cleared' });
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }

    if (request.method === 'DELETE' && !action) {
      const res = await env.DB.prepare('DELETE FROM licenses WHERE id = ?').bind(licenseId).run();
      if ((res?.meta?.changes ?? 0) === 0) return jsonResponse({ error: 'Lisensi tidak ditemukan' }, 404, corsHeaders);
      await logAudit(env.DB, { eventType: 'ADMIN_LICENSE_DELETED', licenseId, ipHash, detail: 'Hard deleted' });
      return jsonResponse({ ok: true }, 200, corsHeaders);
    }
  }

  if (path === '/api/admin/releases' && request.method === 'GET') {
    const rows = await env.DB.prepare('SELECT * FROM app_releases ORDER BY platform ASC').all();
    return jsonResponse({ releases: rows?.results || [] }, 200, corsHeaders);
  }

  const relMatch = path.match(/^\/api\/admin\/releases\/(desktop|mobile)$/);
  if (relMatch && request.method === 'PUT') {
    const platform = relMatch[1];
    const parsed = await readStrictJsonBody(request, 8192);
    if (parsed.error) return jsonResponse({ error: parsed.error }, 400, corsHeaders);
    const validated = validateReleaseUpdatePayload(parsed.data);
    if (validated.error) return jsonResponse({ error: validated.error }, 400, corsHeaders);
    const d = validated.data;

    await env.DB
      .prepare(
        'INSERT INTO app_releases (platform, version, min_supported_version, force_update, force_update_message, changelog, release_date, asset_filename, r2_key, github_tag, updated_at) ' +
        'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ' +
        'ON CONFLICT(platform) DO UPDATE SET ' +
        'version = excluded.version, min_supported_version = excluded.min_supported_version, ' +
        'force_update = excluded.force_update, force_update_message = excluded.force_update_message, ' +
        'changelog = excluded.changelog, release_date = excluded.release_date, ' +
        'asset_filename = excluded.asset_filename, r2_key = excluded.r2_key, ' +
        'github_tag = excluded.github_tag, updated_at = excluded.updated_at'
      )
      .bind(
        platform,
        d.version,
        d.minSupportedVersion,
        d.forceUpdate,
        d.forceUpdateMessage,
        d.changelog,
        d.releaseDate,
        d.assetFilename,
        d.r2Key,
        d.githubTag,
        Date.now()
      )
      .run();

    await logAudit(env.DB, {
      eventType: 'ADMIN_RELEASE_UPDATED',
      ipHash,
      detail: `${platform} -> v${d.version}`
    });
    return jsonResponse({ ok: true }, 200, corsHeaders);
  }

  if (path === '/api/admin/audit' && request.method === 'GET') {
    const rows = await env.DB
      .prepare('SELECT id, event_type, username, license_id, device_id, detail, created_at FROM audit_logs ORDER BY created_at DESC LIMIT 80')
      .all();
    return jsonResponse({ logs: rows?.results || [] }, 200, corsHeaders);
  }

  return jsonResponse({ error: 'Endpoint admin tidak ditemukan' }, 404, corsHeaders);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const corsHeaders = buildCorsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    try {
      if (url.pathname === '/' && request.method === 'GET') {
        const desktopRelease = await env.DB.prepare("SELECT * FROM app_releases WHERE platform = 'desktop'").first();
        const mobileRelease = await env.DB.prepare("SELECT * FROM app_releases WHERE platform = 'mobile'").first();
        return htmlResponse(
          renderDownloadPortalHtml({
            desktopRelease,
            mobileRelease,
            turnstileSiteKey: env.TURNSTILE_SITE_KEY || ''
          }),
          200,
          corsHeaders
        );
      }

      if (url.pathname === '/admin' && request.method === 'GET') {
        return htmlResponse(renderAdminPanelHtml(), 200, corsHeaders);
      }

      if (url.pathname === '/api/health' && request.method === 'GET') {
        return jsonResponse({ ok: true, service: 'keiol-license-worker' }, 200, corsHeaders);
      }

      if (url.pathname === '/api/license/activate' && request.method === 'POST') {
        return await handleActivate(request, env, corsHeaders);
      }

      if (url.pathname === '/api/license/verify' && request.method === 'POST') {
        return await handleVerify(request, env, corsHeaders);
      }

      if (url.pathname === '/api/license/logout' && request.method === 'POST') {
        return await handleLicenseLogout(request, env, corsHeaders);
      }

      if (url.pathname === '/api/update/check' && request.method === 'GET') {
        return await handleUpdateCheck(request, env, url, corsHeaders);
      }

      if (url.pathname === '/api/update/download-ticket' && request.method === 'POST') {
        return await handleUpdateDownloadTicket(request, env, url, corsHeaders);
      }

      if (url.pathname === '/api/web/download-ticket' && request.method === 'POST') {
        return await handleWebDownloadTicket(request, env, url, corsHeaders);
      }

      const dlMatch = url.pathname.match(/^\/api\/download\/(desktop|mobile)$/);
      if (dlMatch && request.method === 'GET') {
        return await handlePrivateDownload(request, env, dlMatch[1], url);
      }

      if (url.pathname.startsWith('/api/admin/')) {
        return await handleAdminRoutes(request, env, url, corsHeaders);
      }

      if (env.ASSETS) {
        const assetRes = await env.ASSETS.fetch(request);
        if (assetRes.status !== 404) {
          return assetRes;
        }
      }

      return jsonResponse({ error: 'Endpoint tidak ditemukan' }, 404, corsHeaders);
    } catch (err) {
      // UASS API Rule 4: never expose internal errors or stack traces
      return jsonResponse({ error: 'Terjadi kesalahan internal server' }, 500, corsHeaders);
    }
  }
};
