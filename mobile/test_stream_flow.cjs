const { execSync } = require('child_process');

async function testStream() {
  console.log('1. Fetching play-info as clean guest...');
  const out1 = execSync('curl.exe -s -L "https://z2.idlixku.com/api/watch/play-info/movie/4720e813-17ee-4bb1-9a60-1e15ab2ab922" -H "Referer: https://z2.idlixku.com/"').toString();
  const info = JSON.parse(out1);
  console.log('Play info:', { kind: info.kind, tier: info.viewerTier, countdownSec: info.countdownSec });
  
  const waitMs = Math.max(0, info.unlockAt - info.serverNow) + 500;
  console.log(`Waiting ${waitMs}ms for unlock...`);
  await new Promise(r => setTimeout(r, waitMs));

  console.log('2. Claiming session...');
  const claimPayload = JSON.stringify({ gateToken: info.gateToken });
  const out2 = execSync(`curl.exe -s -L -X POST "https://z2.idlixku.com/api/watch/session/claim" -H "Content-Type: application/json" -H "Referer: https://z2.idlixku.com/" --data-raw "${claimPayload.replace(/"/g, '\\"')}"`).toString();
  console.log('Raw claim response:', out2);
}

testStream().catch(console.error);
