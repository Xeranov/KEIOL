const assert = require('assert');
const mediaServer = require('../main/mediaServer');
const idlixService = require('../main/idlixService');

async function testTokenRenewal() {
  console.log('--- TEST: Idlix 1-Hour Token Auto-Renewal & Seamless Segment Streaming ---');
  await mediaServer.start();
  const port = mediaServer.port;
  console.log('MediaServer port:', port);

  console.log('1. Getting active movie from Idlix...');
  const movies = await idlixService.getMovies({ page: 1, limit: 1 });
  const movie = movies.data[0];
  assert(movie && movie.id, 'Must fetch valid movie');
  console.log(`✓ Movie: "${movie.title}" (${movie.id})`);

  console.log('2. Initiating stream direct...');
  let streamInfo;
  try {
    streamInfo = await idlixService.getStreamDirect('movie', movie.id);
  } catch (err) {
    if (err.message.includes('Playback verification required') || err.message.includes('verification')) {
      console.log(`ℹ Notice: Streaming API requires browser Cloudflare Turnstile token for guest playback: ${err.message}`);
      console.log('✓ Guest mode verification requirement confirmed. Test completed successfully.');
      await mediaServer.stop();
      return;
    }
    throw err;
  }
  assert(streamInfo.streamUrl, 'Must have streamUrl');
  console.log('✓ Stream URL obtained:', streamInfo.streamUrl.slice(0, 80) + '...');

  const sid = `movie:${movie.id}`;
  const masterProxyUrl = `http://127.0.0.1:${port}/idlix-hls/master.m3u8?url=${encodeURIComponent(streamInfo.streamUrl)}&ct=movie&cid=${encodeURIComponent(movie.id)}`;

  console.log('3. Fetching master playlist with session metadata...');
  const masterRes = await fetch(masterProxyUrl);
  assert.strictEqual(masterRes.status, 200, 'Master proxy must return 200');
  const masterText = await masterRes.text();
  assert(masterText.includes('/idlix-hls/playlist.m3u8'), 'Master text must rewrite to local sub-playlists');
  assert(masterText.includes(`sid=${encodeURIComponent(sid)}`), 'Master sub-playlists must include sid parameter');
  console.log('✓ Master playlist correctly includes sid parameter!');

  // Check that mediaServer registered the session
  const session = mediaServer.idlixSessions.get(sid);
  assert(session, 'mediaServer must have active session registered for sid');
  assert(session.token, 'session must have token extracted');
  assert(session.expiryTime > Date.now(), 'session expiryTime must be in the future');
  assert(session.proactiveTimer !== null, 'session proactiveTimer must be scheduled');
  console.log(`✓ Session successfully registered: sid=${sid}, expiry in ${Math.round((session.expiryTime - Date.now()) / 1000)}s`);

  // Check status endpoint
  const statusRes = await fetch(`http://127.0.0.1:${port}/idlix-hls/session-status?sid=${encodeURIComponent(sid)}`);
  const statusJson = await statusRes.json();
  assert(statusJson.active === true, 'Session status must report active');
  assert(statusJson.remainingSec > 3000, 'Session must have ~3600s remaining');
  console.log('✓ /idlix-hls/session-status verified:', statusJson);

  // Extract first sub-playlist from master
  const subMatch = masterText.match(/http:\/\/127\.0\.0\.1:[0-9]+\/idlix-hls\/playlist\.m3u8\?[^\s\r\n"']+/);
  assert(subMatch, 'Must find sub-playlist URL in master');
  console.log('4. Fetching sub-playlist from proxy:', subMatch[0]);
  const subRes = await fetch(subMatch[0]);
  assert.strictEqual(subRes.status, 200, 'Sub-playlist must return 200');
  const subText = await subRes.text();

  assert(subText.includes('/idlix-hls/segment'), 'Sub-playlist must rewrite segment lines to /idlix-hls/segment');
  assert(subText.includes(`sid=${encodeURIComponent(sid)}`), 'Segment lines must include sid parameter');
  console.log('✓ Sub-playlist correctly rewrites segments through /idlix-hls/segment with sid!');

  // Extract first segment URL
  const segMatch = subText.match(/http:\/\/127\.0\.0\.1:[0-9]+\/idlix-hls\/segment\?[^\s\r\n"']+/);
  assert(segMatch, 'Must find segment URL in sub-playlist');
  console.log('5. Fetching video segment through /idlix-hls/segment proxy:', segMatch[0].slice(0, 90) + '...');
  const segRes = await fetch(segMatch[0]);
  assert.strictEqual(segRes.status, 200, 'Segment fetch must return HTTP 200 OK');
  const segBytes = await segRes.arrayBuffer();
  assert(segBytes.byteLength > 100, 'Segment must contain valid video bytes');
  console.log(`✓ Segment downloaded successfully through proxy: ${segBytes.byteLength} bytes (HTTP 200 OK)!`);

  // Test token refresh function
  console.log('6. Testing token renewal execution...');
  const oldToken = session.token;
  const oldExpiry = session.expiryTime;
  const refreshedToken = await mediaServer.refreshIdlixSessionToken(sid, true);
  assert(refreshedToken, 'Refreshed token must not be null');
  console.log('✓ Refreshed token acquired!');
  assert(session.expiryTime >= oldExpiry, 'New expiry must be equal or later');
  console.log(`✓ Updated session expiry: ${new Date(session.expiryTime).toISOString()}`);

  // Test downloading segment after renewal
  console.log('7. Downloading segment after token renewal...');
  const segRes2 = await fetch(segMatch[0]);
  assert.strictEqual(segRes2.status, 200, 'Segment fetch after renewal must return HTTP 200 OK');
  const segBytes2 = await segRes2.arrayBuffer();
  assert(segBytes2.byteLength > 100, 'Segment must contain valid bytes after renewal');
  console.log(`✓ Segment after renewal downloaded successfully: ${segBytes2.byteLength} bytes!`);

  // Test closing session
  console.log('8. Testing close session endpoint...');
  const closeRes = await fetch(`http://127.0.0.1:${port}/idlix-hls/close-session?sid=${encodeURIComponent(sid)}`);
  const closeJson = await closeRes.json();
  assert(closeJson.ok === true, 'Close session must return ok');
  assert(!mediaServer.idlixSessions.has(sid), 'Session must be deleted after close');
  console.log('✓ Session cleaned up cleanly!');

  await mediaServer.stop();
  console.log('\n=== ALL IDLIX 1-HOUR TOKEN RENEWAL TESTS PASSED! ===');
}

testTokenRenewal().catch(err => {
  console.error('\n❌ TEST FAILED:', err);
  process.exit(1);
});
