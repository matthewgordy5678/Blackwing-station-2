import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { createCommandCenterApp } from '../server.ts';

function extractZipEntries(zipBuf: Buffer): Record<string, string> {
  const entries: Record<string, string> = {};
  let offset = 0;
  while (offset + 30 <= zipBuf.length) {
    const sig = zipBuf.readUInt32LE(offset);
    if (sig !== 0x04034b50) break;
    const method = zipBuf.readUInt16LE(offset + 8);
    const compSize = zipBuf.readUInt32LE(offset + 18);
    const nameLen = zipBuf.readUInt16LE(offset + 26);
    const extraLen = zipBuf.readUInt16LE(offset + 28);
    const nameStart = offset + 30;
    const name = zipBuf.subarray(nameStart, nameStart + nameLen).toString('utf8');
    const dataStart = nameStart + nameLen + extraLen;
    const raw = zipBuf.subarray(dataStart, dataStart + compSize);
    const contentBuf = method === 8 ? zlib.inflateRawSync(raw) : raw;
    entries[name] = contentBuf.toString('utf8');
    offset = dataStart + compSize;
  }
  return entries;
}

test('One-Click Windows PC Bridge (.exe) Wizard: ZIP Integrity, Credential Safety, Single-Instance Mutex, Rollback & Live E2E Connection Test', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-pc-wizard-'));
  const secretToken = 'wizard-owner-secret-token-never-embed';
  process.env.COMMAND_CENTER_WRITE_TOKEN = secretToken;
  process.env.NODE_ENV = 'test';

  const app = createCommandCenterApp(process.cwd(), tmpDir);
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const { port } = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${port}`;
  const authHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': secretToken,
  };

  try {
    // 1. Offline status is strictly honest
    const statusRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/status`);
    assert.equal(statusRes.status, 200);
    const statusJson = (await statusRes.json()) as {
      ok: boolean;
      pcConnected: boolean;
      liveWindowsExecutionVerified: boolean;
      reusesExistingInfrastructure: boolean;
      introducesNewGateway: boolean;
      checkpoints: Array<{ id: string; status: string }>;
    };
    assert.equal(statusJson.ok, true);
    assert.equal(statusJson.pcConnected, false);
    assert.equal(statusJson.liveWindowsExecutionVerified, false);
    assert.equal(statusJson.reusesExistingInfrastructure, true);
    assert.equal(statusJson.introducesNewGateway, false);
    assert.equal(statusJson.checkpoints.length, 6);

    // 2. Manifest exposes all 8 Windows EXE wizard files (including Read-Only Preview) & SHA-256 hashes
    const manifestRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/manifest`);
    assert.equal(manifestRes.status, 200);
    const manifestJson = (await manifestRes.json()) as {
      ok: boolean;
      exeFileName: string;
      introducesNewGateway: boolean;
      ollamaExcluded: boolean;
      zeroSpendLocked: boolean;
      rule001Preserved: boolean;
      files: Array<{ archivePath: string; sha256: string; bytes: number }>;
    };
    assert.equal(manifestJson.ok, true);
    assert.equal(manifestJson.exeFileName, 'BlackwingPCBridge.exe');
    assert.equal(manifestJson.introducesNewGateway, false);
    assert.equal(manifestJson.ollamaExcluded, true);
    assert.equal(manifestJson.zeroSpendLocked, true);
    assert.equal(manifestJson.rule001Preserved, true);
    assert.equal(manifestJson.files.length, 8);
    const names = manifestJson.files.map((f) => f.archivePath);
    assert.ok(names.includes('BlackwingPCBridge_Install_And_Build_EXE.cmd'));
    assert.ok(names.includes('BlackwingPCBridge_Preview.cmd'));
    assert.ok(names.includes('bw_pc_bridge_wizard.ps1'));
    assert.ok(names.includes('BlackwingPCBridge.cs'));
    assert.ok(names.includes('bw_pc_command_bridge.py'));
    assert.ok(names.includes('bw_pc_bridge_rollback.ps1'));
    assert.ok(names.includes('BlackwingPCBridge_Rollback.cmd'));
    assert.ok(names.includes('README_WINDOWS_EXE_WIZARD.md'));

    // 2b. Independent 15-point P0 audit passes 15/15
    const auditRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/audit`);
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as {
      ok: boolean;
      audit: { allChecksPassed: boolean; passedCount: number; totalChecks: number; bridgeVersion: string };
    };
    assert.equal(auditJson.ok, true);
    assert.equal(auditJson.audit.allChecksPassed, true);
    assert.equal(auditJson.audit.passedCount, 15);
    assert.equal(auditJson.audit.totalChecks, 15);
    assert.equal(auditJson.audit.bridgeVersion, '2.6.0');

    // 3. ZIP download extractability, SHA-256 match, ZERO embedded secrets, single-instance mutex, csc.exe build, auto-start & rollback
    const zipRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/download`);
    assert.equal(zipRes.status, 200);
    assert.equal(zipRes.headers.get('content-type'), 'application/zip');
    const zipBuf = Buffer.from(await zipRes.arrayBuffer());
    const extracted = extractZipEntries(zipBuf);
    assert.equal(Object.keys(extracted).length, 8);

    // Verify every extracted file matches its manifest SHA-256 and contains zero hardcoded secret tokens
    for (const f of manifestJson.files) {
      const text = extracted[f.archivePath];
      assert.ok(typeof text === 'string' && text.length > 0, `Missing extracted file ${f.archivePath}`);
      const actualSha = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
      assert.equal(actualSha, f.sha256);
      assert.ok(!text.includes(secretToken), `Secret write token must NEVER appear in ${f.archivePath}`);
    }

    assert.match(extracted['BlackwingPCBridge.cs'], /BlackwingStation2PCBridge_SingleInstance/);
    assert.match(extracted['bw_pc_bridge_wizard.ps1'], /csc\.exe/);
    assert.match(extracted['bw_pc_bridge_wizard.ps1'], /Register-ScheduledTask/);
    assert.match(extracted['bw_pc_bridge_wizard.ps1'], /Resolve-ConfiguredNexusUrl/);
    assert.match(extracted['bw_pc_bridge_rollback.ps1'], /Get-FileHash/);
    assert.match(extracted['bw_pc_command_bridge.py'], /\/api\/command-center\/pc\/commands\/ack/);
    assert.doesNotMatch(extracted['bw_pc_command_bridge.py'], /ollama_list/i);

    // 4. E2E test requires Owner auth (401) and rejects honestly when PC offline (409)
    const unauthE2e = await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(unauthE2e.status, 401);

    const offlineE2e = await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(offlineE2e.status, 409);

    // 5. Simulate live Windows BlackwingPCBridge.exe connecting -> run E2E test -> ACK -> exit 0
    const telRes = await fetch(`${baseUrl}/api/command-center/pc/telemetry`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        bridgeHost: 'MATTHEW-WIN11-PC',
        bridgeVersion: '2.5.0-exe',
        platform: 'Windows-11',
        hardware: {
          cpuPercent: 22,
          ramUsedGb: 12,
          ramTotalGb: 48,
          gpuName: 'NVIDIA RTX 3060 12GB',
          gpuPercent: 14,
          vramUsedGb: 1.8,
          vramTotalGb: 12,
          cpuTempC: 50,
          gpuTempC: 45,
          disks: [
            { mount: 'C:\\', usedGb: 300, totalGb: 500, freeGb: 200 },
            { mount: 'D:\\', usedGb: 400, totalGb: 1000, freeGb: 600 },
          ],
        },
        buildLogs: [
          {
            timestamp: new Date().toISOString(),
            stream: 'compiler',
            level: 'info',
            message: 'Kronus linker initialized for bw_independent_original_01',
          },
        ],
      }),
    });
    assert.equal(telRes.status, 200);

    const startE2eRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(startE2eRes.status, 201);
    const startE2eJson = (await startE2eRes.json()) as {
      ok: boolean;
      reusedActiveCommand: boolean;
      command: { id: string; commandKey: string; lifecycleState: string };
    };
    assert.equal(startE2eJson.ok, true);
    assert.equal(startE2eJson.reusedActiveCommand, false);
    assert.equal(startE2eJson.command.commandKey, 'check_kronus_status');
    assert.equal(startE2eJson.command.lifecycleState, 'queued');

    // Re-triggering while active reuses existing command safely (zero duplicates)
    const reuseRes = await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({}),
    });
    assert.equal(reuseRes.status, 200);
    const reuseJson = (await reuseRes.json()) as { reusedActiveCommand: boolean; command: { id: string } };
    assert.equal(reuseJson.reusedActiveCommand, true);
    assert.equal(reuseJson.command.id, startE2eJson.command.id);

    // PC Bridge polls + ACKs -> executing
    await fetch(`${baseUrl}/api/command-center/pc/commands/pending`, { headers: authHeaders });
    await fetch(`${baseUrl}/api/command-center/pc/commands/ack`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        commandId: startE2eJson.command.id,
        bridgeHost: 'MATTHEW-WIN11-PC',
        note: 'BlackwingPCBridge.exe acknowledged E2E check',
      }),
    });

    const midPoll = (await (
      await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test/${startE2eJson.command.id}`)
    ).json()) as { lifecycleState: string; completed: boolean; passed: boolean };
    assert.equal(midPoll.lifecycleState, 'executing');
    assert.equal(midPoll.completed, false);
    assert.equal(midPoll.passed, false);

    // PC Bridge reports genuine exitCode 0 -> succeeded
    await fetch(`${baseUrl}/api/command-center/pc/commands/result`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        commandId: startE2eJson.command.id,
        exitCode: 0,
        bridgeHost: 'MATTHEW-WIN11-PC',
        output: '{"kronusLauncherStatus":"stopped","bo7Running":false}',
      }),
    });

    const finalPoll = (await (
      await fetch(`${baseUrl}/api/command-center/pc/wizard/e2e-test/${startE2eJson.command.id}`)
    ).json()) as {
      lifecycleState: string;
      completed: boolean;
      passed: boolean;
      wizard: { liveWindowsExecutionVerified: boolean; checkpoints: Array<{ id: string; status: string }> };
    };
    assert.equal(finalPoll.lifecycleState, 'succeeded');
    assert.equal(finalPoll.completed, true);
    assert.equal(finalPoll.passed, true);
    assert.equal(finalPoll.wizard.liveWindowsExecutionVerified, true);
    assert.equal(finalPoll.wizard.checkpoints.find((c) => c.id === 'pc_telemetry')?.status, 'verified');
    assert.equal(finalPoll.wizard.checkpoints.find((c) => c.id === 'command_roundtrip')?.status, 'verified');
    assert.equal(finalPoll.wizard.checkpoints.find((c) => c.id === 'compilation_logs')?.status, 'verified');
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});
