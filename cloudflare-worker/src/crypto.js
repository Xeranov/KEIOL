/**
 * Cryptographic primitives for KEIOL License Worker (Web Crypto API)
 */

const KEY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 unambiguous chars
const encoder = new TextEncoder();

export function toBase64Url(bytes) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let binary = '';
  for (let i = 0; i < arr.length; i++) {
    binary += String.fromCharCode(arr[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function fromBase64Url(str) {
  const padded = String(str).replace(/-/g, '+').replace(/_/g, '/') +
    '==='.slice((String(str).length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function generateId(prefix = '') {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return prefix ? `${prefix}_${hex}` : hex;
}

/**
 * Generates a high-entropy license key: KEIOL-XXXXX-XXXXX-XXXXX-XXXXX (100 bits)
 */
export function generateLicenseKey() {
  const randomBytes = new Uint8Array(20);
  crypto.getRandomValues(randomBytes);
  let raw = '';
  for (let i = 0; i < 20; i++) {
    raw += KEY_ALPHABET[randomBytes[i] & 31];
  }
  return `KEIOL-${raw.slice(0, 5)}-${raw.slice(5, 10)}-${raw.slice(10, 15)}-${raw.slice(15, 20)}`;
}

export function normalizeLicenseKey(input) {
  const cleaned = String(input || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!cleaned.startsWith('KEIOL') || cleaned.length !== 25) {
    return null;
  }
  const body = cleaned.slice(5);
  for (const ch of body) {
    if (!KEY_ALPHABET.includes(ch)) return null;
  }
  return `KEIOL-${body.slice(0, 5)}-${body.slice(5, 10)}-${body.slice(10, 15)}-${body.slice(15, 20)}`;
}

export function buildKeyHint(normalizedKey) {
  const tail = normalizedKey.slice(-5);
  return `KEIOL-•••••-•••••-•••••-${tail}`;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(String(text)));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function hashLicenseKey(normalizedKey, pepper) {
  if (!pepper || pepper.length < 16) {
    throw new Error('LICENSE_PEPPER is not configured securely');
  }
  return sha256Hex(`${pepper}:${normalizedKey}`);
}

export function constantTimeEqual(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const len = Math.max(strA.length, strB.length);
  let diff = strA.length ^ strB.length;
  for (let i = 0; i < len; i++) {
    const ca = i < strA.length ? strA.charCodeAt(i) : 0;
    const cb = i < strB.length ? strB.charCodeAt(i) : 0;
    diff |= ca ^ cb;
  }
  return diff === 0;
}

async function importHmacKey(secret) {
  if (!secret || secret.length < 16) {
    throw new Error('JWT_SECRET is not configured securely');
  }
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signJwt(payload, secret, ttlSec) {
  const nowSec = Math.floor(Date.now() / 1000);
  const fullPayload = {
    ...payload,
    iat: nowSec,
    exp: nowSec + ttlSec
  };
  const headerB64 = toBase64Url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payloadB64 = toBase64Url(encoder.encode(JSON.stringify(fullPayload)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await importHmacKey(secret);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput));
  return `${signingInput}.${toBase64Url(sig)}`;
}

export async function verifyJwt(token, secret, expectedType = null, options = {}) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const [headerB64, payloadB64, sigB64] = parts;
    const key = await importHmacKey(secret);
    const sigBytes = fromBase64Url(sigB64);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes,
      encoder.encode(`${headerB64}.${payloadB64}`)
    );
    if (!valid) return null;

    const payloadJson = new TextDecoder().decode(fromBase64Url(payloadB64));
    const payload = JSON.parse(payloadJson);
    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload || typeof payload.exp !== 'number') {
      return null;
    }
    if (!options.allowExpired && payload.exp < nowSec) {
      return null;
    }
    if (expectedType && payload.typ !== expectedType) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

export function sanitizePublicEcJwk(rawJwk) {
  let jwk = rawJwk;
  if (typeof rawJwk === 'string') {
    jwk = JSON.parse(rawJwk);
  }
  if (!jwk || typeof jwk !== 'object' || Array.isArray(jwk)) return null;
  if (jwk.kty !== 'EC' || jwk.crv !== 'P-256') return null;
  if (typeof jwk.x !== 'string' || typeof jwk.y !== 'string') return null;
  if (jwk.d !== undefined) return null; // Never accept private keys from clients
  if (jwk.x.length < 32 || jwk.x.length > 64 || jwk.y.length < 32 || jwk.y.length > 64) return null;
  return {
    kty: 'EC',
    crv: 'P-256',
    x: jwk.x,
    y: jwk.y,
    ext: true
  };
}

export async function verifyDevicePopSignature(publicJwk, message, signatureB64Url) {
  try {
    const cleanJwk = sanitizePublicEcJwk(publicJwk);
    if (!cleanJwk || typeof signatureB64Url !== 'string') return false;
    const pubKey = await crypto.subtle.importKey(
      'jwk',
      cleanJwk,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['verify']
    );
    const sigBytes = fromBase64Url(signatureB64Url);
    return await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      pubKey,
      sigBytes,
      encoder.encode(message)
    );
  } catch {
    return false;
  }
}

export async function signServerPayload(payloadObj, serverPrivateJwkStr) {
  if (!serverPrivateJwkStr) {
    throw new Error('SERVER_SIGNING_PRIVATE_JWK is not configured');
  }
  const jwk = typeof serverPrivateJwkStr === 'string'
    ? JSON.parse(serverPrivateJwkStr)
    : serverPrivateJwkStr;

  const privKey = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  const canonical = JSON.stringify(payloadObj);
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    privKey,
    encoder.encode(canonical)
  );
  return {
    signedData: canonical,
    serverSignature: toBase64Url(sig)
  };
}

export async function hashClientIp(request, pepper) {
  const ip =
    request.headers.get('CF-Connecting-IP') ||
    request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
    'unknown';
  return (await sha256Hex(`${pepper || 'keiol-ip'}:${ip}`)).slice(0, 24);
}
