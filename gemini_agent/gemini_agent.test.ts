import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  BlackwingGeminiAdapter,
  FreeQuotaExceededError,
  PaidFallbackDisabledError,
  type GeminiClientTransport,
} from './geminiAdapter.ts';
import {
  BlackwingToolBridgeClient,
  DirectoryAccessPolicy,
  UNCONFIRMED_BRIDGE_CONTRACT,
  type BridgeTransport,
} from './toolBridgeClient.ts';

function createMockGeminiTransport(): GeminiClientTransport {
  return {
    async listModels() {
      return [
        { name: 'models/gemini-1.5-pro', supportedActions: ['generateContent'] },
        { name: 'models/gemini-4-carbon', supportedActions: ['generateContent'] },
        { name: 'models/gemini-4-neon', supportedActions: ['generateContent'] },
        { name: 'models/gemini-3.5-flash-lite', supportedActions: ['generateContent'] },
        { name: 'models/gemini-4-hydrogen', supportedActions: ['generateContent'] },
        { name: 'models/imagen-4.0-generate-001', supportedActions: ['predict'] },
      ];
    },
    async generateText({ model, prompt }) {
      return {
        text: `[mock:${model}] analyzed ${prompt.length} chars`,
        promptTokens: 50,
        outputTokens: 30,
      };
    },
  };
}

test('Gemini adapter discovers free-tier models and blocks deprecated/paid models under $0 policy', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-gemini-'));
  try {
    const adapter = new BlackwingGeminiAdapter({
      transport: createMockGeminiTransport(),
      ledgerFilePath: path.join(tmpDir, 'quota.json'),
      limits: {
        maxRequestsPerMinute: 2,
        maxRequestsPerDay: 3,
        maxEstimatedTokensPerDay: 500,
        allowPaidFallback: false,
      },
    });

    const discovery = await adapter.discoverModels();
    assert.equal(discovery.recommendedModel, 'gemini-4-hydrogen');
    assert.deepEqual(
      discovery.eligible.map((m) => m.name),
      ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    );
    assert.ok(discovery.rejected.some((m) => m.name === 'gemini-4-carbon'));
    assert.ok(discovery.rejected.some((m) => m.name === 'gemini-1.5-pro'));

    await assert.rejects(
      () => adapter.generate({ prompt: 'test', preferredModel: 'gemini-4-carbon' }),
      PaidFallbackDisabledError,
    );

    const r1 = await adapter.generate({ prompt: 'Inspect scr_parts header' });
    assert.equal(r1.model, 'gemini-4-hydrogen');
    assert.equal(r1.quotaRemainingToday, 2);

    await adapter.generate({ prompt: 'Inspect techsets manifest' });
    // Third call in same minute hits RPM safety cap — no paid fallback allowed
    await assert.rejects(
      () => adapter.generate({ prompt: 'Should stop at free RPM cap' }),
      FreeQuotaExceededError,
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Smart Free-Tier Model Switcher auto-rotates across free Gemini and Gemma models on 429 cooldown ($0 spend)', async () => {
  const attempted: string[] = [];
  let now = 1_700_000_000_000;
  const failoverTransport: GeminiClientTransport = {
    async listModels() {
      return [];
    },
    async generateText({ model }) {
      attempted.push(model);
      if (model === 'gemini-4-hydrogen' || model === 'gemini-3.5-flash-lite') {
        throw new Error(`429 RESOURCE_EXHAUSTED on ${model}`);
      }
      if (model === 'gemini-2.5-flash-lite' || model === 'gemini-2.5-flash') {
        throw new Error(`503 overloaded on ${model}`);
      }
      return {
        text: `--- a/sample.lua\n+++ b/sample.lua\n@@ -1 +1 @@\n-bad\n+good (${model})`,
        promptTokens: 40,
        outputTokens: 25,
      };
    },
  };

  const adapter = new BlackwingGeminiAdapter({
    transport: failoverTransport,
    nowFn: () => now,
  });

  // Paid model requests are still strictly blocked
  await assert.rejects(
    () => adapter.generateWithFreeFailover({ prompt: 'patch', preferredModel: 'gemini-4-neon' }),
    PaidFallbackDisabledError,
  );

  const res = await adapter.generateWithFreeFailover({
    prompt: 'Generate unified diff patch for BO7 blocker',
  });
  assert.equal(res.model, 'gemma-4-31b-it');
  assert.equal(res.switchedFrom.length, 4);
  assert.deepEqual(attempted, [
    'gemini-4-hydrogen',
    'gemini-3.5-flash-lite',
    'gemini-2.5-flash-lite',
    'gemini-2.5-flash',
    'gemma-4-31b-it',
  ]);

  // Cooldown pool shows failed models in cooldown and gemma-4-31b-it ready
  const pool = adapter.getFreeRotationPool();
  assert.equal(pool.find((s) => s.model === 'gemini-4-hydrogen')?.status, 'cooldown');
  assert.equal(pool.find((s) => s.model === 'gemma-4-31b-it')?.status, 'ready');

  // Next call skips cooled-down models directly to gemma-4-31b-it
  const res2 = await adapter.generateWithFreeFailover({ prompt: 'second call' });
  assert.equal(res2.model, 'gemma-4-31b-it');
  assert.equal(res2.switchedFrom.length, 0);

  // After 61 seconds, cooldown expires and gemini-4-hydrogen is ready again
  now += 61_000;
  assert.equal(
    adapter.getFreeRotationPool().find((s) => s.model === 'gemini-4-hydrogen')?.status,
    'ready',
  );
});

test('DirectoryAccessPolicy enforces Anti-approved C:, D:, E:, F:, and Google Drive roots and blocks traversal/secrets', () => {
  const policy = new DirectoryAccessPolicy([
    {
      id: 'bo7-kronos-c',
      label: 'BO7 Kronos Primary Workspace',
      drive: 'C:',
      rootPath: 'C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center',
      access: 'read-and-stage-patches',
      enabled: true,
    },
    {
      id: 'bo7-dumps-d',
      label: 'Dumps Archive',
      drive: 'D:',
      rootPath: 'D:\\BlackwingDumps',
      access: 'read-only',
      enabled: true,
    },
    {
      id: 'bo3-source-e',
      label: 'BO3 Map Source',
      drive: 'E:',
      rootPath: 'E:\\BO3_Maps\\Mustafar',
      access: 'read-only',
      enabled: true,
    },
    {
      id: 'builds-f',
      label: 'Staged Builds',
      drive: 'F:',
      rootPath: 'F:\\BlackwingStaging',
      access: 'read-and-stage-patches',
      enabled: true,
    },
    {
      id: 'gdrive-shared',
      label: 'Blackwing Shared Drive',
      drive: 'GOOGLE_DRIVE',
      rootPath: 'G:\\My Drive\\Blackwing_2_0',
      access: 'read-only',
      enabled: true,
    },
  ]);

  assert.equal(
    policy.validatePath('C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center\\README.md', 'read').allowed,
    true,
  );
  assert.equal(policy.validatePath('D:\\BlackwingDumps\\scr_parts.txt', 'read').allowed, true);
  assert.equal(policy.validatePath('E:\\BO3_Maps\\Mustafar\\zone.txt', 'read').allowed, true);
  assert.equal(policy.validatePath('F:\\BlackwingStaging\\patch.ts', 'stage-patch').allowed, true);
  assert.equal(policy.validatePath('G:\\My Drive\\Blackwing_2_0\\handoff.md', 'read').allowed, true);

  // Traversal outside approved root
  assert.equal(
    policy.validatePath('C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center\\..\\..\\cod25\\secret.txt', 'read').allowed,
    false,
  );
  // Secret file inside approved root
  assert.equal(
    policy.validatePath('C:\\BO7 Kronos\\integrations\\blackwing-blocker-command-center\\.env', 'read').allowed,
    false,
  );
  // Write attempt on read-only Google Drive root
  assert.equal(
    policy.validatePath('G:\\My Drive\\Blackwing_2_0\\handoff.md', 'stage-patch').allowed,
    false,
  );
  // Stock binary protection
  assert.equal(
    policy.validatePath('F:\\BlackwingStaging\\zm_sat_scarab.ff', 'stage-patch').allowed,
    false,
  );
});

test('Tool Bridge client supports bounded file reads, code search, staged patches, allowlisted tests, checkpointing, and mock remote tasks', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-bridge-'));
  try {
    const repoDir = path.join(tmpRoot, 'workspace');
    const stagingDir = path.join(tmpRoot, 'staged_patches');
    const checkpointDir = path.join(tmpRoot, 'checkpoints');
    fs.mkdirSync(repoDir, { recursive: true });

    const sampleFile = path.join(repoDir, 'sample.ts');
    fs.writeFileSync(sampleFile, 'export const MAP_GATE = "navmesh";\nexport const VERSION = "0.3.3";\n', 'utf8');
    fs.writeFileSync(path.join(repoDir, '.env'), 'GEMINI_API_KEY=do_not_expose\n', 'utf8');

    const policy = new DirectoryAccessPolicy([
      {
        id: 'local-test-root',
        label: 'Local Test Workspace',
        drive: 'LOCAL_POSIX',
        rootPath: repoDir,
        access: 'read-and-stage-patches',
        enabled: true,
      },
    ]);

    // 1. Unconfirmed contract MUST block remote calls rather than fabricating endpoints
    const unconfirmedClient = new BlackwingToolBridgeClient({
      policy,
      stagingDir,
      checkpointDir,
      contract: UNCONFIRMED_BRIDGE_CONTRACT,
    });
    await assert.rejects(() => unconfirmedClient.pollNextTask(), /NEEDS_ANTI_CONFIRMATION/);

    // 2. Confirmed mock bridge transport exercises task polling, messaging, knowledge, and completion
    const sentRequests: Array<{ method: string; path: string }> = [];
    const mockTransport: BridgeTransport = {
      async request({ method, path: reqPath }) {
        sentRequests.push({ method, path: reqPath });
        if (reqPath.startsWith('/bridge/tasks/next')) {
          return {
            ok: true,
            status: 200,
            data: {
              task: {
                id: 'task-nav-01',
                title: 'Validate scr_parts tile strides',
                blockerRank: 6,
                assignedAgent: 'gemini-dev-agent',
                priority: 'high',
                status: 'queued',
              },
            } as never,
          };
        }
        if (reqPath.startsWith('/bridge/tasks/')) {
          return { ok: true, status: 200, data: { accepted: true } as never };
        }
        if (reqPath.startsWith('/bridge/messages')) {
          return {
            ok: true,
            status: 200,
            data: {
              id: 'msg-1',
              fromAgent: 'gemini-dev-agent',
              toAgent: 'Muse',
              channel: 'compiler',
              subject: 'scr_parts patch staged',
              body: 'Patch staged for independent review.',
              createdAt: '2026-12-14T00:00:00Z',
            } as never,
          };
        }
        if (reqPath.startsWith('/bridge/knowledge')) {
          return {
            ok: true,
            status: 200,
            data: {
              articles: [
                {
                  id: 'kb-1',
                  title: 'BO7 Kronos Latched Dvar Rule',
                  category: 'runtime',
                  summary: 'Use Dvar.SetDvarInt instead of Dvar.SetDvarString for integer dvars.',
                },
              ],
            } as never,
          };
        }
        return { ok: false, status: 404, error: 'Not found' };
      },
    };

    const client = new BlackwingToolBridgeClient({
      policy,
      stagingDir,
      checkpointDir,
      approvedTests: [
        {
          id: 'node-version-smoke',
          description: 'Safe allowlisted Node runtime check',
          executable: process.execPath,
          args: ['-e', 'console.log("approved-test-ok")'],
          cwd: repoDir,
          timeoutMs: 5000,
        },
      ],
      contract: {
        contractStatus: 'CONFIRMED_BY_ANTI',
        baseUrlEnvVar: 'BLACKWING_TOOL_BRIDGE_URL',
        authTokenEnvVar: 'BLACKWING_TOOL_BRIDGE_TOKEN',
        authHeaderScheme: 'Authorization: Bearer <token>',
        endpoints: {
          agentHeartbeat: '/bridge/heartbeat',
          pollTasks: '/bridge/tasks/next',
          completeTask: '/bridge/tasks/:taskId/complete',
          sendAgentMessage: '/bridge/messages',
          fetchInbox: '/bridge/inbox',
          sharedKnowledgeSearch: '/bridge/knowledge',
        },
      },
      transport: mockTransport,
    });

    // Listing omits .env automatically
    const listing = client.listApprovedDirectory(repoDir);
    assert.deepEqual(listing, [{ name: 'sample.ts', type: 'file' }]);

    // Bounded read & search
    const slice = client.readFileSlice(sampleFile, 1, 10);
    assert.match(slice.content, /MAP_GATE/);
    const search = client.searchSourceCode(repoDir, '0.3.3');
    assert.equal(search.length, 1);
    assert.equal(search[0].line, 2);

    // Stage patch without touching original file
    const originalBefore = fs.readFileSync(sampleFile, 'utf8');
    const staged = client.stagePatch({
      targetFile: sampleFile,
      proposedContent: 'export const MAP_GATE = "navmesh";\nexport const VERSION = "0.3.4-staged";\n',
      summary: 'Bump staged test fixture',
    });
    assert.equal(fs.readFileSync(sampleFile, 'utf8'), originalBefore);
    assert.equal(fs.existsSync(staged.patchFilePath), true);
    assert.match(fs.readFileSync(staged.patchFilePath, 'utf8'), /\+export const VERSION = "0\.3\.4-staged";/);

    // Allowlisted test succeeds; unapproved test ID is rejected
    const testResult = await client.runApprovedTest('node-version-smoke');
    assert.equal(testResult.ok, true);
    assert.match(testResult.stdout, /approved-test-ok/);
    await assert.rejects(() => client.runApprovedTest('rm-rf-anything'), /allowlist/i);

    // Checkpoint persistence & recovery
    client.getCheckpointManager().save({
      sessionId: 'sess-nav-01',
      taskId: 'task-nav-01',
      blockerRank: 6,
      stage: 'patch_staged',
      notes: ['Staged patch for Anti & Muse review'],
      stagedPatchIds: [staged.patchId],
      updatedAt: '2026-12-14T12:00:00.000Z',
    });
    const recovered = client.getCheckpointManager().load('sess-nav-01');
    assert.equal(recovered?.stage, 'patch_staged');
    assert.deepEqual(recovered?.stagedPatchIds, [staged.patchId]);

    // Mock remote task lifecycle
    const task = await client.pollNextTask();
    assert.equal(task?.id, 'task-nav-01');
    const kb = await client.querySharedKnowledge('dvar');
    assert.equal(kb.length, 1);
    const msg = await client.sendAgentMessage({
      toAgent: 'Muse',
      channel: 'compiler',
      subject: 'Patch ready',
      body: 'Ready for review',
      requiresSecurityReview: false,
    });
    assert.equal(msg.toAgent, 'Muse');
    const completion = await client.reportTaskCompletion({
      taskId: task!.id,
      status: 'staged_for_review',
      summary: 'Staged navmesh regression patch',
      stagedPatchIds: [staged.patchId],
      testSummary: '1/1 allowlisted test passed',
    });
    assert.equal(completion.accepted, true);
    assert.equal(sentRequests.length, 4);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
