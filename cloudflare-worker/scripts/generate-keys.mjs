#!/usr/bin/env node
/**
 * Generates cryptographic secrets for KEIOL Cloudflare Worker deployment:
 * - LICENSE_PEPPER (256-bit random hex)
 * - JWT_SECRET (256-bit random hex)
 * - ADMIN_PASSWORD_HASH (SHA-256 of admin password entered/generated)
 * - SERVER_SIGNING_PRIVATE_JWK (ECDSA P-256) + SERVER_SIGNING_PUBLIC_JWK (to pin in apps)
 *
 * Run: node ./scripts/generate-keys.mjs [optional-admin-password]
 */

import { webcrypto } from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const subtle = webcrypto.subtle;

function randomHex(bytes = 32) {
  const buf = new Uint8Array(bytes);
  webcrypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const digest = await subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

async function main() {
  let adminPassword = process.argv[2] || '';
  if (!adminPassword) {
    const rl = readline.createInterface({ input, output });
    const entered = await rl.question('Masukkan Password Admin Panel (kosongkan untuk generate acak): ');
    rl.close();
    adminPassword = entered.trim() || `KEIOL-ADM-${randomHex(12)}`;
  }

  const licensePepper = randomHex(32);
  const jwtSecret = randomHex(32);
  const adminPasswordHash = await sha256Hex(adminPassword);

  const keyPair = await subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const privateJwk = await subtle.exportKey('jwk', keyPair.privateKey);
  const publicJwk = await subtle.exportKey('jwk', keyPair.publicKey);

  console.log('\n==============================================================');
  console.log('KEIOL CRYPTOGRAPHIC SETUP SECRETS (SIMPAN DENGAN AMAN!)');
  console.log('==============================================================\n');
  console.log('1) Jalankan perintah ini di folder cloudflare-worker/ untuk menyimpan secrets ke Cloudflare:\n');
  console.log(`ADMIN PASSWORD (untuk login ke /admin): ${adminPassword}\n`);
  console.log(`LICENSE_PEPPER:\n${licensePepper}\n`);
  console.log(`JWT_SECRET:\n${jwtSecret}\n`);
  console.log(`ADMIN_PASSWORD_HASH:\n${adminPasswordHash}\n`);
  console.log(`SERVER_SIGNING_PRIVATE_JWK:\n${JSON.stringify(privateJwk)}\n`);
  console.log('--------------------------------------------------------------');
  console.log('2) Pasang PUBLIC KEY berikut ke .env / build config Desktop & Mobile:');
  console.log('   (Aman untuk berada di kode aplikasi client - hanya untuk verifikasi signature server)\n');
  console.log(`KEIOL_SERVER_PUBLIC_JWK=${JSON.stringify(publicJwk)}`);
  console.log(`VITE_KEIOL_SERVER_PUBLIC_JWK=${JSON.stringify(publicJwk)}`);
  console.log('\n==============================================================\n');
}

main().catch((err) => {
  console.error('Failed to generate keys:', err);
  process.exit(1);
});
