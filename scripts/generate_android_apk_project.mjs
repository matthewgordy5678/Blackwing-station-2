#!/usr/bin/env node
/**
 * Generates the self-contained free Android APK project directory from server/apkBuilder.ts
 * so GitHub Actions (.github/workflows/build-blackwing-apk.yml) can compile an installable .apk for $0.
 */
import fs from 'node:fs';
import path from 'node:path';
import { buildFreeAndroidApkProjectFiles } from '../server/apkBuilder.ts';

const outDir = path.resolve(process.argv[2] || 'build/android-apk-project');
const hostedUrl = (
  process.env.STATION2_PUBLIC_URL ||
  'https://blackwing-station-2.ai.studio'
).trim();
const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
const versionName = typeof pkg.version === 'string' ? pkg.version : '2.4.0';

const files = buildFreeAndroidApkProjectFiles({
  appName: 'Blackwing Station 2',
  packageId: 'com.blackwing.station2',
  hostedUrl,
  versionName,
  versionCode: Math.max(1, Number(process.env.GITHUB_RUN_NUMBER || 10)),
});

fs.mkdirSync(outDir, { recursive: true });
for (const file of files) {
  const dest = path.resolve(outDir, file.archivePath);
  if (!dest.startsWith(outDir + path.sep)) {
    throw new Error(`Refusing unsafe archive path: ${file.archivePath}`);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, file.content);
}

console.log(`Generated Android APK project (${files.length} files) for ${hostedUrl} -> ${outDir}`);
