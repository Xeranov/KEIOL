import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { webcrypto } from 'node:crypto';
import worker from '../src/index.js';
import { fromBase64Url, sanitizePublicEcJwk, signJwt, toBase64Url } from '../src/crypto.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaSql = fs.readFileSync(path.join(__dirname, '../schema.sql'), 'utf8');

function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schemaSql);
  return {
    prepare(sql) {
      let params = [];
      return {
        bind(...args) {
          params = args;
          return this;
        },
        async first() {
          const stmt = sqlite.prepare(sql);
          return stmt.get(...params) || null;
        },
        async all() {
          const stmt = sqlite.prepare(sql);
          return { results: stmt.all(...params) };
        },
        async run() {
          const stmt = sqlite.prepare(sql);
          const info = stmt.run(...params);
          return { meta: { changes: Number(info.changes || 0) } };
        }
      };
    }
  };
}

async function createTestEnv() {
  const serverKeyPair = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const serverPrivateJwk = await webcrypto.subtle.exportKey('jwk', serverKeyPair.privateKey);
  const serverPublicJwk = await webcrypto.subtle.exportKey('jwk', serverKeyPair.publicKey);
  const adminPw = 'AdminTestPass#2026';
  const digest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(adminPw));
  const adminHash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');

  const mockR2Store = new Map([
    ['mobile/KEIOL-Mobile-1.0.0.apk', new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4])]
  ]);

  return {
    adminPw,
    serverPublicJwk,
    env: {
      DB: createMockD1(),
      LICENSE_PEPPER: '0123456789abcdef0123456789abcdef',
      JWT_SECRET: 'fedcba9876543210fedcba9876543210',
      ADMIN_PASSWORD_HASH: adminHash,
      SERVER_SIGNING_PRIVATE_JWK: JSON.stringify(serverPrivateJwk),
      ALLOWED_WEB_ORIGINS: 'https://keiol-web.example.com',
      WEB_DOWNLOAD_URL: 'https://keiol-web.example.com/',
      DOWNLOAD_TICKET_TTL_SEC: '120',
      RELEASES_BUCKET: {
        async get(key) {
          const buf = mockR2Store.get(key);
          if (!buf) return null;
          return { body: buf, size: buf.byteLength };
        }
      }
    }
  };
}

async function createDeviceIdentity(deviceId) {
  const kp = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const pubJwk = await webcrypto.subtle.exportKey('jwk', kp.publicKey);
  return {
    deviceId,
    pubJwk,
    async sign(msg) {
      const sig = await webcrypto.subtle.sign(
        { name: 'ECDSA', hash: 'SHA-256' },
        kp.privateKey,
        new TextEncoder().encode(msg)
      );
      return toBase64Url(sig);
    }
  };
}

async function verifyServerResponseSignature(pubJwk, signedData, serverSignature) {
  const pubKey = await webcrypto.subtle.importKey(
    'jwk',
    pubJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify']
  );
  return webcrypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    pubKey,
    fromBase64Url(serverSignature),
    new TextEncoder().encode(signedData)
  );
}

test('Full KEIOL License lifecycle: admin generate, 1-device lock, anti-cloning, revoke & web private download', async () => {
  const { env, adminPw, serverPublicJwk } = await createTestEnv();

  // 1. Admin login
  const loginRes = await worker.fetch(
    new Request('https://worker.example.com/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '1.1.1.1' },
      body: JSON.stringify({ password: adminPw })
    }),
    env
  );
  assert.equal(loginRes.status, 200);
  const setCookie = loginRes.headers.get('Set-Cookie') || '';
  assert.ok(setCookie.includes('keiol_admin_session='), 'Admin cookie must be set');
  const cookiePair = setCookie.split(';')[0];

  // 2. Admin generates key for username "budi_01"
  const genRes = await worker.fetch(
    new Request('https://worker.example.com/api/admin/licenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair, 'CF-Connecting-IP': '1.1.1.1' },
      body: JSON.stringify({ username: 'budi_01', note: 'HP Android', revokePrevious: true })
    }),
    env
  );
  assert.equal(genRes.status, 201);
  const genData = await genRes.json();
  assert.match(genData.licenseKey, /^KEIOL-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/);
  assert.equal(genData.license.username, 'budi_01');

  // 3. Device 1 activates key with PoP signature
  const dev1 = await createDeviceIdentity('android_device_hash_1111111111111111');
  const nonce1 = 'nonce_dev1_abcdef123456';
  const ts1 = Date.now();
  const pop1 = await dev1.sign(`keiol-activate:${nonce1}:${ts1}:budi_01:${dev1.deviceId}`);

  const act1Res = await worker.fetch(
    new Request('https://worker.example.com/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '2.2.2.2' },
      body: JSON.stringify({
        username: 'budi_01',
        licenseKey: genData.licenseKey,
        deviceId: dev1.deviceId,
        devicePublicKey: dev1.pubJwk,
        deviceName: 'Poco F5',
        platform: 'mobile',
        appVersion: '1.0',
        nonce: nonce1,
        timestamp: ts1,
        popSignature: pop1
      })
    }),
    env
  );
  assert.equal(act1Res.status, 200);
  const act1 = await act1Res.json();
  assert.equal(act1.valid, true);
  assert.ok(act1.licenseToken);
  assert.equal(await verifyServerResponseSignature(serverPublicJwk, act1.signedData, act1.serverSignature), true);

  // 4. Device 2 tries to reuse the SAME key -> MUST BE REJECTED (max 1 device!)
  const dev2 = await createDeviceIdentity('desktop_device_hash_2222222222222222');
  const nonce2 = 'nonce_dev2_abcdef123456';
  const ts2 = Date.now();
  const pop2 = await dev2.sign(`keiol-activate:${nonce2}:${ts2}:budi_01:${dev2.deviceId}`);

  const act2Res = await worker.fetch(
    new Request('https://worker.example.com/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '3.3.3.3' },
      body: JSON.stringify({
        username: 'budi_01',
        licenseKey: genData.licenseKey,
        deviceId: dev2.deviceId,
        devicePublicKey: dev2.pubJwk,
        deviceName: 'Windows PC',
        platform: 'desktop',
        appVersion: '2.4.0',
        nonce: nonce2,
        timestamp: ts2,
        popSignature: pop2
      })
    }),
    env
  );
  assert.equal(act2Res.status, 403);
  const act2 = await act2Res.json();
  assert.equal(act2.code, 'DEVICE_LIMIT_REACHED');

  // 5. Attacker spoofs Device 1's deviceId with a different keypair -> MUST BE REJECTED!
  const spoofDev = await createDeviceIdentity(dev1.deviceId);
  const nonceSpoof = 'nonce_spoof_abcdef123456';
  const tsSpoof = Date.now();
  const popSpoof = await spoofDev.sign(`keiol-activate:${nonceSpoof}:${tsSpoof}:budi_01:${spoofDev.deviceId}`);
  const spoofRes = await worker.fetch(
    new Request('https://worker.example.com/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '4.4.4.4' },
      body: JSON.stringify({
        username: 'budi_01',
        licenseKey: genData.licenseKey,
        deviceId: spoofDev.deviceId,
        devicePublicKey: spoofDev.pubJwk,
        deviceName: 'Spoof PC',
        platform: 'desktop',
        appVersion: '2.4.0',
        nonce: nonceSpoof,
        timestamp: tsSpoof,
        popSignature: popSpoof
      })
    }),
    env
  );
  assert.equal(spoofRes.status, 403);

  // 6. Device 1 periodic /verify works and returns new signed payload
  const nonceVer = 'nonce_verify_1234567890';
  const tsVer = Date.now();
  const popVer = await dev1.sign(`keiol-verify:${nonceVer}:${tsVer}:${dev1.deviceId}:${act1.licenseToken}`);
  const verRes = await worker.fetch(
    new Request('https://worker.example.com/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '2.2.2.2' },
      body: JSON.stringify({
        token: act1.licenseToken,
        deviceId: dev1.deviceId,
        nonce: nonceVer,
        timestamp: tsVer,
        popSignature: popVer,
        appVersion: '1.0.0'
      })
    }),
    env
  );
  assert.equal(verRes.status, 200);
  const verData = await verRes.json();
  assert.equal(verData.valid, true);
  assert.equal(await verifyServerResponseSignature(serverPublicJwk, verData.signedData, verData.serverSignature), true);

  // 6b. Expired license JWT still silently refreshes on /verify when PoP signature & active DB binding match
  const cleanPubJwk = sanitizePublicEcJwk(dev1.pubJwk);
  const pubThumbDigest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(cleanPubJwk)));
  const pubThumb = Array.from(new Uint8Array(pubThumbDigest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  const expiredToken = await signJwt(
    { typ: 'license', sub: 'budi_01', lid: genData.license.id, did: dev1.deviceId, dpk: pubThumb },
    env.JWT_SECRET,
    -3600
  );
  const nonceExp = 'nonce_expired_refresh_123';
  const tsExp = Date.now();
  const popExp = await dev1.sign(`keiol-verify:${nonceExp}:${tsExp}:${dev1.deviceId}:${expiredToken}`);
  const expVerRes = await worker.fetch(
    new Request('https://worker.example.com/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '2.2.2.2' },
      body: JSON.stringify({
        token: expiredToken,
        deviceId: dev1.deviceId,
        nonce: nonceExp,
        timestamp: tsExp,
        popSignature: popExp,
        appVersion: '1.1.2'
      })
    }),
    env
  );
  assert.equal(expVerRes.status, 200);
  const expVerData = await expVerRes.json();
  assert.equal(expVerData.valid, true);
  assert.ok(expVerData.licenseToken);

  // 7. Admin issues new key for "budi_01" with revokePrevious: true -> Device 1 is IMMEDIATELY locked out!
  const gen2Res = await worker.fetch(
    new Request('https://worker.example.com/api/admin/licenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookiePair, 'CF-Connecting-IP': '1.1.1.1' },
      body: JSON.stringify({ username: 'budi_01', note: 'Ganti HP Baru', revokePrevious: true })
    }),
    env
  );
  assert.equal(gen2Res.status, 201);
  const gen2Data = await gen2Res.json();
  assert.match(gen2Data.licenseKey, /^KEIOL-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/);

  const nonceVer2 = 'nonce_verify_after_revoke';
  const tsVer2 = Date.now();
  const popVer2 = await dev1.sign(`keiol-verify:${nonceVer2}:${tsVer2}:${dev1.deviceId}:${verData.licenseToken}`);
  const kickedRes = await worker.fetch(
    new Request('https://worker.example.com/api/license/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '2.2.2.2' },
      body: JSON.stringify({
        token: verData.licenseToken,
        deviceId: dev1.deviceId,
        nonce: nonceVer2,
        timestamp: tsVer2,
        popSignature: popVer2
      })
    }),
    env
  );
  assert.equal(kickedRes.status, 403);
  const kickedData = await kickedRes.json();
  assert.equal(kickedData.code, 'LICENSE_REVOKED');

  // 8. Landing page renders + Private APK download requires allowed origin AND valid active key (without binding device!)
  const portalRes = await worker.fetch(new Request('https://worker.example.com/'), env);
  assert.equal(portalRes.status, 200);
  const portalHtml = await portalRes.text();
  assert.ok(portalHtml.includes('id="dl-license-key"'));
  assert.ok(portalHtml.includes('#141414'));
  assert.ok(portalHtml.includes('#E50914'));
  assert.ok(portalHtml.includes('/media/keiol-showcase.mp4'));
  assert.ok(portalHtml.includes('data-platform="mobile"'));
  assert.ok(portalHtml.includes('data-platform="desktop"'));
  // Ensure strict video-player-only branding (never expose anime/film/comic/streaming terms on public landing page)
  assert.equal(/\b(anime|donghua|komik|manga|film|series|aniskip|streaming)\b/i.test(portalHtml), false);
  // Ensure no em dash in public UI copy
  assert.equal(portalHtml.includes('—'), false);

  const updRes = await worker.fetch(
    new Request('https://worker.example.com/api/update/check?platform=mobile'),
    env
  );
  assert.equal(updRes.status, 200);
  const updData = await updRes.json();
  assert.equal(updData.mobileVersion, '1.0.0');

  const blockedWebDl = await worker.fetch(
    new Request('https://worker.example.com/api/web/download-ticket', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://evil-site.com', 'CF-Connecting-IP': '5.5.5.5' },
      body: JSON.stringify({ platform: 'mobile', username: 'budi_01', licenseKey: gen2Data.licenseKey })
    }),
    env
  );
  assert.equal(blockedWebDl.status, 403);

  // Missing key/username -> 400!
  const missingKeyDl = await worker.fetch(
    new Request('https://worker.example.com/api/web/download-ticket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://keiol-web.example.com',
        'CF-Connecting-IP': '5.5.5.5'
      },
      body: JSON.stringify({ platform: 'mobile' })
    }),
    env
  );
  assert.equal(missingKeyDl.status, 400);

  // Wrong username for active key -> 401!
  const wrongUserDl = await worker.fetch(
    new Request('https://worker.example.com/api/web/download-ticket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://keiol-web.example.com',
        'CF-Connecting-IP': '5.5.5.5'
      },
      body: JSON.stringify({ platform: 'mobile', username: 'bukan_budi', licenseKey: gen2Data.licenseKey })
    }),
    env
  );
  assert.equal(wrongUserDl.status, 401);

  // Revoked key -> 403!
  const revokedKeyDl = await worker.fetch(
    new Request('https://worker.example.com/api/web/download-ticket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://keiol-web.example.com',
        'CF-Connecting-IP': '5.5.5.5'
      },
      body: JSON.stringify({ platform: 'mobile', username: 'budi_01', licenseKey: genData.licenseKey })
    }),
    env
  );
  assert.equal(revokedKeyDl.status, 403);

  // Active key + matching username -> 200 downloadUrl (and must NOT lock any device!)
  const allowedWebDl = await worker.fetch(
    new Request('https://worker.example.com/api/web/download-ticket', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://keiol-web.example.com',
        'CF-Connecting-IP': '5.5.5.5'
      },
      body: JSON.stringify({ platform: 'mobile', username: 'BUDI_01', licenseKey: gen2Data.licenseKey })
    }),
    env
  );
  assert.equal(allowedWebDl.status, 200);
  const ticketJson = await allowedWebDl.json();
  assert.ok(ticketJson.downloadUrl.includes('/api/download/mobile?ticket='));

  // Downloading from a DIFFERENT IP with leaked ticket -> 403!
  const stolenTicketRes = await worker.fetch(
    new Request(ticketJson.downloadUrl, { headers: { 'CF-Connecting-IP': '9.9.9.9' } }),
    env
  );
  assert.equal(stolenTicketRes.status, 403);

  // Downloading from the SAME IP with valid ticket -> 200 APK stream!
  const okDownloadRes = await worker.fetch(
    new Request(ticketJson.downloadUrl, { headers: { 'CF-Connecting-IP': '5.5.5.5' } }),
    env
  );
  assert.equal(okDownloadRes.status, 200);
  const bytes = new Uint8Array(await okDownloadRes.arrayBuffer());
  assert.deepEqual(bytes, new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]));

  // 9. Confirm web download did NOT bind/lock gen2Data.licenseKey -> Device 2 can still activate it!
  const nonce2b = 'nonce_dev2_after_webdl_123456';
  const ts2b = Date.now();
  const pop2b = await dev2.sign(`keiol-activate:${nonce2b}:${ts2b}:budi_01:${dev2.deviceId}`);
  const act2bRes = await worker.fetch(
    new Request('https://worker.example.com/api/license/activate', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': '6.6.6.6' },
      body: JSON.stringify({
        username: 'budi_01',
        licenseKey: gen2Data.licenseKey,
        deviceId: dev2.deviceId,
        devicePublicKey: dev2.pubJwk,
        deviceName: 'Windows PC',
        platform: 'desktop',
        appVersion: '2.4.0',
        nonce: nonce2b,
        timestamp: ts2b,
        popSignature: pop2b
      })
    }),
    env
  );
  assert.equal(act2bRes.status, 200);
});
