import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createCommandCenterApp } from '../server.ts';

test('Master Functionality E2E: PC Bridge 4-State Lifecycle, Approval Dispatch, Coordinator Failover, Codex 1-30 Honesty, Blocker Doctor Real Logs, Solver Kit Audit & Restart Persistence', async () => {
  const prevWriteToken = process.env.COMMAND_CENTER_WRITE_TOKEN;
  const prevNodeEnv = process.env.NODE_ENV;
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-master-e2e-'));
  process.env.COMMAND_CENTER_WRITE_TOKEN = 'master-owner-secret-token';
  process.env.NODE_ENV = 'test';

  const authHeaders = {
    'Content-Type': 'application/json',
    'x-blackwing-write-token': 'master-owner-secret-token',
  };

  let app = createCommandCenterApp(process.cwd(), tmpDir);
  let server = app.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  let { port } = server.address() as { port: number };
  let baseUrl = `http://127.0.0.1:${port}`;

  let checkCmdId = '';
  let launchCmdId = '';
  let diagId = '';

  try {
    // 1. Live PC Bridge multi-drive telemetry (C:, D:, E:, F:) & real compiler log ingestion
    const telRes = await fetch(`${baseUrl}/api/command-center/pc/telemetry`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        bridgeHost: 'BLACKWING-WIN11-RTX3060',
        bridgeVersion: '2.5.0',
        platform: 'Windows-11-10.0.22631',
        hardware: {
          cpuPercent: 28,
          ramUsedGb: 14.2,
          ramTotalGb: 32,
          gpuName: 'NVIDIA GeForce RTX 3060',
          gpuPercent: 18,
          vramUsedGb: 2.1,
          vramTotalGb: 12,
          cpuTempC: 54,
          gpuTempC: 49,
          disks: [
            { mount: 'C:\\', usedGb: 412, totalGb: 500, freeGb: 88 },
            { mount: 'D:\\', usedGb: 910, totalGb: 1000, freeGb: 90 },
            { mount: 'E:\\', usedGb: 120, totalGb: 1000, freeGb: 880 },
            { mount: 'F:\\', usedGb: 210, totalGb: 2000, freeGb: 1790 },
          ],
        },
        buildLogs: [
          {
            timestamp: new Date().toISOString(),
            stream: 'compiler',
            level: 'error',
            message: 'ERROR: ENOSPC: no space left on device while writing xpak_bw_independent_original_01.xpak',
          },
        ],
      }),
    });
    assert.equal(telRes.status, 200);
    const telJson = (await telRes.json()) as {
      ok: boolean;
      pc: { connected: boolean; hardware: { disks: Array<{ mount: string }> }; buildLogs: Array<{ message: string }> };
    };
    assert.equal(telJson.ok, true);
    assert.equal(telJson.pc.connected, true);
    assert.equal(telJson.pc.hardware.disks.length, 4);
    assert.equal(telJson.pc.buildLogs.length, 1);

    // 2. Game-control read-only command lifecycle: queued -> duplicate 409 -> ack (executing) -> result (succeeded)
    const checkRes = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'check_kronus_status' }),
    });
    assert.equal(checkRes.status, 201);
    const checkJson = (await checkRes.json()) as {
      ok: boolean;
      lifecycleState: string;
      command: { id: string; commandKey: string; lifecycleState: string };
    };
    assert.equal(checkJson.ok, true);
    assert.equal(checkJson.command.commandKey, 'check_kronus_status');
    assert.equal(checkJson.command.lifecycleState, 'queued');
    checkCmdId = checkJson.command.id;

    // Duplicate prevention while active
    const dupRes = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'check_kronus_status' }),
    });
    assert.equal(dupRes.status, 409);

    // PC Bridge polls pending and explicitly ACKs command
    const pollRes = await fetch(`${baseUrl}/api/command-center/pc/commands/pending`, { headers: authHeaders });
    assert.equal(pollRes.status, 200);
    const pollJson = (await pollRes.json()) as { commands: Array<{ id: string; lifecycleState: string }> };
    assert.ok(pollJson.commands.some((c) => c.id === checkCmdId && c.lifecycleState === 'executing'));

    const ackRes = await fetch(`${baseUrl}/api/command-center/pc/commands/ack`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        commandId: checkCmdId,
        bridgeHost: 'BLACKWING-WIN11-RTX3060',
        note: 'Probing Kronus & BO7 processes on Windows PC',
      }),
    });
    assert.equal(ackRes.status, 200);
    const ackJson = (await ackRes.json()) as { command: { lifecycleState: string; acknowledgedAt: string; bridgeHost: string } };
    assert.equal(ackJson.command.lifecycleState, 'executing');
    assert.ok(ackJson.command.acknowledgedAt);
    assert.equal(ackJson.command.bridgeHost, 'BLACKWING-WIN11-RTX3060');

    // PC Bridge returns genuine exitCode 0 result -> succeeded
    const resOk = await fetch(`${baseUrl}/api/command-center/pc/commands/result`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        commandId: checkCmdId,
        exitCode: 0,
        bridgeHost: 'BLACKWING-WIN11-RTX3060',
        output: '{"kronusLauncherStatus":"stopped","bo7Running":false}',
      }),
    });
    assert.equal(resOk.status, 200);
    const resOkJson = (await resOk.json()) as { command: { lifecycleState: string; exitCode: number } };
    assert.equal(resOkJson.command.lifecycleState, 'succeeded');
    assert.equal(resOkJson.command.exitCode, 0);

    // Failed command lifecycle -> failed
    const failQueue = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ commandKey: 'git_status' }),
    });
    assert.equal(failQueue.status, 201);
    const failQueueJson = (await failQueue.json()) as { command: { id: string } };
    const failResult = await fetch(`${baseUrl}/api/command-center/pc/commands/result`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        commandId: failQueueJson.command.id,
        exitCode: 128,
        output: '',
        error: 'fatal: not a git repository',
      }),
    });
    assert.equal(failResult.status, 200);
    const failResultJson = (await failResult.json()) as { command: { lifecycleState: string } };
    assert.equal(failResultJson.command.lifecycleState, 'failed');

    // 3. Approval-gated sensitive game control (launch_kronus_mod) + auto-dispatch on Owner approval
    const directUnapproved = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ commandKey: 'launch_kronus_mod' }),
    });
    assert.equal(directUnapproved.status, 403);

    const launchReq = await fetch(`${baseUrl}/api/command-center/pc/game-control`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ action: 'launch_kronus_mod' }),
    });
    assert.equal(launchReq.status, 201);
    const launchReqJson = (await launchReq.json()) as {
      ok: boolean;
      lifecycleState: string;
      approval: { id: string };
    };
    assert.equal(launchReqJson.lifecycleState, 'pending_approval');

    const decideRes = await fetch(`${baseUrl}/api/command-center/approvals/${launchReqJson.approval.id}/decide`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ decision: 'approved', note: 'Owner verified safe playtest' }),
    });
    assert.equal(decideRes.status, 200);
    const decideJson = (await decideRes.json()) as {
      ok: boolean;
      queuedPcCommand: { id: string; commandKey: string; lifecycleState: string; approvalId: string } | null;
    };
    assert.ok(decideJson.queuedPcCommand);
    assert.equal(decideJson.queuedPcCommand.commandKey, 'launch_kronus_mod');
    assert.equal(decideJson.queuedPcCommand.lifecycleState, 'queued');
    assert.equal(decideJson.queuedPcCommand.approvalId, launchReqJson.approval.id);
    launchCmdId = decideJson.queuedPcCommand.id;

    // Ollama strictly rejected from PC command allowlist
    const ollamaCmd = await fetch(`${baseUrl}/api/command-center/pc/commands`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ commandKey: 'ollama_list' }),
    });
    assert.equal(ollamaCmd.status, 400);

    // Bridge script contains v2.5.0 multi-drive & ACK endpoint and zero Ollama
    const scriptRes = await fetch(`${baseUrl}/api/command-center/pc/bridge-script`);
    assert.equal(scriptRes.status, 200);
    const scriptText = await scriptRes.text();
    assert.match(scriptText, /\/api\/command-center\/pc\/commands\/ack/);
    assert.match(scriptText, /shell=False/);
    assert.doesNotMatch(scriptText, /ollama_list/i);

    // 4. Coordinator Failover (Muse unavailable -> Kilo online) + Codex 1-30 strict active vs registered separation
    // Mark Kilo online via genuine PC bridge heartbeat (Muse remains offline!)
    const hbRes = await fetch(`${baseUrl}/api/ai-mesh/heartbeat`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        hostname: 'BLACKWING-WIN11-RTX3060',
        engines: [
          {
            agentId: 'agent-kilo',
            name: 'Kilo Code',
            protocol: 'bridge-poller',
            port: 3000,
            online: true,
            models: ['kilo-bridge'],
          },
        ],
      }),
    });
    assert.equal(hbRes.status, 200);

    // Assign a task explicitly to offline Muse, then trigger coordinator failover to online Kilo
    const createTaskRes = await fetch(`${baseUrl}/api/ai-mesh/chatgpt/assign`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mode: 'individual',
        title: 'Verify Havok collision tile manifest',
        description: 'Check missing tile count for bw_independent_original_01',
        targetAgentIds: ['bw-muse'],
        requiredCapability: 'compiler-debugging',
      }),
    });
    assert.equal(createTaskRes.status, 201);
    const createdTaskJson = (await createTaskRes.json()) as { createdTasks: Array<{ id: string }> };
    const museTaskId = createdTaskJson.createdTasks[0].id;

    const recoveryBefore = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery`);
    assert.equal(recoveryBefore.status, 200);
    const recoveryJson = (await recoveryBefore.json()) as {
      ok: boolean;
      ollamaExcluded: boolean;
      museAvailable: boolean;
      activeCoordinatorId: string | null;
      failoverActive: boolean;
      registeredIdentitiesCount: number;
      activeConnectedWorkersCount: number;
      codexSummary: { registeredCount: number; activeConnectedCount: number; offlineCount: number };
      codexRoster: Array<{ agentId: string; isActiveWorker: boolean }>;
    };
    assert.equal(recoveryJson.ok, true);
    assert.equal(recoveryJson.ollamaExcluded, true);
    assert.equal(recoveryJson.museAvailable, false);
    assert.equal(recoveryJson.activeCoordinatorId, 'agent-kilo');
    assert.equal(recoveryJson.failoverActive, true);
    assert.equal(recoveryJson.codexSummary.registeredCount, 30);
    // Strict honesty: offline Codex 1-30 identities are NEVER counted as active workers
    assert.equal(recoveryJson.codexSummary.activeConnectedCount, 0);
    assert.ok(recoveryJson.activeConnectedWorkersCount < recoveryJson.registeredIdentitiesCount);

    const failoverRes = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/failover`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ preferredCoordinatorId: 'agent-kilo' }),
    });
    assert.equal(failoverRes.status, 200);
    const failoverJson = (await failoverRes.json()) as {
      ok: boolean;
      failoverTargetId: string;
      reassignedTaskIds: string[];
    };
    assert.equal(failoverJson.ok, true);
    assert.equal(failoverJson.failoverTargetId, 'agent-kilo');
    assert.ok(failoverJson.reassignedTaskIds.includes(museTaskId));

    // Genuine Codex worker ACK updates lastAcknowledgedAt
    const codexAckRes = await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery/ack`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        agentId: 'bw-codex-1',
        taskId: museTaskId,
        note: 'Codex 1 acknowledged collision tile validation task',
      }),
    });
    assert.equal(codexAckRes.status, 200);
    const codexAckJson = (await codexAckRes.json()) as {
      ok: boolean;
      acknowledgedAt: string;
      snapshot: { codexRoster: Array<{ agentId: string; lastAcknowledgedAt: string | null }> };
    };
    assert.equal(codexAckJson.ok, true);
    const codex1Row = codexAckJson.snapshot.codexRoster.find((r) => r.agentId === 'bw-codex-1');
    assert.ok(codex1Row?.lastAcknowledgedAt);

    // 5. Blocker Doctor: real compiler log diagnosis (pasted Havok crash + live PC build logs)
    const havokDiagRes = await fetch(`${baseUrl}/api/blockers/diagnose-log`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        mapId: 'bw_independent_original_01',
        logText: 'FATAL EXCEPTION 0xc0000005 in BO7_HavokWorld: collision: 4 tiles were missing during clipmap init',
      }),
    });
    assert.equal(havokDiagRes.status, 201);
    const havokDiagJson = (await havokDiagRes.json()) as {
      ok: boolean;
      diagnosis: {
        id: string;
        firstFailingStage: string;
        matchedBlockerRank: number;
        neverMarksGreenFromReportOnly: boolean;
      };
    };
    assert.equal(havokDiagJson.ok, true);
    assert.equal(havokDiagJson.diagnosis.firstFailingStage, 'collision_havok');
    assert.equal(havokDiagJson.diagnosis.matchedBlockerRank, 2);
    assert.equal(havokDiagJson.diagnosis.neverMarksGreenFromReportOnly, true);
    diagId = havokDiagJson.diagnosis.id;

    // Live PC build logs diagnosis (pulling the ENOSPC log we streamed in step 1)
    const liveLogDiagRes = await fetch(`${baseUrl}/api/blockers/diagnose-log`, {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ useLivePcLogs: true }),
    });
    assert.equal(liveLogDiagRes.status, 201);
    const liveLogDiagJson = (await liveLogDiagRes.json()) as {
      ok: boolean;
      diagnosis: { source: string; firstFailingStage: string; matchedBlockerRank: number };
    };
    assert.equal(liveLogDiagJson.diagnosis.source, 'live_pc_build_logs');
    assert.equal(liveLogDiagJson.diagnosis.firstFailingStage, 'compiler_storage');
    assert.equal(liveLogDiagJson.diagnosis.matchedBlockerRank, 5);

    const diagOverviewRes = await fetch(`${baseUrl}/api/blockers/diagnostics`);
    assert.equal(diagOverviewRes.status, 200);
    const diagOverviewJson = (await diagOverviewRes.json()) as {
      ok: boolean;
      blockers: Array<{ rank: number }>;
      nativeWorldMilestone16Checks: Array<{ number: number }>;
    };
    assert.equal(diagOverviewJson.blockers.length, 12);
    assert.equal(diagOverviewJson.nativeWorldMilestone16Checks.length, 16);

    // 6. Independent programmatic Solver Kit safety & honesty audit
    const auditRes = await fetch(`${baseUrl}/api/blockers/solve-kit/audit`);
    assert.equal(auditRes.status, 200);
    const auditJson = (await auditRes.json()) as {
      ok: boolean;
      audit: {
        allChecksPassed: boolean;
        independentNativeLoadVerified: boolean;
        verifiedAgainstLiveBo7: boolean;
        checks: Array<{ id: string; passed: boolean }>;
      };
    };
    assert.equal(auditJson.ok, true);
    assert.equal(auditJson.audit.allChecksPassed, true);
    assert.equal(auditJson.audit.independentNativeLoadVerified, false);
    assert.equal(auditJson.audit.verifiedAgainstLiveBo7, false);
    assert.ok(auditJson.audit.checks.every((c) => c.passed));

    // 7. Persistence verification across server restart
    await new Promise<void>((resolve) => server.close(() => resolve()));

    app = createCommandCenterApp(process.cwd(), tmpDir);
    server = app.listen(0, '127.0.0.1');
    await new Promise<void>((resolve) => server.once('listening', resolve));
    ({ port } = server.address() as { port: number });
    baseUrl = `http://127.0.0.1:${port}`;

    const pcAfterRestart = (await (await fetch(`${baseUrl}/api/command-center/pc`)).json()) as {
      pc: { recentCommands: Array<{ id: string; lifecycleState: string }> };
    };
    assert.ok(pcAfterRestart.pc.recentCommands.some((c) => c.id === checkCmdId && c.lifecycleState === 'succeeded'));
    assert.ok(pcAfterRestart.pc.recentCommands.some((c) => c.id === launchCmdId && c.lifecycleState === 'queued'));

    const recoveryAfterRestart = (await (await fetch(`${baseUrl}/api/ai-mesh/workforce-recovery`)).json()) as {
      lastFailoverAction: { failoverTargetId?: string; reason?: string } | null;
    };
    assert.ok(recoveryAfterRestart.lastFailoverAction?.reason?.includes('agent-kilo'));

    const diagAfterRestart = (await (await fetch(`${baseUrl}/api/blockers/diagnostics`)).json()) as {
      recentDiagnoses: Array<{ id: string }>;
    };
    assert.ok(diagAfterRestart.recentDiagnoses.some((d) => d.id === diagId));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
    if (prevWriteToken === undefined) delete process.env.COMMAND_CENTER_WRITE_TOKEN;
    else process.env.COMMAND_CENTER_WRITE_TOKEN = prevWriteToken;
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
});
