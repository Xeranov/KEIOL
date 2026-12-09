#!/usr/bin/env node
/**
 * Prompts interactively for a KEIOL Admin Panel password, hashes it with SHA-256,
 * and uploads ADMIN_PASSWORD_HASH directly to Cloudflare Worker via wrangler secret put.
 */

import { webcrypto } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WORKER_DIR = path.resolve(__dirname, '..');
const WRANGLER_BIN = path.resolve(WORKER_DIR, 'node_modules/wrangler/bin/wrangler.js');

async function sha256Hex(text) {
  const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function main() {
  const rl = readline.createInterface({ input, output });
  try {
    const pw = (await rl.question('Masukkan Password Admin Panel baru (min 10 karakter): ')).trim();
    if (pw.length < 10) {
      throw new Error('Password terlalu pendek. Minimal 10 karakter demi keamanan.');
    }
    const hash = await sha256Hex(pw);
    const res = spawnSync(process.execPath, [WRANGLER_BIN, 'secret', 'put', 'ADMIN_PASSWORD_HASH'], {
      cwd: WORKER_DIR,
      input: `${hash}\n`,
      encoding: 'utf8'
    });
    if (res.status !== 0) {
      throw new Error(`Gagal menyimpan ADMIN_PASSWORD_HASH: ${res.stderr || res.stdout || `exit ${res.status}`}`);
    }
    console.log('[OK] ADMIN_PASSWORD_HASH tersimpan di Cloudflare. Gunakan password yang barusan Anda ketik untuk login ke /admin.');
  } finally {
    rl.close();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
