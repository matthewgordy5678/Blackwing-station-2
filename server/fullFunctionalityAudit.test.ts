import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCommandCenterApp } from '../server.ts';
import { buildIndependentMapSolverKit } from '../compiler_tools/independentMapSolver.ts';
import { createInitialWorkspaceState } from '../src/data/blackwingData.ts';

test('Full Functionality Upgrade End-to-End Audit: Auth Enforcement, Corrected Solver Kit, PC Safety, Update Hub, AI Collective & Ollama Exclusion', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const prevDeploySha = process.env.STATION2_DEPLOY_SHA;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-full-audit-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'audit-owner-secret-token';
  process.env.NODE_ENV = 'test';
  process.env.STATION2_DEPLOY_SHA = 'abc1234deadb';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const authHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'audit-owner-secret-token',
  };

  try {
    // 1. Workspace state GET + auth-guarded PUT
    const stateGet = await fetch(`${baseUrl}/api/state`);
    assert.equal(stateGet.status, 200);
    const stateUnauthPut = await fetch(`${baseUrl}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ state: createInitialWorkspaceState() }),
    });
    assert.equal(stateUnauthPut.status, 401);
    const stateAuthPut = await fetch(`${baseUrl}/api/state`, {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({ state: createInitialWorkspaceState() }),
    });
    assert.equal(stateAuthPut.status, 200);

    // 2. Corrected Solver Kit (Section 5: safety, read-only preview, SHA-256 rollback, no unverified Lua commands, experimental labels, no false native load claim)
    const kitRes = await fetch(`${baseUrl}/api/blockers/solve-kit?mapId=bw_test_original_01`);
    assert.equal(kitRes.status, 200);
    const kitJson = (await kitRes.json()) as {
      ok: boolean;
      kit: ReturnType<typeof buildIndependentMapSolverKit>;
    };
    assert.equal(kitJson.ok, true);
    assert.equal(kitJson.kit.independentNativeLoadVerified, false);
    assert.equal(kitJson.kit.verifiedAgainstLiveBo7, false);
    assert.equal(kitJson.kit.rule001Verified, true);
    assert.equal(kitJson.kit.zeroSpendLocked, true);

    const zoneArtifact = kitJson.kit.artifacts.find((a) => a.path.endsWith('.zone.json'));
    assert.ok(zoneArtifact);
    const zoneParsed = JSON.parse(zoneArtifact.content) as Record<string, unknown>;
    assert.equal(zoneParsed.contractStatus, 'EXPERIMENTAL_UNVERIFIED_CONTRACT');
    assert.equal(zoneParsed.verifiedAgainstLiveBo7, false);
    assert.equal(zoneParsed.independentNativeLoadVerified, false);
    assert.equal(zoneParsed.requiresLiveBo7RuntimeEvidence, true);
    assert.equal('independentNativeLoad' in zoneParsed, false, 'Must NOT claim independentNativeLoad: true');

    const storageArtifact = kitJson.kit.artifacts.find((a) => a.path.endsWith('bw_compiler_storage_guard.ps1'));
    assert.ok(storageArtifact);
    assert.ok(storageArtifact.content.includes('[switch]$PreviewOnly'), 'Storage guard must support -PreviewOnly');
    assert.ok(storageArtifact.content.includes('[switch]$ApplyArchive'), 'Storage guard must require -ApplyArchive');
    assert.ok(storageArtifact.content.includes('$RollbackFromManifest'), 'Storage guard must support -RollbackFromManifest');
    assert.ok(storageArtifact.content.includes('Get-FileHash') && storageArtifact.content.includes('SHA256'), 'Storage guard must verify SHA-256 checksums');
    assert.equal(storageArtifact.content.includes('Move-Item -Path $file.FullName -Destination $dest -Force'), false, 'Must NOT use unsafe Move-Item -Force overwrite');
    const execLines = storageArtifact.content
      .split('\n')
      .filter((line) => !line.trim().startsWith('#'))
      .join('\n');
    assert.equal(/-Force\b/i.test(execLines), false, 'Executable PowerShell lines must not contain -Force overwrite flags');

    const luaArtifact = kitJson.kit.artifacts.find((a) => a.path.endsWith('bw_map_switcher_hook.lua'));
    assert.ok(luaArtifact);
    assert.equal(luaArtifact.content.includes('unload_custom_zone'), false, 'Must NOT include unverified unload_custom_zone command');
    assert.equal(luaArtifact.content.includes('Engine.Exec'), false, 'Must NOT invoke unverified Engine.Exec commands');
    assert.ok(luaArtifact.content.includes('EXPERIMENTAL_UNVERIFIED_CONTRACT'));

    const zipRes = await fetch(`${baseUrl}/api/blockers/solve-kit/download?mapId=bw_test_original_01`);
    assert.equal(zipRes.status, 200);
    const zipBytes = new Uint8Array(await zipRes.arrayBuffer());
    assert.equal(zipBytes[0], 0x50); // 'P'
    assert.equal(zipBytes[1], 0x4b); // 'K'

    // 3. AI Collective, Unified Command, Emergency Stop, Social Hub, and Strict Ollama Exclusion
    const meshSnapRes = await fetch(`${baseUrl}/api/ai-mesh/snapshot`);
    assert.equal(meshSnapRes.status, 200);
    const meshSnap = (await meshSnapRes.json()) as {
      policy?: { ollamaExcludedFromDev?: boolean };
      agents?: Array<{ id: string }>;
    };
    assert.ok(Array.isArray(meshSnap.agents) && meshSnap.agents.length > 0);
    assert.equal(meshSnap.policy?.ollamaExcludedFromDev, true);

    const cmdUnauth = await fetch(`${baseUrl}/api/ai-mesh/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ command: 'Check Nacht status', targetScope: 'all_authorized' }),
    });
    assert.equal(cmdUnauth.status, 401);

    const cmdAuth = await fetch(`${baseUrl}/api/ai-mesh/command`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ command: 'Audit Blocker #1 independent native load status', targetScope: 'all_authorized' }),
    });
    assert.equal(cmdAuth.status, 200);
    const cmdJson = (await cmdAuth.json()) as { ok: boolean; queuedAgentIds?: string[] };
    assert.equal(cmdJson.ok, true);
    assert.ok(!(cmdJson.queuedAgentIds ?? []).includes('local-ollama'), 'Ollama must NEVER be queued');

    const estopOn = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ active: true, reason: 'Audit test E-Stop' }),
    });
    assert.equal(estopOn.status, 200);
    const estopOff = await fetch(`${baseUrl}/api/ai-mesh/emergency-stop`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ active: false, reason: 'Clear audit E-Stop' }),
    });
    assert.equal(estopOff.status, 200);

    // Social DM + Ollama blocked
    const ollamaDm = await fetch(`${baseUrl}/api/social/dm`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ fromId: 'bw-muse', toId: 'local-ollama', content: 'Must be rejected' }),
    });
    assert.equal(ollamaDm.status, 400);

    const museToKilo = await fetch(`${baseUrl}/api/social/dm`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ fromId: 'bw-muse', toId: 'agent-kilo', content: 'Audit verify DM delivery' }),
    });
    assert.equal(museToKilo.status, 201);

    // 4. Game Development Center: Playtest Preflight + 14-point Honesty Guard + Extinction Center + IW6 Validator
    const preflightUnauth = await fetch(`${baseUrl}/api/playtest/preflight`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mapId: 'zm_factory', packNames: ['zm_factory'] }),
    });
    assert.equal(preflightUnauth.status, 401);

    const preflightAuth = await fetch(`${baseUrl}/api/playtest/preflight`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ mapId: 'zm_factory', packNames: ['zm_factory', 'bw_kronos_rules'] }),
    });
    assert.equal(preflightAuth.status, 200);

    // Honesty guard MUST block marking an item GREEN without owner confirmation & live evidence
    const fakeGreen = await fetch(`${baseUrl}/api/playtest/verify-item`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({
        itemId: 'ig-01-map-loads',
        status: 'GREEN',
        ownerConfirmed: false,
        runtimeEvidenceNote: 'short',
      }),
    });
    assert.equal(fakeGreen.status, 400);

    const extCenter = await fetch(`${baseUrl}/api/command-center/extinction-center`);
    assert.equal(extCenter.status, 200);
    const iw6Res = await fetch(`${baseUrl}/api/ghosts/validate-iw6`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ ghostsDir: '' }),
    });
    assert.equal(iw6Res.status, 200);

    // 5. PC Connectivity & Strict Command Safety (No unrestricted commands; honest 409 when PC offline)
    const pcStatusRes = await fetch(`${baseUrl}/api/command-center/pc`);
    assert.equal(pcStatusRes.status, 200);

    // Arbitrary / invalid command rejected with 400
    const badPcCmd = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ commandKey: 'rm_rf_everything' }),
    });
    assert.equal(badPcCmd.status, 400);

    // Game launch control when PC Bridge is offline MUST return 409 (honest offline guard)
    const offlineLaunch = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'launch_kronus_mod' }),
    });
    assert.equal(offlineLaunch.status, 409);

    // 6. Update System (Actual Commit SHA display, Quick Update, Full Update, Repair & Sync, Auto-Update toggle, Rollback)
    const updGet = await fetch(`${baseUrl}/api/command-center/update-hub`);
    assert.equal(updGet.status, 200);
    const updJson = (await updGet.json()) as {
      ok: boolean;
      cicd?: { currentCommitSha?: string | null; activeRevision?: string | null };
    };
    assert.equal(updJson.ok, true);
    assert.equal(updJson.cicd?.currentCommitSha, 'abc1234deadb');

    const updUnauth = await fetch(`${baseUrl}/api/command-center/update-hub`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'quick_sync' }),
    });
    assert.equal(updUnauth.status, 401);

    for (const mode of ['quick_sync', 'full_update', 'repair_and_sync'] as const) {
      const r = await fetch(`${baseUrl}/api/command-center/update-hub`, {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({ mode }),
      });
      assert.equal(r.status, 200, `Update Hub mode ${mode} must succeed when authenticated`);
    }

    const autoToggle = await fetch(`${baseUrl}/api/command-center/update-hub/auto`, {
      method: 'PATCH',
      headers: authHeaders,
      body: JSON.stringify({ autoSyncEnabled: false }),
    });
    assert.equal(autoToggle.status, 200);

    const checkVersion = await fetch(`${baseUrl}/api/command-center/cicd/check-version`, {
      method: 'POST',
      headers: authHeaders,
    });
    assert.equal(checkVersion.status, 200);

    const rollbackRes = await fetch(`${baseUrl}/api/command-center/cicd/rollback`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ targetRevision: 'rev-abc1234d' }),
    });
    assert.equal(rollbackRes.status, 200);

    // 7. Static Frontend UI Regression Check: No active UI Ollama dropdown options remain
    const uiFilesToCheck = [
      'src/components/UnifiedOwnerCommandBar.tsx',
      'src/components/KnowledgeRepairForecastPanel.tsx',
      'src/components/UniversalAiMeshPanel.tsx',
    ];
    for (const rel of uiFilesToCheck) {
      const text = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      assert.equal(
        text.includes('value="local-ollama"') || text.includes('value="ollama"'),
        false,
        `${rel} must not expose Ollama as an active UI selector option`,
      );
    }
  } finally {
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevDeploySha === undefined) delete process.env.STATION2_DEPLOY_SHA;
    else process.env.STATION2_DEPLOY_SHA = prevDeploySha;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
