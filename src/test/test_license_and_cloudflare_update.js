/**
 * End-to-End Integration Test:
 * Desktop LicenseService + UpdateService <-> Cloudflare Worker + D1 SQLite
 */
const assert = require('assert');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { webcrypto } = require('crypto');
const { DatabaseSync } = require('node:sqlite');

async function runDesktopLicenseE2E() {
  console.log('=== Testing KEIOL Desktop License & Cloudflare Update E2E ===');

  const workerMod = await import('../../cloudflare-worker/src/index.js');
  const worker = workerMod.default;
  const schemaSql = fs.readFileSync(path.join(__dirname, '../../cloudflare-worker/schema.sql'), 'utf8');

  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec(schemaSql);
  const mockD1 = {
    prepare(sql) {
      let params = [];
      return {
        bind(...args) { params = args; return this; },
        async first() { return sqlite.prepare(sql).get(...params) || null; },
        async all() { return { results: sqlite.prepare(sql).all(...params) }; },
        async run() {
          const info = sqlite.prepare(sql).run(...params);
          return { meta: { changes: Number(info.changes || 0) } };
        }
      };
    }
  };

  const serverKp = await webcrypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );
  const serverPrivJwk = await webcrypto.subtle.exportKey('jwk', serverKp.privateKey);
  const serverPubJwk = await webcrypto.subtle.exportKey('jwk', serverKp.publicKey);
  const adminPw = 'DesktopTestAdmin#99';
  const adminDigest = await webcrypto.subtle.digest('SHA-256', new TextEncoder().encode(adminPw));
  const adminHash = Array.from(new Uint8Array(adminDigest), (b) => b.toString(16).padStart(2, '0')).join('');

  const mockExe = Buffer.alloc(1024 * 1100, 'E'); // >1MB valid EXE payload
  const env = {
    DB: mockD1,
    LICENSE_PEPPER: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    JWT_SECRET: 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    ADMIN_PASSWORD_HASH: adminHash,
    SERVER_SIGNING_PRIVATE_JWK: JSON.stringify(serverPrivJwk),
    ALLOWED_WEB_ORIGINS: 'http://127.0.0.1',
    WEB_DOWNLOAD_URL: 'http://127.0.0.1/',
    DOWNLOAD_TICKET_TTL_SEC: '120',
    RELEASES_BUCKET: {
      async get(key) {
        if (key === 'desktop/KEIOL-Setup-2.5.0.exe') {
          return { body: mockExe, size: mockExe.byteLength };
        }
        return null;
      }
    }
  };

  // Start local HTTP bridge forwarding directly to Cloudflare Worker fetch()
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const bodyBuf = Buffer.concat(chunks);
    const fullUrl = `http://127.0.0.1:${server.address().port}${req.url}`;
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (typeof v === 'string') headers.set(k, v);
    }
    headers.set('CF-Connecting-IP', '127.0.0.1');

    const workerReq = new Request(fullUrl, {
      method: req.method,
      headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : bodyBuf
    });
    const workerRes = await worker.fetch(workerReq, env);
    res.writeHead(workerRes.status, Object.fromEntries(workerRes.headers.entries()));
    const ab = await workerRes.arrayBuffer();
    res.end(Buffer.from(ab));
  });

  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;

  try {
    // Configure Desktop licenseService via env BEFORE requiring it
    process.env.KEIOL_LICENSE_API_URL = baseUrl;
    process.env.KEIOL_SERVER_PUBLIC_JWK = JSON.stringify(serverPubJwk);

    const licenseService = require('../main/licenseService');
    const updateService = require('../main/updateService');
    const tempVault = path.join(__dirname, '../../test-media/temp_desktop_license.dat');
    if (fs.existsSync(tempVault)) fs.unlinkSync(tempVault);
    licenseService.getDataPath = () => tempVault;

    // 1. Admin creates a license key for username "andi_pc" & updates desktop release to 2.5.0
    const adminCreate = await fetch(`${baseUrl}/api/admin/licenses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminPw },
      body: JSON.stringify({ username: 'andi_pc', note: 'Desktop PC', revokePrevious: true })
    });
    assert.strictEqual(adminCreate.status, 201);
    const { licenseKey, license } = await adminCreate.json();

    const relUpd = await fetch(`${baseUrl}/api/admin/releases/desktop`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Admin-Token': adminPw },
      body: JSON.stringify({
        version: '2.5.0',
        minSupportedVersion: '2.4.0',
        forceUpdate: false,
        changelog: 'Private Cloudflare desktop update',
        releaseDate: '2026-12-09',
        assetFilename: 'KEIOL-Setup-2.5.0.exe',
        r2Key: 'desktop/KEIOL-Setup-2.5.0.exe',
        githubTag: 'v2.5.0'
      })
    });
    assert.strictEqual(relUpd.status, 200);

    // 2. Desktop activates with username + key
    const st1 = await licenseService.activate('andi_pc', licenseKey);
    assert.strictEqual(st1.licensed, true);
    assert.strictEqual(st1.username, 'andi_pc');
    assert.strictEqual(licenseService.isLicensed(), true);
    console.log('✓ Desktop activation & encrypted vault storage verified');

    // 3. Verify session & init() return licensed status (required to trigger updateService.init on startup)
    const st2 = await licenseService.verifySession();
    assert.strictEqual(st2.licensed, true);
    const initStatus = await licenseService.init(null);
    if (licenseService.heartbeatTimer) clearInterval(licenseService.heartbeatTimer);
    assert.ok(initStatus && initStatus.licensed === true, 'licenseService.init() must return { licensed: true }');
    console.log('✓ Desktop PoP session verification, init() return status & server ECDSA signature verified');

    // 4. Desktop updateService resolves manifest & private download ticket from Cloudflare
    const manifest = await updateService.fetchRemoteManifest();
    assert.ok(manifest && manifest.version === '2.5.0', 'Manifest version must be 2.5.0');
    updateService.cachedManifest = null;
    const dlUrl = await updateService.resolveInstallerUrl('2.5.0');
    assert.ok(dlUrl.includes('/api/download/desktop?ticket='), 'Must resolve private signed ticket URL');
    const tempExe = path.join(__dirname, '../../test-media/temp_dl_desktop.exe');
    if (fs.existsSync(tempExe)) fs.unlinkSync(tempExe);
    const dlRes = await updateService.downloadFile(dlUrl, tempExe);
    assert.strictEqual(dlRes.downloadedBytes, mockExe.byteLength);
    if (fs.existsSync(tempExe)) fs.unlinkSync(tempExe);
    console.log('✓ Desktop Cloudflare update manifest & private EXE download ticket verified');

    // 5. Admin revokes key -> Desktop verifySession IMMEDIATELY revokes local access
    const revRes = await fetch(`${baseUrl}/api/admin/licenses/${license.id}/revoke`, {
      method: 'POST',
      headers: { 'X-Admin-Token': adminPw }
    });
    assert.strictEqual(revRes.status, 200);

    const st3 = await licenseService.verifySession();
    assert.strictEqual(st3.licensed, false);
    assert.strictEqual(licenseService.isLicensed(), false);
    console.log('✓ Admin key revocation immediately locks out Desktop client');

    if (fs.existsSync(tempVault)) fs.unlinkSync(tempVault);
    console.log('\n🎉 ALL DESKTOP LICENSE & CLOUDFLARE UPDATE E2E TESTS PASSED!');
  } finally {
    server.close();
  }
}

runDesktopLicenseE2E().catch((err) => {
  console.error('❌ E2E Test failed:', err);
  process.exit(1);
});
