/**
 * Strict request schema validation (UASS API Rule 1: reject unknown keys & enforce bounds)
 */

import { normalizeLicenseKey, sanitizePublicEcJwk } from './crypto.js';

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const DEVICE_ID_RE = /^[a-zA-Z0-9:._-]{16,128}$/;
const NONCE_RE = /^[a-zA-Z0-9._-]{12,96}$/;
const SEMVER_RE = /^v?\d+\.\d+\.\d+(-[a-zA-Z0-9.]+)?$/;
const APP_VERSION_RE = /^v?\d+\.\d+(?:\.\d+)?(?:-[a-zA-Z0-9.]+)?$/;

function normalizeAppVersion(raw) {
  const trimmed = String(raw || '1.0.0').trim().slice(0, 32);
  if (!APP_VERSION_RE.test(trimmed)) return null;
  const cleaned = trimmed.replace(/^v/, '');
  const parts = cleaned.split('-');
  const nums = parts[0].split('.');
  if (nums.length === 2) nums.push('0');
  return parts.length > 1 ? `${nums.join('.')}-${parts.slice(1).join('-')}` : nums.join('.');
}

export async function readStrictJsonBody(request, maxBytes = 16384) {
  const contentLength = Number(request.headers.get('content-length') || '0');
  if (contentLength > maxBytes) {
    return { error: 'Payload terlalu besar' };
  }
  const text = await request.text();
  if (text.length > maxBytes) {
    return { error: 'Payload terlalu besar' };
  }
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Format JSON harus berupa objek' };
    }
    return { data: parsed };
  } catch {
    return { error: 'JSON tidak valid' };
  }
}

function rejectUnknownKeys(obj, allowedKeys) {
  const allowed = new Set(allowedKeys);
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      return `Field tidak dikenal: ${key}`;
    }
  }
  return null;
}

export function validateActivatePayload(body) {
  const unknown = rejectUnknownKeys(body, [
    'username',
    'licenseKey',
    'deviceId',
    'devicePublicKey',
    'deviceName',
    'platform',
    'appVersion',
    'nonce',
    'timestamp',
    'popSignature'
  ]);
  if (unknown) return { error: unknown };

  const username = String(body.username || '').trim();
  if (!USERNAME_RE.test(username)) {
    return { error: 'Username harus 3-32 karakter (huruf, angka, titik, garis bawah, atau strip)' };
  }

  const normalizedKey = normalizeLicenseKey(body.licenseKey);
  if (!normalizedKey) {
    return { error: 'Format License Key tidak valid (contoh: KEIOL-XXXXX-XXXXX-XXXXX-XXXXX)' };
  }

  const deviceId = String(body.deviceId || '').trim();
  if (!DEVICE_ID_RE.test(deviceId)) {
    return { error: 'Device ID tidak valid' };
  }

  const cleanPubJwk = sanitizePublicEcJwk(body.devicePublicKey);
  if (!cleanPubJwk) {
    return { error: 'Kunci publik perangkat tidak valid' };
  }

  const platform = String(body.platform || '').trim().toLowerCase();
  if (platform !== 'desktop' && platform !== 'mobile') {
    return { error: 'Platform harus desktop atau mobile' };
  }

  const deviceName = String(body.deviceName || platform).trim().slice(0, 80) || platform;
  const appVersion = normalizeAppVersion(body.appVersion);
  if (!appVersion) {
    return { error: 'Versi aplikasi tidak valid' };
  }

  const nonce = String(body.nonce || '').trim();
  if (!NONCE_RE.test(nonce)) {
    return { error: 'Nonce tidak valid' };
  }

  const timestamp = Number(body.timestamp);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
    return { error: 'Timestamp permintaan kedaluwarsa atau tidak sinkron' };
  }

  const popSignature = String(body.popSignature || '').trim();
  if (popSignature.length < 40 || popSignature.length > 256) {
    return { error: 'Tanda tangan perangkat tidak valid' };
  }

  return {
    data: {
      username,
      usernameNorm: username.toLowerCase(),
      normalizedKey,
      deviceId,
      devicePublicKeyJson: JSON.stringify(cleanPubJwk),
      devicePublicKeyObj: cleanPubJwk,
      deviceName,
      platform,
      appVersion,
      nonce,
      timestamp,
      popSignature
    }
  };
}

export function validateVerifyPayload(body) {
  const unknown = rejectUnknownKeys(body, [
    'token',
    'deviceId',
    'nonce',
    'timestamp',
    'popSignature',
    'appVersion'
  ]);
  if (unknown) return { error: unknown };

  const token = String(body.token || '').trim();
  if (token.length < 32 || token.length > 2048) {
    return { error: 'Token lisensi tidak valid' };
  }

  const deviceId = String(body.deviceId || '').trim();
  if (!DEVICE_ID_RE.test(deviceId)) {
    return { error: 'Device ID tidak valid' };
  }

  const nonce = String(body.nonce || '').trim();
  if (!NONCE_RE.test(nonce)) {
    return { error: 'Nonce tidak valid' };
  }

  const timestamp = Number(body.timestamp);
  if (!Number.isFinite(timestamp) || Math.abs(Date.now() - timestamp) > 5 * 60 * 1000) {
    return { error: 'Timestamp verifikasi tidak sinkron' };
  }

  const popSignature = String(body.popSignature || '').trim();
  if (popSignature.length < 40 || popSignature.length > 256) {
    return { error: 'Tanda tangan perangkat tidak valid' };
  }

  const appVersion = body.appVersion ? String(body.appVersion).trim().slice(0, 32) : '';

  return {
    data: { token, deviceId, nonce, timestamp, popSignature, appVersion }
  };
}

export function validateUpdateTicketPayload(body) {
  const unknown = rejectUnknownKeys(body, [
    'token',
    'deviceId',
    'platform',
    'nonce',
    'timestamp',
    'popSignature'
  ]);
  if (unknown) return { error: unknown };

  const base = validateVerifyPayload({
    token: body.token,
    deviceId: body.deviceId,
    nonce: body.nonce,
    timestamp: body.timestamp,
    popSignature: body.popSignature
  });
  if (base.error) return base;

  const platform = String(body.platform || '').trim().toLowerCase();
  if (platform !== 'desktop' && platform !== 'mobile') {
    return { error: 'Platform tidak valid' };
  }

  return {
    data: { ...base.data, platform }
  };
}

export function validateWebDownloadPayload(body) {
  const unknown = rejectUnknownKeys(body, ['platform', 'username', 'licenseKey', 'turnstileToken']);
  if (unknown) return { error: unknown };

  const platform = String(body.platform || '').trim().toLowerCase();
  if (platform !== 'desktop' && platform !== 'mobile') {
    return { error: 'Platform unduhan harus desktop atau mobile' };
  }

  const username = String(body.username || '').trim();
  if (!USERNAME_RE.test(username)) {
    return { error: 'Masukkan username yang valid (3-32 karakter)' };
  }

  const normalizedKey = normalizeLicenseKey(body.licenseKey);
  if (!normalizedKey) {
    return { error: 'Format License Key tidak valid (contoh: KEIOL-XXXXX-XXXXX-XXXXX-XXXXX)' };
  }

  const turnstileToken = String(body.turnstileToken || '').trim().slice(0, 4096);

  return {
    data: {
      platform,
      username,
      usernameNorm: username.toLowerCase(),
      normalizedKey,
      turnstileToken
    }
  };
}

export function validateCreateLicensePayload(body) {
  const unknown = rejectUnknownKeys(body, ['username', 'note', 'expiresDays', 'revokePrevious']);
  if (unknown) return { error: unknown };

  const username = String(body.username || '').trim();
  if (!USERNAME_RE.test(username)) {
    return { error: 'Username harus 3-32 karakter (huruf, angka, ., _, -)' };
  }

  const note = String(body.note || '').trim().slice(0, 200);
  let expiresAt = null;
  if (body.expiresDays !== undefined && body.expiresDays !== null && body.expiresDays !== '') {
    const days = Number(body.expiresDays);
    if (!Number.isFinite(days) || days < 1 || days > 3650) {
      return { error: 'Masa berlaku harus antara 1 sampai 3650 hari' };
    }
    expiresAt = Date.now() + Math.round(days) * 86400 * 1000;
  }

  return {
    data: {
      username,
      usernameNorm: username.toLowerCase(),
      note,
      expiresAt,
      revokePrevious: Boolean(body.revokePrevious)
    }
  };
}

export function validateReleaseUpdatePayload(body) {
  const unknown = rejectUnknownKeys(body, [
    'version',
    'minSupportedVersion',
    'forceUpdate',
    'forceUpdateMessage',
    'changelog',
    'releaseDate',
    'assetFilename',
    'r2Key',
    'githubTag'
  ]);
  if (unknown) return { error: unknown };

  const version = String(body.version || '').trim();
  const minSupportedVersion = String(body.minSupportedVersion || '').trim();
  if (!SEMVER_RE.test(version) || !SEMVER_RE.test(minSupportedVersion)) {
    return { error: 'Format versi semver tidak valid (contoh: 2.4.0)' };
  }

  const assetFilename = String(body.assetFilename || '').trim();
  if (!/^[a-zA-Z0-9._-]{4,120}$/.test(assetFilename)) {
    return { error: 'Nama file asset tidak valid' };
  }

  return {
    data: {
      version: version.replace(/^v/, ''),
      minSupportedVersion: minSupportedVersion.replace(/^v/, ''),
      forceUpdate: body.forceUpdate ? 1 : 0,
      forceUpdateMessage: String(body.forceUpdateMessage || '').trim().slice(0, 500),
      changelog: String(body.changelog || '').trim().slice(0, 4000),
      releaseDate: String(body.releaseDate || new Date().toISOString().slice(0, 10)).trim().slice(0, 32),
      assetFilename,
      r2Key: String(body.r2Key || '').trim().slice(0, 200),
      githubTag: String(body.githubTag || '').trim().slice(0, 64)
    }
  };
}
