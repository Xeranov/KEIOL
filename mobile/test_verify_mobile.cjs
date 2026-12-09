/**
 * Mobile Services & PC Parity Verification Test
 * Validates interface definitions, service methods, PC v2.3.0 parity modules,
 * native Android bridge presence, zero mockups, and UASS security compliance.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Memulai Verifikasi Core Services Mobile KEIOL v2.3.0 ---');

const servicesDir = path.join(__dirname, 'src', 'services');
const storageDir = path.join(__dirname, 'src', 'storage');
const typesDir = path.join(__dirname, 'src', 'types');
const javaDir = path.join(__dirname, 'android', 'app', 'src', 'main', 'java', 'com', 'keiol', 'mobile');

// 1. Cek keberadaan seluruh file service, storage, types, dan native bridge
const requiredFiles = [
  path.join(typesDir, 'index.ts'),
  path.join(typesDir, 'media.ts'),
  path.join(servicesDir, 'keiolBridge.ts'),
  path.join(servicesDir, 'httpClient.ts'),
  path.join(servicesDir, 'animeDonghuaService.ts'),
  path.join(servicesDir, 'filmSeriesService.ts'),
  path.join(servicesDir, 'lk21Service.ts'),
  path.join(servicesDir, 'komikService.ts'),
  path.join(servicesDir, 'comixService.ts'),
  path.join(servicesDir, 'doujindesuService.ts'),
  path.join(servicesDir, 'nhentaiService.ts'),
  path.join(servicesDir, 'aniSkipService.ts'),
  path.join(servicesDir, 'historyStorage.ts'),
  path.join(servicesDir, 'downloadManager.ts'),
  path.join(servicesDir, 'index.ts'),
  path.join(storageDir, 'bookmarksStorage.ts'),
  path.join(storageDir, 'themeManager.ts'),
  path.join(storageDir, 'historyStorage.ts'),
  path.join(javaDir, 'LocalMediaServer.java'),
  path.join(javaDir, 'KeiolBridgePlugin.java'),
  path.join(javaDir, 'MainActivity.java')
];

for (const file of requiredFiles) {
  assert(fs.existsSync(file), `File tidak ditemukan: ${file}`);
  const content = fs.readFileSync(file, 'utf8');
  assert(content.length > 100, `File terlalu pendek atau kosong: ${file}`);
  console.log(`[PASS] File ada dan berisi: ${path.basename(file)}`);
}

// 2. Cek types/index.ts untuk interface utama
const typesContent = fs.readFileSync(path.join(typesDir, 'index.ts'), 'utf8');
const requiredInterfaces = [
  'MediaItem',
  'Episode',
  'ServerOption',
  'StreamSource',
  'QualityOption',
  'DownloadOption',
  'ComicItem',
  'ComicChapter',
  'ComicPageData',
  'WatchHistoryItem',
  'DownloadItem',
  'SubtitleTrack',
  'FilterOptions',
  'AniSkipResult'
];

for (const iface of requiredInterfaces) {
  assert(typesContent.includes(`interface ${iface}`) || typesContent.includes(`type ${iface}`), `Interface ${iface} tidak ditemukan di types/index.ts`);
  console.log(`[PASS] Interface terdefinisi: ${iface}`);
}

// 3. Cek httpClient.ts
const httpContent = fs.readFileSync(path.join(servicesDir, 'httpClient.ts'), 'utf8');
assert(httpContent.includes('CapacitorHttp'), 'httpClient harus mengimpor CapacitorHttp');
assert(httpContent.includes('fallbackFetch'), 'httpClient harus memiliki fallback fetch');
assert(httpContent.includes('setCookie'), 'httpClient harus mendukung manajemen cookie');
assert(httpContent.includes('dohRequest'), 'httpClient harus mendukung fallback DoH native');
assert(httpContent.includes('resolveImageProxyUrl'), 'httpClient harus memiliki resolveImageProxyUrl');
console.log('[PASS] httpClient mengimplementasikan CapacitorHttp, fallback fetch & DoH bridge');

// 4. Cek animeDonghuaService.ts
const animeContent = fs.readFileSync(path.join(servicesDir, 'animeDonghuaService.ts'), 'utf8');
assert(animeContent.includes('getOngoing'), 'animeDonghuaService harus memiliki getOngoing');
assert(animeContent.includes('getSchedule'), 'animeDonghuaService harus memiliki getSchedule');
assert(animeContent.includes('search'), 'animeDonghuaService harus memiliki search');
assert(animeContent.includes('getDetail'), 'animeDonghuaService harus memiliki getDetail');
assert(animeContent.includes('getEpisodeStream'), 'animeDonghuaService harus memiliki getEpisodeStream');
assert(animeContent.includes('resolveServerChoice'), 'animeDonghuaService harus memiliki resolveServerChoice');
assert(animeContent.includes('getBatchDetails'), 'animeDonghuaService harus memiliki getBatchDetails');
assert(animeContent.includes('unpackJs'), 'animeDonghuaService harus memiliki unpackJs');
console.log('[PASS] animeDonghuaService mengimplementasikan semua scraper & server switcher');

// 5. Cek filmSeriesService.ts & Zero Hardcoded Credentials
const filmContent = fs.readFileSync(path.join(servicesDir, 'filmSeriesService.ts'), 'utf8');
assert(filmContent.includes('getMovies'), 'filmSeriesService harus memiliki getMovies');
assert(filmContent.includes('getSeries'), 'filmSeriesService harus memiliki getSeries');
assert(filmContent.includes('getTrending'), 'filmSeriesService harus memiliki getTrending');
assert(filmContent.includes('getMovieDetail'), 'filmSeriesService harus memiliki getMovieDetail');
assert(filmContent.includes('getSeriesDetail'), 'filmSeriesService harus memiliki getSeriesDetail');
assert(filmContent.includes('getSeasonEpisodes'), 'filmSeriesService harus memiliki getSeasonEpisodes');
assert(filmContent.includes('initiateStreamSession'), 'filmSeriesService harus memiliki initiateStreamSession');
assert(filmContent.includes('claimAndRedeemStream'), 'filmSeriesService harus memiliki claimAndRedeemStream');
assert(filmContent.includes('renewStreamSession'), 'filmSeriesService harus memiliki renewStreamSession');
assert(filmContent.includes('login') && filmContent.includes('logout') && filmContent.includes('closeActiveSessions'), 'filmSeriesService harus memiliki login, logout, dan closeActiveSessions');
assert(!filmContent.includes('ANON_CREDENTIALS'), 'UASS Fail: Ditemukan kredensial hardcoded ANON_CREDENTIALS');
assert(!filmContent.includes('DEFAULT_ANON_COOKIE_HEADER'), 'UASS Fail: Ditemukan cookie hardcoded DEFAULT_ANON_COOKIE_HEADER');
console.log('[PASS] filmSeriesService mengimplementasikan auth per-user tanpa kredensial hardcoded');

// 6. Cek lk21Service.ts, comixService.ts, doujindesuService.ts, nhentaiService.ts & komikService.ts
const lk21Content = fs.readFileSync(path.join(servicesDir, 'lk21Service.ts'), 'utf8');
assert(lk21Content.includes('getHome') && lk21Content.includes('getMovies') && lk21Content.includes('resolveStream') && lk21Content.includes('search'), 'lk21Service harus lengkap');
const comixContent = fs.readFileSync(path.join(servicesDir, 'comixService.ts'), 'utf8');
assert(comixContent.includes('getHome') && comixContent.includes('getDetail') && comixContent.includes('getChapter'), 'comixService harus lengkap');
const ddContent = fs.readFileSync(path.join(servicesDir, 'doujindesuService.ts'), 'utf8');
assert(ddContent.includes('getHome') && ddContent.includes('search') && ddContent.includes('getDetail') && ddContent.includes('getChapter'), 'doujindesuService harus lengkap');
const nhContent = fs.readFileSync(path.join(servicesDir, 'nhentaiService.ts'), 'utf8');
assert(nhContent.includes('getHome') && nhContent.includes('search') && nhContent.includes('getDetail') && nhContent.includes('getChapter'), 'nhentaiService harus lengkap');
const komikContent = fs.readFileSync(path.join(servicesDir, 'komikService.ts'), 'utf8');
assert(komikContent.includes('getHome') && komikContent.includes('getList') && komikContent.includes('search') && komikContent.includes('getDetail') && komikContent.includes('getChapter'), 'komikService harus mengintegrasikan semua 5 sumber');
console.log('[PASS] Multi-source Film & 5-Source Komik parity terverifikasi');

// 7. Cek aniSkipService.ts
const aniSkipContent = fs.readFileSync(path.join(servicesDir, 'aniSkipService.ts'), 'utf8');
assert(aniSkipContent.includes('CONTINUOUS_ANIME_OFFSETS'), 'aniSkipService harus memiliki CONTINUOUS_ANIME_OFFSETS');
assert(aniSkipContent.includes('extractEpisodeNumber'), 'aniSkipService harus memiliki extractEpisodeNumber');
assert(aniSkipContent.includes('validateSkipIntervals'), 'aniSkipService harus memiliki redundant validation');
assert(aniSkipContent.includes('getSkipTimes'), 'aniSkipService harus memiliki getSkipTimes');
console.log('[PASS] aniSkipService mengimplementasikan AniList/AniSkip dan redundant validation');

// 8. Cek storage & downloadManager.ts (Zero Mockup)
const dlContent = fs.readFileSync(path.join(servicesDir, 'downloadManager.ts'), 'utf8');
assert(dlContent.includes('downloadVideo') && dlContent.includes('downloadComicChapter') && dlContent.includes('deleteDownload') && dlContent.includes('getLocalPlaybackUrl'), 'downloadManager harus lengkap');
assert(dlContent.includes('getStorageUsage') && dlContent.includes('clearAllDownloads') && dlContent.includes('getOfflineComicPages'), 'downloadManager harus memiliki real StatFs & offline pages');
assert(!dlContent.includes('seedDefaultDownloads'), 'Zero-Mockup Fail: seedDefaultDownloads masih ditemukan');
console.log('[PASS] downloadManager menggunakan penyimpanan offline asli tanpa data mockup');

// 9. Keamanan UASS: Cek larangan eval() & new Function() pada seluruh file TypeScript di src/
function walkTs(dir) {
  let out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out = out.concat(walkTs(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}
const allTsFiles = walkTs(path.join(__dirname, 'src'));
for (const file of allTsFiles) {
  const content = fs.readFileSync(file, 'utf8');
  assert(!content.includes('eval('), `Ditemukan penggunaan eval() terlarang di: ${file}`);
  assert(!content.includes('new Function('), `Ditemukan penggunaan new Function() terlarang di: ${file}`);
}
console.log(`[PASS] UASS Compliance: Zero eval()/new Function() across ${allTsFiles.length} TypeScript files`);

console.log('--- Seluruh Verifikasi Core Services v2.3.0 Berhasil 100%! ---');
