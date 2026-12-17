import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// ChatGPT gateway job queue (muse, 2026-12-15). The hosted hub never touches the
// owner's Nexus DB: MCP tool calls become jobs here; the PC-side poller
// (tools/bw_hub_gateway_poll.py, outbound HTTPS only) executes them against the
// local bridge and posts results back. Persisted as JSON under the state dir;
// waiters are in-memory promises resolved on completion. Pending writes are
// retired on timeout or restart because their execution outcome may be unknown.
export interface GatewayJob {
  id: string;
  tool: string;
  params: Record<string, unknown>;
  enqueuedAt: string;
  status: 'pending' | 'done' | 'failed';
  result?: unknown;
  error?: string;
  completedAt?: string;
}

const MAX_JOBS = 200;

export class GatewayQueue {
  private file: string;
  private jobs: GatewayJob[] = [];
  private waiters = new Map<string, (job: GatewayJob) => void>();
  private readable = true;

  constructor(dir: string) {
    this.file = path.join(dir, 'chatgpt-gateway-jobs.json');
    try {
      if (!fs.existsSync(this.file)) return;
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (!Array.isArray(raw) || raw.some(j => !j || typeof j.id !== 'string' || typeof j.tool !== 'string'))
        throw new Error('Invalid gateway queue');
      this.jobs = raw;
      // A previous caller may have timed out or disconnected during restart.
      // Never execute its pending writes without a new request.
      const pending = this.jobs.filter(j => j.status === 'pending');
      if (pending.length) {
        for (const job of pending) {
          job.status = 'failed'; job.error = 'Server restarted. Execution outcome may be unknown.';
          job.completedAt = new Date().toISOString();
        }
      }
      // Defer writes until an authenticated operation has passed storage checks.
    } catch { this.readable = false; }
  }

  private persist() {
    if (!this.readable) throw new Error('Gateway queue requires recovery');
    const tmp = this.file + '.' + crypto.randomUUID();
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(this.jobs), { flag: 'wx', mode: 0o600 });
    fs.renameSync(tmp, this.file);
  }

  enqueue(tool: string, params: Record<string, unknown>): GatewayJob {
    if (!this.readable) throw new Error('Gateway queue requires recovery');
    const previous = this.jobs.slice();
    while (this.jobs.length >= MAX_JOBS) {
      const index = this.jobs.findIndex(j => j.status !== 'pending');
      if (index < 0) throw new Error('Gateway queue is full');
      this.jobs.splice(index, 1);
    }
    const job: GatewayJob = {
      id: crypto.randomUUID(), tool, params,
      enqueuedAt: new Date().toISOString(), status: 'pending',
    };
    this.jobs.push(job);
    try { this.persist(); } catch (error) { this.jobs = previous; this.readable = false; throw error; }
    return job;
  }

  pending(limit = 50): GatewayJob[] {
    if (!this.readable) throw new Error('Gateway queue requires recovery');
    return this.jobs.filter((j) => j.status === 'pending').slice(0, limit);
  }

  get(id: string): GatewayJob | undefined {
    return this.jobs.find((j) => j.id === id);
  }

  complete(id: string, result: unknown, error?: string): GatewayJob | undefined {
    const job = this.get(id);
    if (!job || job.status !== 'pending') return undefined;
    const previous = { ...job };
    if (error) { job.status = 'failed'; job.error = String(error).slice(0, 500); }
    else { job.status = 'done'; job.result = result; }
    job.completedAt = new Date().toISOString();
    try { this.persist(); } catch (error) {
      delete job.result; delete job.error; delete job.completedAt;
      Object.assign(job, previous);
      this.readable = false;
      throw error;
    }
    const waiter = this.waiters.get(id);
    if (waiter) { this.waiters.delete(id); waiter(job); }
    return job;
  }

  async waitResult(id: string, timeoutMs: number): Promise<GatewayJob> {
    const job = this.get(id);
    if (!job) throw new Error('unknown gateway job');
    if (job.status !== 'pending') return job;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        try {
          const expired = this.complete(id, undefined, 'PC Nexus agent did not respond within timeout. Execution outcome may be unknown.');
          if (!expired) { this.waiters.delete(id); resolve(this.get(id) ?? job); }
        } catch {
          this.waiters.delete(id);
          resolve({ ...job, status: 'failed', error: 'Timeout could not be persisted.' });
        }
      }, timeoutMs);
      this.waiters.set(id, (done) => { clearTimeout(timer); resolve(done); });
    });
  }
}
