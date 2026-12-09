#!/usr/bin/env node
/**
 * Generates and uploads KEIOL server-only machine secrets directly to Cloudflare Worker
 * without printing secret values to stdout, then updates ONLY public keys in ../.env
 * and syncs src/main/licensePublicConfig.json.
 */

import { webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_DIR = path.resolve(__dirname, '..');
const ROOT_DIR = path.resolve(WORKER_DIR, '..');
const WRANGLER_BIN = path.resolve(WORKER_DIR, 'node_modules/wrangler/bin/wrangler.js');
const ENV_PATH = path.resolve(ROOT_DIR, '.env');
const SYNC_SCRIPT = path.resolve(ROOT_DIR, 'scripts/sync-license-public-config.js');

function randomHex(bytes = 32) {
  const buf = new Uint8Array(bytes);
  webcrypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function putSecret(name, value) {
  const res = spawnSync(process.execPath, [WRANGLER_BIN, 'secret', 'put', name], {
    cwd: WORKER_DIR,
    input: `${value}\n`,
    encoding: 'utf8'
  });
  if (res.status !== 0) {
    throw new Error(`Gagal menyimpan secret ${name}: ${res.stderr || res.stdout || `exit ${res.status}`}`);
  }
}

function upsertEnvKeys(filePath, updates) {
  const raw = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : '';
  const lines = raw.split(/\r?\n/);
  const seen = new Set();
  const nextLines = lines.map((line) => {
    const m = line.match(/^\s*([A-Za-z0-9_]+)\s*=/);
    if (m && Object.prototype.hasOwnProperty.call(updates, m[1])) {
      seen.add(m[1]);
      return `${m[1]}=${updates[m[1]]}`;
    }
    return line;
  });

  for (const [key, val] of Object.entries(updates)) {
    if (!seen.has(key)) {
      if (nextLines.length > 0 && nextLines[nextLines.length - 1] !== '') {
        nextLines.push('');
      }
      nextLines.push(`${key}=${val}`);
    }
  }

  fs.writeFileSync(filePath, nextLines.join('\n').replace(/\n*$/, '\n'), 'utf8');
}

async function main() {
  if (!fs.existsSync(WRANGLER_BIN)) {
    throw new Error('Wrangler CLI tidak ditemukan. Jalankan npm install di cloudflare-worker/');
  }

  const licensePepper = randomHex(32);
  const jwtSecret = randomHex(32);
  const keyPair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const privateJwk = await webcrypto.subtle.exportKey('jwk', keyPair.privateKey);
  const publicJwk = await webcrypto.subtle.exportKey('jwk', keyPair.publicKey);
  const cleanPublicJwkJson = JSON.stringify({
    kty: publicJwk.kty,
    crv: publicJwk.crv,
    x: publicJwk.x,
    y: publicJwk.y,
    ext: true
  });

  putSecret('LICENSE_PEPPER', licensePepper);
  putSecret('JWT_SECRET', jwtSecret);
  putSecret('SERVER_SIGNING_PRIVATE_JWK', JSON.stringify(privateJwk));

  upsertEnvKeys(ENV_PATH, {
    KEIOL_LICENSE_API_URL: 'https://keiol.xeranov.com',
    VITE_KEIOL_API_URL: 'https://keiol.xeranov.com',
    KEIOL_SERVER_PUBLIC_JWK: cleanPublicJwkJson,
    VITE_KEIOL_SERVER_PUBLIC_JWK: cleanPublicJwkJson
  });

  const syncRes = spawnSync(process.execPath, [SYNC_SCRIPT], {
    cwd: ROOT_DIR,
    encoding: 'utf8'
  });
  if (syncRes.status !== 0) {
    throw new Error(`Gagal sinkronisasi public config: ${syncRes.stderr || syncRes.stdout}`);
  }

  console.log('[OK] LICENSE_PEPPER, JWT_SECRET, dan SERVER_SIGNING_PRIVATE_JWK berhasil di-upload ke Cloudflare.');
  console.log('[OK] Public key & API URL diperbarui di .env dan disinkronkan ke src/main/licensePublicConfig.json.');
  console.log(syncRes.stdout.trim());
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
