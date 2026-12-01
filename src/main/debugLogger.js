const fs = require('fs');
const path = require('path');

const SENSITIVE_KEYS = new Set([
  'password',
  'gateToken',
  'claim',
  'renewalToken',
  'verificationToken',
  'turnstileToken',
  'access_token',
  'refresh_token',
  'refresh_recovery',
  'sessionHandle'
]);

let cachedEnvDebug = null;

/**
 * Determine whether verbose API/media debug logging is enabled via CLI flag or env.
 */
function isDebugEnabled() {
  if (process.argv.includes('--keiol-debug')) return true;
  const envVal = (process.env.KEIOL_DEBUG || '').trim().toLowerCase();
  if (envVal === '1' || envVal === 'true') return true;

  if (cachedEnvDebug === null) {
    cachedEnvDebug = false;
    try {
      const envPath = path.join(process.cwd(), '.env');
      if (fs.existsSync(envPath)) {
        const raw = fs.readFileSync(envPath, 'utf8');
        const m = raw.match(/^\s*KEIOL_DEBUG\s*=\s*(.+)\s*$/m);
        if (m) {
          const val = m[1].trim().replace(/^['"]|['"]$/g, '').toLowerCase();
          cachedEnvDebug = val === '1' || val === 'true';
        }
      }
    } catch {}
  }
  return cachedEnvDebug;
}

/**
 * Redact tokens, passwords, and large catalog arrays for concise debug output.
 */
function sanitizeForDebug(value, key = '', depth = 0) {
  if (value === null || value === undefined) return value;

  if (SENSITIVE_KEYS.has(key)) {
    const str = String(value);
    return `<REDACTED:${str.length}>`;
  }

  if (key === 'url' && typeof value === 'string' && value.includes('?')) {
    const [base] = value.split('?');
    return `${base}?<REDACTED_QUERY>`;
  }

  if (Array.isArray(value)) {
    if (key === 'data' || key === 'results' || key === 'episodes' || key === 'seasons') {
      return `[Array(${value.length})]`;
    }
    if (depth >= 2) {
      return `[Array(${value.length})]`;
    }
    return value.slice(0, 5).map(item => sanitizeForDebug(item, key, depth + 1));
  }

  if (typeof value === 'object') {
    if (depth >= 4) return '[Object]';
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = sanitizeForDebug(v, k, depth + 1);
    }
    return out;
  }

  if (typeof value === 'string' && value.length > 160) {
    return `${value.slice(0, 80)}...(${value.length} chars)`;
  }

  return value;
}

function debugLog(scope, message, data = undefined) {
  if (!isDebugEnabled()) return;
  const ts = new Date().toISOString();
  if (data !== undefined) {
    const safe = sanitizeForDebug(data);
    console.log(`[DEBUG:${scope} ${ts}] ${message}`, typeof safe === 'string' ? safe : JSON.stringify(safe));
  } else {
    console.log(`[DEBUG:${scope} ${ts}] ${message}`);
  }
}

module.exports = {
  isDebugEnabled,
  sanitizeForDebug,
  debugLog
};
