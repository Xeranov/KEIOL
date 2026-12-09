/**
 * KEIOL Mobile License & Update Endpoint Configuration
 * Configured via Vite environment variables (.env -> VITE_KEIOL_API_URL, VITE_KEIOL_SERVER_PUBLIC_JWK)
 * with safe fallback to the synced public configuration (apiBaseUrl + ECDSA P-256 public verification key).
 */

import syncedPublicConfig from '../../../src/main/licensePublicConfig.json';
import appVersionMeta from '../../../version.json';

const metaEnv: Record<string, string | undefined> = ((import.meta as any)?.env) || {};

export function getLicenseApiBase(): string {
  const raw = String(metaEnv.VITE_KEIOL_API_URL || '').trim().replace(/\/+$/, '');
  if (raw && !raw.includes('your-subdomain.workers.dev')) {
    return raw;
  }
  const fallback = String((syncedPublicConfig as any)?.apiBaseUrl || '').trim().replace(/\/+$/, '');
  if (fallback && !fallback.includes('your-subdomain.workers.dev')) {
    return fallback;
  }
  return '';
}

export function getPinnedServerPublicJwk(): JsonWebKey | null {
  const raw = String(metaEnv.VITE_KEIOL_SERVER_PUBLIC_JWK || '').trim();
  if (raw && !raw.includes('replace_with_public')) {
    try {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.kty === 'EC' && parsed.crv === 'P-256' && parsed.x && parsed.y) {
        return parsed;
      }
    } catch (_) {}
  }
  const fb = (syncedPublicConfig as any)?.serverPublicJwk;
  if (fb && fb.kty === 'EC' && fb.crv === 'P-256' && fb.x && fb.y) {
    return fb as JsonWebKey;
  }
  return null;
}

export const MOBILE_FALLBACK_VERSION = String((appVersionMeta as any)?.mobileVersion || '1.1.1');
