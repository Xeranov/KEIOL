#!/usr/bin/env node
/**
 * Synchronizes version.json (single source of truth) across:
 * - package.json (Desktop version)
 * - mobile/package.json (Mobile JS version)
 * - mobile/android/app/build.gradle (Android versionCode & versionName)
 */

const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..');
const versionPath = path.join(rootDir, 'version.json');
const pkgPath = path.join(rootDir, 'package.json');
const mobilePkgPath = path.join(rootDir, 'mobile', 'package.json');
const gradlePath = path.join(rootDir, 'mobile', 'android', 'app', 'build.gradle');

function parseVersionCode(semverStr) {
  const clean = String(semverStr || '1.0.0').trim().replace(/^v/, '').split('-')[0];
  const parts = clean.split('.').map((n) => parseInt(n, 10) || 0);
  const major = parts[0] || 0;
  const minor = parts[1] || 0;
  const patch = parts[2] || 0;
  return Math.max(1, major * 10000 + minor * 100 + patch);
}

function updateJsonVersion(filePath, newVersion) {
  if (!fs.existsSync(filePath)) return;
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  data.version = newVersion;
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf8');
}

function main() {
  const versionData = JSON.parse(fs.readFileSync(versionPath, 'utf8'));
  const desktopVer = String(versionData.version || '2.5.1').trim().replace(/^v/, '');
  const mobileVer = String(versionData.mobileVersion || '1.1.1').trim().replace(/^v/, '');
  const mobileCode = parseVersionCode(mobileVer);

  updateJsonVersion(pkgPath, desktopVer);
  updateJsonVersion(mobilePkgPath, mobileVer);

  if (fs.existsSync(gradlePath)) {
    let gradle = fs.readFileSync(gradlePath, 'utf8');
    const nextGradle = gradle
      .replace(/versionCode\s+\d+/, `versionCode ${mobileCode}`)
      .replace(/versionName\s+"[^"]+"/, `versionName "${mobileVer}"`);
    if (nextGradle !== gradle) {
      fs.writeFileSync(gradlePath, nextGradle, 'utf8');
    }
  }

  console.log(
    `[sync-version] Desktop=${desktopVer}, Mobile=${mobileVer} (Android versionCode=${mobileCode})`
  );
}

main();
