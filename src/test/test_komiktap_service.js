const komiktapService = require('../main/komiktapService');

async function runTests() {
  console.log('--- TEST 1: getHome() ---');
  const home = await komiktapService.getHome();
  console.log(`Popular: ${home.popular.length}, Latest: ${home.latest.length}`);
  if (home.latest.length === 0) {
    throw new Error('getHome returned empty list');
  }
  console.log('Sample Latest Item:', {
    title: home.latest[0].title,
    slug: home.latest[0].slug,
    poster: home.latest[0].poster?.slice(0, 50)
  });

  console.log('\n--- TEST 2: search("mother") ---');
  const searchRes = await komiktapService.search('mother');
  console.log(`Search results: ${searchRes.items.length}`);
  if (searchRes.items.length === 0) {
    throw new Error('search returned 0 items');
  }
  console.log('Sample Search Item:', searchRes.items[0].title);

  console.log('\n--- TEST 3: getDetail(sample) ---');
  const sampleSlug = searchRes.items[0].slug;
  const detail = await komiktapService.getDetail(sampleSlug);
  console.log(`Detail for "${detail.title}":`);
  console.log(`- Chapters count: ${detail.chaptersCount}`);
  if (detail.chaptersCount === 0) {
    throw new Error('getDetail returned 0 chapters');
  }
  console.log('- Sample chapter:', detail.chapters[0]);

  console.log('\n--- TEST 4: getChapter(sampleChapter) ---');
  const sampleChapter = detail.chapters[0];
  const chapData = await komiktapService.getChapter(sampleChapter.url);
  console.log(`Chapter: ${chapData.title}`);
  console.log(`- Images count: ${chapData.imagesCount}`);
  if (chapData.imagesCount === 0) {
    throw new Error('getChapter returned 0 images');
  }

  console.log('\n✅ ALL KOMIKTAP SERVICE TESTS PASSED SUCCESSFULLY!');
}

runTests().catch(err => {
  console.error('\n❌ KOMIKTAP TEST FAILED:', err);
  process.exit(1);
});
