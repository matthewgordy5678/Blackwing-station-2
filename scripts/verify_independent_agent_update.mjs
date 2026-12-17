#!/usr/bin/env node
/**
 * Blackwing Station 2 — Autonomous Agent Pre-Push & Independent Deploy Verifier ($0)
 * Allows Muse, Kilo, Codex, Claude, Antigravity, Big Pickle, Iceman, ChatGPT, or any
 * newly discovered T3 agent to verify a Station 2 update cleanly WITHOUT Google AI Studio or Gemini.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const steps = [
  { name: 'TypeScript Lint (tsc --noEmit)', cmd: 'npm', args: ['run', 'lint'] },
  { name: 'Full Backend & Security Test Suite', cmd: 'npm', args: ['test'] },
  { name: 'Production Frontend Build', cmd: 'npm', args: ['run', 'build'] },
  {
    name: 'Node 22 Native Server Boot Check',
    cmd: 'node',
    args: ['-e', "import('./server.ts').then(() => { console.log('NODE22_NATIVE_OK'); process.exit(0); })"],
  },
];

if (process.env.ALLOW_PAID_FALLBACK === 'true') {
  console.error('BLOCKED: ALLOW_PAID_FALLBACK must never be true ($0 additional spend policy).');
  process.exit(1);
}

const requiredFiles = [
  '.github/workflows/blackwing-station2-cicd.yml',
  '.github/workflows/build-blackwing-apk.yml',
  'Dockerfile',
  'scripts/verify_deployment_health.mjs',
  'scripts/windows/install_station2_independent_host.ps1',
  'scripts/windows/station2_auto_updater.ps1',
  'scripts/windows/start_secure_tunnel.ps1',
];

for (const rel of requiredFiles) {
  if (!fs.existsSync(path.resolve(rel))) {
    console.error(`MISSING REQUIRED INDEPENDENT-OPS FILE: ${rel}`);
    process.exit(1);
  }
}

for (const step of steps) {
  console.log(`\n==> Running: ${step.name}`);
  execFileSync(step.cmd, step.args, {
    stdio: 'inherit',
    env: { ...process.env, ALLOW_PAID_FALLBACK: 'false' },
  });
}

console.log('\nALL INDEPENDENT AGENT VERIFICATION CHECKS PASSED ($0 spend, ready for routine auto-deploy).');
