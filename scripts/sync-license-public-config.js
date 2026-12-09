/**
 * Syncs ONLY public license configuration (API URL + ECDSA Public JWK) from environment / .env
 * into src/main/licensePublicConfig.json before Desktop Electron packaging.
 * Never writes any private keys, passwords, or tokens.
 */
const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const envPath = path.join(rootDir, '.env');
const outPath = path.join(rootDir, 'src/main/licensePublicConfig.json');

const dot = {};
if (fs.existsSync(envPath)) {
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const k = trimmed.slice(0, eq).trim();
    let v = trimmed.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    dot[k] = v;
  }
}

let existing = {};
if (fs.existsSync(outPath)) {
  try {
    existing = JSON.parse(fs.readFileSync(outPath, 'utf8')) || {};
  } catch (_) {}
}

const rawApiUrl = String(process.env.KEIOL_LICENSE_API_URL || dot.KEIOL_LICENSE_API_URL || '')
  .trim()
  .replace(/\/+$/, '');
const apiBaseUrl =
  rawApiUrl && !rawApiUrl.includes('your-subdomain.workers.dev')
    ? rawApiUrl
    : String(existing.apiBaseUrl || '').trim();
const rawPubJwk = process.env.KEIOL_SERVER_PUBLIC_JWK || dot.KEIOL_SERVER_PUBLIC_JWK || '';

let serverPublicJwk = existing.serverPublicJwk || null;
if (rawPubJwk) {
  try {
    const parsed = JSON.parse(rawPubJwk);
    if (parsed && parsed.kty === 'EC' && parsed.crv === 'P-256' && parsed.x && parsed.y) {
      serverPublicJwk = { kty: 'EC', crv: 'P-256', x: parsed.x, y: parsed.y, ext: true };
    }
  } catch (err) {
    console.error('Invalid KEIOL_SERVER_PUBLIC_JWK JSON:', err.message);
    process.exit(1);
  }
}

const payload = {
  apiBaseUrl,
  serverPublicJwk
};

fs.writeFileSync(outPath, JSON.stringify(payload, null, 2) + '\n', 'utf8');
console.log('[sync-license-public-config] Updated src/main/licensePublicConfig.json (apiBaseUrl=' + (payload.apiBaseUrl || '<empty>') + ')');
