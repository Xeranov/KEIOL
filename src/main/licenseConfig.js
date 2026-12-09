const fs = require('fs');
const path = require('path');

let cachedEnv = null;

function readDotEnv() {
  if (cachedEnv) return cachedEnv;
  const map = {};
  const candidates = [
    path.join(__dirname, '../../.env'),
    path.join(process.cwd(), '.env')
  ];
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath, 'utf8');
      for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx <= 0) continue;
        const k = trimmed.slice(0, eqIdx).trim();
        let v = trimmed.slice(eqIdx + 1).trim();
        if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
          v = v.slice(1, -1);
        }
        if (!(k in map)) map[k] = v;
      }
      break;
    } catch (_) {}
  }
  cachedEnv = map;
  return map;
}

function readPublicJson() {
  try {
    const p = path.join(__dirname, 'licensePublicConfig.json');
    if (fs.existsSync(p)) {
      return JSON.parse(fs.readFileSync(p, 'utf8'));
    }
  } catch (_) {}
  return {};
}

function getLicenseApiBase() {
  const dot = readDotEnv();
  const pub = readPublicJson();
  const raw = String(
    process.env.KEIOL_LICENSE_API_URL ||
    dot.KEIOL_LICENSE_API_URL ||
    pub.apiBaseUrl ||
    ''
  ).trim().replace(/\/+$/, '');

  if (!raw || raw.includes('your-subdomain.workers.dev')) {
    return '';
  }
  return raw;
}

function getPinnedServerPublicJwk() {
  const dot = readDotEnv();
  const pub = readPublicJson();
  const raw = process.env.KEIOL_SERVER_PUBLIC_JWK || dot.KEIOL_SERVER_PUBLIC_JWK || pub.serverPublicJwk || null;
  if (!raw) return null;
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      parsed &&
      parsed.kty === 'EC' &&
      parsed.crv === 'P-256' &&
      typeof parsed.x === 'string' &&
      typeof parsed.y === 'string' &&
      !parsed.x.includes('replace_with_public')
    ) {
      return parsed;
    }
  } catch (_) {}
  return null;
}

function getUpdateManifestUrl(platform = 'desktop') {
  const base = getLicenseApiBase();
  if (!base) return '';
  return `${base}/api/update/check?platform=${encodeURIComponent(platform)}`;
}

module.exports = {
  getLicenseApiBase,
  getPinnedServerPublicJwk,
  getUpdateManifestUrl
};
