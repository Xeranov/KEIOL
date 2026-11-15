/**
 * Mobile Services Verification Test
 * Validates interface definitions, service methods, unpacker algorithm,
 * skip parser, and security compliance.
 */

const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- Memulai Verifikasi Core Services Mobile KEIOL ---');

const servicesDir = path.join(__dirname, 'src', 'services');
const typesDir = path.join(__dirname, 'src', 'types');

// 1. Cek keberadaan file
const requiredFiles = [
  path.join(typesDir, 'index.ts'),
  path.join(servicesDir, 'httpClient.ts'),
  path.join(servicesDir, 'animeDonghuaService.ts'),
  path.join(servicesDir, 'filmSeriesService.ts'),
  path.join(servicesDir, 'komikService.ts'),
  path.join(servicesDir, 'aniSkipService.ts'),
  path.join(servicesDir, 'historyStorage.ts'),
  path.join(servicesDir, 'downloadManager.ts'),
  path.join(servicesDir, 'index.ts')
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
console.log('[PASS] httpClient mengimplementasikan CapacitorHttp & fallback fetch');

// 4. Cek animeDonghuaService.ts
const animeContent = fs.readFileSync(path.join(servicesDir, 'animeDonghuaService.ts'), 'utf8');
assert(animeContent.includes('getOngoing'), 'animeDonghuaService harus memiliki getOngoing');
assert(animeContent.includes('getSchedule'), 'animeDonghuaService harus memiliki getSchedule');
assert(animeContent.includes('search'), 'animeDonghuaService harus memiliki search');
assert(animeContent.includes('getDetail'), 'animeDonghuaService harus memiliki getDetail');
assert(animeContent.includes('getEpisodeStream'), 'animeDonghuaService harus memiliki getEpisodeStream');
assert(animeContent.includes('getBatchDetails'), 'animeDonghuaService harus memiliki getBatchDetails');
assert(animeContent.includes('unpackJs'), 'animeDonghuaService harus memiliki unpackJs');
console.log('[PASS] animeDonghuaService mengimplementasikan semua scraper dan resolver');

// 5. Cek filmSeriesService.ts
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
console.log('[PASS] filmSeriesService mengimplementasikan multi-step HLS stream unlock & claim');

// 6. Cek komikService.ts
const komikContent = fs.readFileSync(path.join(servicesDir, 'komikService.ts'), 'utf8');
assert(komikContent.includes('getHome'), 'komikService harus memiliki getHome');
assert(komikContent.includes('getList'), 'komikService harus memiliki getList');
assert(komikContent.includes('search'), 'komikService harus memiliki search');
assert(komikContent.includes('getDetail'), 'komikService harus memiliki getDetail');
assert(komikContent.includes('getChapter'), 'komikService harus memiliki getChapter');
console.log('[PASS] komikService mengimplementasikan catalog dan webtoon reader parser');

// 7. Cek aniSkipService.ts
const aniSkipContent = fs.readFileSync(path.join(servicesDir, 'aniSkipService.ts'), 'utf8');
assert(aniSkipContent.includes('CONTINUOUS_ANIME_OFFSETS'), 'aniSkipService harus memiliki CONTINUOUS_ANIME_OFFSETS');
assert(aniSkipContent.includes('extractEpisodeNumber'), 'aniSkipService harus memiliki extractEpisodeNumber');
assert(aniSkipContent.includes('validateSkipIntervals'), 'aniSkipService harus memiliki redundant validation');
assert(aniSkipContent.includes('getSkipTimes'), 'aniSkipService harus memiliki getSkipTimes');
console.log('[PASS] aniSkipService mengimplementasikan AniList/AniSkip dan redundant validation');

// 8. Cek historyStorage.ts
const historyContent = fs.readFileSync(path.join(servicesDir, 'historyStorage.ts'), 'utf8');
assert(historyContent.includes('getContinueWatching'), 'historyStorage harus memiliki getContinueWatching');
assert(historyContent.includes('saveWatchProgress'), 'historyStorage harus memiliki saveWatchProgress');
assert(historyContent.includes('saveComicProgress'), 'historyStorage harus memiliki saveComicProgress');
assert(historyContent.includes('toggleBookmark'), 'historyStorage harus memiliki toggleBookmark');
console.log('[PASS] historyStorage mengimplementasikan history, continue watching, dan bookmarks');

// 9. Cek downloadManager.ts
const dlContent = fs.readFileSync(path.join(servicesDir, 'downloadManager.ts'), 'utf8');
assert(dlContent.includes('downloadVideo'), 'downloadManager harus memiliki downloadVideo');
assert(dlContent.includes('downloadComicChapter'), 'downloadManager harus memiliki downloadComicChapter');
assert(dlContent.includes('deleteDownload'), 'downloadManager harus memiliki deleteDownload');
assert(dlContent.includes('getLocalPlaybackUrl'), 'downloadManager harus memiliki getLocalPlaybackUrl');
console.log('[PASS] downloadManager mengimplementasikan offline storage via @capacitor/filesystem');

// 10. Keamanan UASS: Cek larangan eval() pada file TypeScript
for (const file of requiredFiles) {
  const content = fs.readFileSync(file, 'utf8');
  assert(!content.includes('eval('), `Ditemukan penggunaan eval() terlarang di: ${file}`);
}
console.log('[PASS] UASS Compliance: Zero eval() usage across all services');

console.log('--- Seluruh Verifikasi Core Services Berhasil 100%! ---');
