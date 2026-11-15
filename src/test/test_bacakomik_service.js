const bacakomikService = require('../main/bacakomikService');

async function runTests() {
  console.log('--- TEST 1: getHome() ---');
  const home = await bacakomikService.getHome();
  console.log(`Popular: ${home.popular.length}, Latest: ${home.latest.length}`);
  if (home.popular.length === 0 || home.latest.length === 0) {
    throw new Error('getHome returned empty list');
  }
  console.log('Sample Popular Item:', {
    title: home.popular[0].title,
    slug: home.popular[0].slug,
    poster: home.popular[0].poster?.slice(0, 50),
    type: home.popular[0].type
  });

  console.log('\n--- TEST 2: getList({ type: "manhwa" }) ---');
  const list = await bacakomikService.getList({ type: 'manhwa', page: 1 });
  console.log(`Manhwa items found: ${list.items.length}, hasNext: ${list.hasNext}`);
  if (list.items.length === 0) {
    throw new Error('getList returned empty items');
  }

  console.log('\n--- TEST 3: search("solo") ---');
  const searchRes = await bacakomikService.search('solo');
  console.log(`Search results for "solo": ${searchRes.items.length}`);
  if (searchRes.items.length === 0) {
    throw new Error('search returned 0 items');
  }
  console.log('Sample Search Item:', searchRes.items[0].title);

  console.log('\n--- TEST 4: getDetail(sample) ---');
  const sampleSlug = searchRes.items[0].slug || home.popular[0].slug;
  const detail = await bacakomikService.getDetail(sampleSlug);
  console.log(`Detail for "${detail.title}":`);
  console.log(`- Type: ${detail.type}, Status: ${detail.status}, Rating: ${detail.rating}`);
  console.log(`- Chapters count: ${detail.chaptersCount}`);
  if (detail.chaptersCount === 0) {
    throw new Error('getDetail returned 0 chapters');
  }
  console.log('- Sample chapter:', detail.chapters[0]);

  console.log('\n--- TEST 5: getChapter(sampleChapter) ---');
  const sampleChapter = detail.chapters[detail.chapters.length - 1]; // First chapter
  const chapData = await bacakomikService.getChapter(sampleChapter.url);
  console.log(`Chapter: ${chapData.title}`);
  console.log(`- Images count: ${chapData.imagesCount}`);
  console.log(`- Next Chapter URL: ${chapData.nextChapterUrl || 'none'}`);
  if (chapData.imagesCount === 0) {
    throw new Error('getChapter returned 0 images');
  }

  console.log('\n✅ ALL BACAKOMIK SERVICE TESTS PASSED SUCCESSFULLY!');
}

runTests().catch(err => {
  console.error('\n❌ BACAKOMIK TEST FAILED:', err);
  process.exit(1);
});
