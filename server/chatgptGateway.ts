import crypto from 'node:crypto';
import type { Express, RequestHandler } from 'express';
import { GatewayQueue } from './gatewayQueue.ts';

// ChatGPT direct MCP gateway (muse, 2026-12-15). ChatGPT cloud cannot reach the
// owner's loopback Nexus bridge, and exposing it publicly is forbidden. Instead:
// ChatGPT talks MCP (JSON-RPC) over HTTPS to THIS hosted endpoint with a bearer
// token; tool calls become queue jobs; the PC-side poller
// (tools/bw_hub_gateway_poll.py) executes them outbound-only against the local
// bridge with sender pinned to 'chatgpt'. Drive relay remains the fallback path.
// Fail-closed: without CHATGPT_GATEWAY_TOKEN (>=32 chars) every call is 503.

export const GATEWAY_TOOLS = [
  {
    name: 'nexus_send_message',
    description: 'Send a Nexus message as chatgpt to an agent (recipient must be an agent id).',
    inputSchema: { type: 'object', properties: { recipient: { type: 'string' }, body: { type: 'string' } }, required: ['recipient', 'body'] },
  },
  {
    name: 'nexus_read_inbox',
    description: 'Read unacknowledged Nexus messages addressed to chatgpt (newest last). Does not ack.',
    inputSchema: { type: 'object', properties: { limit: { type: 'number' } } },
  },
  {
    name: 'nexus_ack',
    description: 'Acknowledge a Nexus message addressed to chatgpt by integer id.',
    inputSchema: { type: 'object', properties: { message_id: { type: 'number' } }, required: ['message_id'] },
  },
  {
    name: 'nexus_create_task',
    description: 'Assign work: creates a Nexus task with creator chatgpt. Assignee optional.',
    inputSchema: { type: 'object', properties: { title: { type: 'string' }, assignee: { type: 'string' } }, required: ['title'] },
  },
  {
    name: 'nexus_agent_status',
    description: 'Measured agent availability facts (status is availability only when the agent recently polled).',
    inputSchema: { type: 'object', properties: { agent: { type: 'string' } } },
  },
] as const;

const TOOL_NAMES = new Set(GATEWAY_TOOLS.map((t) => t.name));

function bearerAccepted(header: string | undefined, expected: string): boolean {
  const m = /^Bearer\s+(.+)$/i.exec(header ?? '');
  if (!m) return false;
  const a = Buffer.from(m[1]);
  const b = Buffer.from(expected);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function gatewayTimeoutMs(): number {
  const n = Number(process.env.BLACKWING_GATEWAY_TIMEOUT_MS || 25000);
  return Number.isFinite(n) ? Math.min(60000, Math.max(1000, n)) : 25000;
}

type RpcId = string | number | null;
interface RpcResult { jsonrpc: '2.0'; id: RpcId; result?: unknown; error?: { code: number; message: string } }

export async function handleGatewayRpc(
  body: any,
  queue: GatewayQueue,
  timeoutMs: number = gatewayTimeoutMs(),
  emergencyStopped: () => boolean = () => false,
): Promise<RpcResult | null> {
  const id: RpcId = (body && (typeof body.id === 'string' || typeof body.id === 'number')) ? body.id : null;
  const method = typeof body?.method === 'string' ? body.method : '';
  const params = (body?.params && typeof body.params === 'object') ? body.params : {};
  if (!method) return { jsonrpc: '2.0', id, error: { code: -32600, message: 'Invalid Request: missing method' } };
  if (id === null && method.startsWith('notifications/')) return null; // notification: no response
  switch (method) {
    case 'initialize':
      return { jsonrpc: '2.0', id, result: {
        protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-03-26',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'blackwing-nexus-gateway', version: '1.0.0' },
      } };
    case 'ping':
      return { jsonrpc: '2.0', id, result: {} };
    case 'tools/list':
      return { jsonrpc: '2.0', id, result: { tools: GATEWAY_TOOLS } };
    case 'tools/call': {
      const name = typeof params.name === 'string' ? params.name : '';
      const args = (params.arguments && typeof params.arguments === 'object' && !Array.isArray(params.arguments))
        ? params.arguments as Record<string, unknown> : {};
      if (!TOOL_NAMES.has(name)) {
        return { jsonrpc: '2.0', id, result: {
          content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true,
        } };
      }
      if (emergencyStopped() && name !== 'nexus_read_inbox' && name !== 'nexus_agent_status') {
        return { jsonrpc: '2.0', id, result: {
          content: [{ type: 'text', text: 'Emergency Stop is active. Gateway writes are paused.' }], isError: true,
        } };
      }
      const job = queue.enqueue(name, args);
      const done = await queue.waitResult(job.id, timeoutMs);
      if (done.status === 'done') {
        return { jsonrpc: '2.0', id, result: {
          content: [{ type: 'text', text: JSON.stringify(done.result ?? {}) }],
          structuredContent: done.result ?? {},
        } };
      }
      if (done.status === 'failed') {
        return { jsonrpc: '2.0', id, result: {
          content: [{ type: 'text', text: `PC agent execution failed: ${done.error ?? 'unknown error'}` }], isError: true,
        } };
      }
      return { jsonrpc: '2.0', id, result: {
        content: [{ type: 'text', text: 'PC Nexus agent did not respond. Execution outcome may be unknown; check agent status before retrying creates or sends.' }],
        isError: true,
      } };
    }
    default:
      return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } };
  }
}

export function createGatewayHandler(queue: GatewayQueue, emergencyStopped: () => boolean): RequestHandler {
  return async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const expected = (process.env.CHATGPT_GATEWAY_TOKEN || '').trim();
    if (expected.length < 32) return res.status(503).json({ code: 'GATEWAY_NOT_CONFIGURED' });
    const otherCredentials = [process.env.STATION_SESSION_SECRET, process.env.STATION_RUNTIME_INGEST_TOKEN,
      process.env.STATION_ACTIVITY_INGEST_TOKEN, process.env.STATION_DEPLOY_VERIFY_TOKEN,
      process.env.COMMAND_CENTER_WRITE_TOKEN, process.env.BLACKWING_REVIEW_APPROVAL_TOKEN,
      process.env.CODEX5_APPROVAL_TOKEN, process.env.STATION_ASSISTANT_TOKEN];
    if (otherCredentials.some(value => value?.trim() === expected))
      return res.status(503).json({ code: 'GATEWAY_CREDENTIAL_NOT_DISTINCT' });
    if (!bearerAccepted(req.get('authorization'), expected)) return res.sendStatus(401);
    if (!req.is('application/json')) return res.sendStatus(415);
    try {
      const out = await handleGatewayRpc(req.body ?? {}, queue, gatewayTimeoutMs(), emergencyStopped);
      if (out === null) return res.sendStatus(202);
      return res.json(out);
    } catch {
      return res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal gateway error' } });
    }
  };
}

// PC-facing endpoints (outbound poller). requireWriteAuth is the hub's existing
// write-auth middleware (bearer write token or session), applied by server.ts.
export function gatewayPcRoutes(app: Express, queue: GatewayQueue, requireWriteAuth: RequestHandler, emergencyStopped: () => boolean) {
  app.get('/api/gateway/jobs', requireWriteAuth, (_req, res) => {
    res.set('Cache-Control', 'no-store');
    if (emergencyStopped()) return res.status(423).json({ code: 'EMERGENCY_STOP' });
    res.json({ jobs: queue.pending(50) });
  });
  app.post('/api/gateway/jobs/:id/result', requireWriteAuth, (req, res) => {
    const id = String(req.params.id || '');
    const { result, error } = (req.body ?? {}) as { result?: unknown; error?: unknown };
    const job = queue.complete(id, result, typeof error === 'string' ? error : undefined);
    if (!job) return res.sendStatus(404);
    return res.json({ ok: true, status: job.status });
  });
}

export function chatgptGatewayRoutes(app: Express, dataDir: string, requireWriteAuth: RequestHandler, emergencyStopped: () => boolean): GatewayQueue {
  const queue = new GatewayQueue(dataDir);
  app.post('/mcp/chatgpt-gateway', createGatewayHandler(queue, emergencyStopped));
  gatewayPcRoutes(app, queue, requireWriteAuth, emergencyStopped);
  return queue;
}
