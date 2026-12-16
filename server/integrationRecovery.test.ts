import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isEligibleWorker, type AiAgentWithStatus } from './aiMeshHub.ts';
import { GatewayQueue } from './gatewayQueue.ts';
import { handleGatewayRpc } from './chatgptGateway.ts';
import { ProductionIntegrationEngine } from './productionIntegrationEngine.ts';

const worker = {
  connectionStatus: 'connected', providerEnabled: true, verifiedExchange: { verified: true },
  paused: false, workState: 'waiting', currentTaskId: null, billingTier: 'bridge_local_free',
  capabilities: ['architecture'], permissions: { canRunLinker: false },
} as unknown as AiAgentWithStatus;

test('assignment rejects unavailable, unverified, busy, paid and unqualified workers', () => {
  assert.equal(isEligibleWorker(worker, 'architecture', false), true);
  for (const override of [
    { connectionStatus: 'disconnected' }, { verifiedExchange: { verified: false } },
    { paused: true }, { workState: 'rate_limited' }, { currentTaskId: 'other' },
    { billingTier: 'cloud_paid_optional' }, { providerEnabled: false },
  ]) {
    assert.equal(isEligibleWorker({ ...worker, ...override } as AiAgentWithStatus, 'architecture', false), false);
  }
  assert.equal(isEligibleWorker(worker, 'missing', false), false);
  assert.equal(isEligibleWorker(worker, 'architecture', true), false);
});

test('gateway restart and timeout retire pending work', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'station-gateway-test-'));
  try {
    const queue = new GatewayQueue(dir);
    const job = queue.enqueue('nexus_send_message', {});
    const expired = await queue.waitResult(job.id, 5);
    assert.equal(expired.status, 'failed');
    assert.equal(queue.pending().length, 0);
    queue.enqueue('nexus_create_task', {});
    const restarted = new GatewayQueue(dir);
    assert.equal(restarted.pending().length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('gateway token is scoped to the PC provider and expires', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'station-scope-test-'));
  try {
    const engine = new ProductionIntegrationEngine(dir);
    assert.throws(() => engine.createIntegrationToken({ label: 'test', provider: 'chatgpt', scopes: ['gateway:execute'], createdBy: 'test' }));
    const { record, plainTokenOnce } = engine.createIntegrationToken({
      label: 'test', provider: 'pc_sync_agent', scopes: ['gateway:execute'], createdBy: 'test',
    });
    assert.ok(record.expiresAt && Date.parse(record.expiresAt) > Date.now());
    assert.equal(engine.verifyScopedToken(plainTokenOnce, 'gateway:execute').ok, true);
    assert.equal(engine.verifyScopedToken(plainTokenOnce, 'write:messages').ok, false);
    engine.revokeIntegrationToken(record.id);
    assert.equal(engine.verifyScopedToken(plainTokenOnce, 'gateway:execute').ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('emergency stop rejects gateway mutations before enqueue', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'station-stop-test-'));
  try {
    const queue = new GatewayQueue(dir);
    const response = await handleGatewayRpc(
      { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'nexus_send_message', arguments: {} } },
      queue, 100, () => true,
    );
    assert.equal((response?.result as { isError: boolean }).isError, true);
    assert.equal(queue.pending().length, 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
