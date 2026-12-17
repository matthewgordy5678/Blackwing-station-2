#!/usr/bin/env node
/**
 * Post-deploy canary health verification for Blackwing Station 2.
 * Fails non-zero if /api/health or /api/command-center/update-hub fail,
 * allowing GitHub Actions to immediately roll back Cloud Run traffic.
 */
const targetBase = (process.argv[2] || '').trim().replace(/\/+$/, '');

if (!targetBase || !targetBase.startsWith('https://')) {
  console.error('Expected an HTTPS canary deployment URL as argv[2].');
  process.exit(1);
}

async function checkEndpoint(pathname) {
  const url = `${targetBase}${pathname}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`${pathname} returned HTTP ${res.status}`);
  }
  const json = await res.json();
  if (!json || json.ok === false) {
    throw new Error(`${pathname} reported ok=false`);
  }
  return json;
}

async function main() {
  const maxAttempts = 5;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      await checkEndpoint('/api/health');
      const hub = await checkEndpoint('/api/command-center/update-hub');
      if (hub.zeroAdditionalSpendEnforced !== true) {
        throw new Error('Zero additional spending safeguard check failed on canary.');
      }
      console.log(`CANARY_HEALTH_OK (attempt ${attempt}/${maxAttempts}) -> ${targetBase}`);
      process.exit(0);
    } catch (err) {
      console.error(`Attempt ${attempt}/${maxAttempts} failed:`, err instanceof Error ? err.message : err);
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 3000));
      }
    }
  }
  process.exit(1);
}

main();
