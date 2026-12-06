const assert = require('assert');
const http = require('http');
const path = require('path');
const fs = require('fs');
const os = require('os');

const lk21Service = require('../main/lk21Service');
const mediaServer = require('../main/mediaServer');
const { LibraryService } = require('../main/libraryService');

function httpGetBuffer(url) {
  return new Promise((resolve, reject) => {
    http.get(url, (res) => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({
        statusCode: res.statusCode,
        headers: res.headers,
        body: Buffer.concat(chunks)
      }));
    }).on('error', reject);
  });
}

async function runTests() {
  console.log('1. Testing lk21Service.getHome()...');
  const home = await lk21Service.getHome();
  assert(Array.isArray(home.featured) && home.featured.length > 0, 'featured should be non-empty');
  assert(Array.isArray(home.movies) && home.movies.length > 0, 'movies should be non-empty');
  assert(Array.isArray(home.series) && home.series.length > 0, 'series should be non-empty');
  assert.strictEqual(home.movies[0].source, 'lk21', 'movie source must be lk21');
  assert.strictEqual(home.series[0].source, 'lk21', 'series source must be lk21');
  console.log(`   OK: ${home.featured.length} featured, ${home.movies.length} movies, ${home.series.length} series`);

  console.log('2. Testing lk21Service.search("batman")...');
  const searchRes = await lk21Service.search('batman');
  assert(Array.isArray(searchRes.results) && searchRes.results.length > 0, 'search results should be non-empty');
  assert(searchRes.results.every(r => r.source === 'lk21'), 'all search items must have source=lk21');
  console.log(`   OK: ${searchRes.results.length} results`);

  const sampleMovie = home.movies.find(m => !m.isSeries) || searchRes.results.find(m => !m.isSeries);
  const sampleSeries = home.series[0];

  console.log(`3. Testing lk21Service.getDetail("${sampleMovie.slug}", "movie")...`);
  const movieDet = await lk21Service.getDetail(sampleMovie.slug, 'movie');
  assert(movieDet.title && movieDet.slug === sampleMovie.slug, 'movie detail should have title & slug');
  assert(Array.isArray(movieDet.servers) && movieDet.servers.length > 0, 'movie detail should list player servers');
  console.log(`   OK: "${movieDet.title}", servers: ${movieDet.servers.map(s => s.name).join(', ')}`);

  console.log(`4. Testing lk21Service.getDetail("${sampleSeries.slug}", "tv_series")...`);
  const seriesDet = await lk21Service.getDetail(sampleSeries.slug, 'tv_series');
  assert(seriesDet.isSeries === true, 'series detail should have isSeries=true');
  assert(Array.isArray(seriesDet.seasons) && seriesDet.seasons.length > 0, 'series should have seasons');
  const firstSeason = seriesDet.seasons[0].seasonNumber;
  const eps = seriesDet.episodesBySeason[firstSeason] || [];
  assert(eps.length > 0, 'first season should have episodes');
  console.log(`   OK: "${seriesDet.title}", ${seriesDet.seasons.length} season(s), ${eps.length} eps in S${firstSeason}`);

  console.log(`5. Testing lk21Service.resolveStream("${sampleMovie.slug}")...`);
  const streamRes = await lk21Service.resolveStream(sampleMovie.slug, { contentType: 'movie', preferredServer: 'p2p' });
  assert(streamRes.streamUrl && streamRes.streamUrl.includes('.m3u8'), 'resolved streamUrl should be an m3u8 playlist');
  console.log(`   OK: resolved ${streamRes.streamUrl}`);

  console.log(`5b. Testing lk21Service.resolveStream("${eps[0].slug}", tv_series)...`);
  const epStreamRes = await lk21Service.resolveStream(eps[0].slug, { contentType: 'tv_series', preferredServer: 'p2p' });
  assert(epStreamRes.streamUrl && epStreamRes.streamUrl.includes('.m3u8'), 'episode streamUrl should be an m3u8 playlist');
  console.log(`   OK: episode resolved ${epStreamRes.streamUrl}`);

  console.log('6. Testing isolated /lk21-hls/ proxy in mediaServer...');
  const port = await mediaServer.start();
  try {
    const proxyPlaylistUrl = `http://127.0.0.1:${port}/lk21-hls/playlist.m3u8?url=${encodeURIComponent(streamRes.streamUrl)}&ref=${encodeURIComponent(streamRes.referer)}&org=${encodeURIComponent(streamRes.origin)}`;
    const m3u8Resp = await httpGetBuffer(proxyPlaylistUrl);
    assert.strictEqual(m3u8Resp.statusCode, 200, 'proxy playlist must return 200');
    const m3u8Text = m3u8Resp.body.toString('utf8');
    assert(m3u8Text.includes('#EXTM3U'), 'proxied response must be valid EXTM3U');
    const segLine = m3u8Text.split(/\r?\n/).find(l => l.includes('/lk21-hls/segment?'));
    assert(segLine, 'proxied playlist must rewrite segments to /lk21-hls/segment');

    const segResp = await httpGetBuffer(segLine.trim());
    assert.strictEqual(segResp.statusCode, 200, 'proxied segment must return 200');
    assert.strictEqual(segResp.headers['content-type'], 'video/mp2t', 'proxied .pict segment must be served as video/mp2t');
    assert.strictEqual(segResp.body[0], 0x47, 'first byte of proxied .pict segment must be MPEG-TS sync byte 0x47');
    console.log(`   OK: proxied .pict segment (${segResp.body.length} bytes, video/mp2t, sync 0x47)`);

    // Verify Cast resolves past videonode.de framebuster to mfw09.org CAPTCHA URL
    const hasCast = movieDet.servers.some(s => s.name === 'cast');
    if (hasCast) {
      let castErr = null;
      try {
        await lk21Service.resolveStream(sampleMovie.slug, { contentType: 'movie', preferredServer: 'cast' });
      } catch (e) {
        castErr = e;
      }
      assert(castErr && castErr.code === 'LK21_VERIFICATION_REQUIRED', 'Cast must trigger LK21_VERIFICATION_REQUIRED');
      assert(!castErr.targetUrl.includes('videonode.de/iframe'), `Cast targetUrl must bypass videonode framebuster, got: ${castErr.targetUrl}`);
      assert(castErr.embedParent && castErr.embedParent.includes('videonode.de'), 'Cast embedParent must retain videonode origin URL');
      console.log(`   OK: cast resolved past videonode framebuster -> ${castErr.targetUrl}`);
    }

    // Verify Hydrax resolves to iframe embed & /lk21-embed proxy endpoint validates URLs
    const hasHydrax = movieDet.servers.some(s => s.name === 'hydrax');
    if (hasHydrax) {
      const hydraxRes = await lk21Service.resolveStream(sampleMovie.slug, { contentType: 'movie', preferredServer: 'hydrax' });
      assert.strictEqual(hydraxRes.isIframe, true, 'Hydrax should resolve as isIframe=true');
      assert(!hydraxRes.rawEmbedUrl.includes('videonode.de/iframe'), `Hydrax rawEmbedUrl must bypass videonode framebuster, got: ${hydraxRes.rawEmbedUrl}`);
      const embedResp = await httpGetBuffer(`http://127.0.0.1:${port}/lk21-embed?url=${encodeURIComponent(hydraxRes.rawEmbedUrl)}`);
      assert.strictEqual(embedResp.statusCode, 200, '/lk21-embed must return 200 for public embed URL');
      assert(embedResp.body.toString('utf8').includes('<iframe src='), '/lk21-embed must render iframe wrapper');
      const blockedResp = await httpGetBuffer(`http://127.0.0.1:${port}/lk21-embed?url=${encodeURIComponent('http://127.0.0.1:80/test')}`);
      assert.strictEqual(blockedResp.statusCode, 400, '/lk21-embed must reject loopback SSRF URLs');
      console.log(`   OK: hydrax resolved -> ${hydraxRes.rawEmbedUrl} and /lk21-embed validated`);
    }
  } finally {
    mediaServer.stop();
  }

  console.log('7. Testing LibraryService watch history separation (lk21 vs idlix)...');
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vidplayer-lk21-hist-'));
  try {
    const lib = new LibraryService(tmpDir);
    lib.saveOnlineProgress('lk21:test-movie', 'Test Movie', 'Film', 'lk21://test-movie', 120, 3600, '', {
      source: 'lk21',
      mediaObj: { id: 'test-movie', slug: 'test-movie', title: 'Test Movie', contentType: 'movie' }
    });
    lib.saveOnlineProgress('idlix:other-movie', 'Other Movie', 'Film', 'idlix://other-movie', 60, 3600, '', {
      source: 'idlix',
      mediaObj: { id: 'other-movie', slug: 'other-movie', title: 'Other Movie', contentType: 'movie' }
    });
    const allHist = lib.getAllWatchHistory();
    const lkEntry = allHist.find(i => i.id === 'lk21:test-movie');
    const idEntry = allHist.find(i => i.id === 'idlix:other-movie');
    assert(lkEntry && lkEntry.source === 'lk21' && lkEntry.type === 'movie', 'LK21 entry must be tagged source=lk21');
    assert(idEntry && idEntry.source === 'idlix' && idEntry.type === 'movie', 'Idlix entry must be tagged source=idlix');
    console.log('   OK: watch history keeps lk21 and idlix cleanly separated');
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  console.log('\nALL LK21 TESTS PASSED!');
}

runTests().catch(err => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
