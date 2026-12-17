import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Lock,
  MessageSquarePlus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { getStation2AuthHeaders } from '../services/station2Session';

type ExternalScope = 'read:progress' | 'write:messages' | 'submit:tasks' | 'sync:reports' | 'gateway:execute';

interface ScopedTokenRecord {
  id: string;
  label: string;
  provider: 'chatgpt' | 'external_ai' | 'pc_sync_agent';
  tokenPrefix: string;
  scopes: ExternalScope[];
  createdBy: string;
  createdAt: string;
  lastUsedAt: string | null;
  usageCount: number;
  revokedAt: string | null;
}

interface LastExchange {
  timestamp: string;
  messageId: string;
  action: string;
  tokenPrefix: string;
  summary: string;
}

interface TestReceipt {
  ranAt: string;
  progressResponseId: string;
  messageId: string;
  roomId: string;
  challengeNonce: string;
  nonceMatched: boolean;
  connectedAgentsCount: number;
  totalBlockers: number;
}

const ALL_SCOPES: Array<{ id: ExternalScope; label: string; desc: string }> = [
  { id: 'read:progress', label: 'read:progress', desc: 'Read blockers, 12-map readiness, active tasks & messages' },
  { id: 'write:messages', label: 'write:messages', desc: 'Post messages into shared AI Mesh rooms' },
  { id: 'submit:tasks', label: 'submit:tasks', desc: 'Submit offline engineering tasks to capability router' },
  { id: 'sync:reports', label: 'sync:reports', desc: 'Sync deduplicated report bundles' },
];

export const ChatGptSetupPanel: React.FC = () => {
  const [tokens, setTokens] = useState<ScopedTokenRecord[]>([]);
  const [lastExchange, setLastExchange] = useState<LastExchange | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [label, setLabel] = useState('ChatGPT Custom GPT — Station 2');
  const [tokenProvider, setTokenProvider] = useState<'chatgpt' | 'pc_sync_agent'>('chatgpt');
  const [selectedScopes, setSelectedScopes] = useState<ExternalScope[]>([
    'read:progress',
    'write:messages',
    'submit:tasks',
  ]);
  const [creating, setCreating] = useState(false);
  const [newlyCreatedToken, setNewlyCreatedToken] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testReceipt, setTestReceipt] = useState<TestReceipt | null>(null);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const openApiUrl = `${origin}/api/external/chatgpt/openapi.json`;

  const loadTokens = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/production/integrations/tokens', {
        headers: getStation2AuthHeaders({ Accept: 'application/json' }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        tokens?: ScopedTokenRecord[];
        lastChatGptExchange?: LastExchange | null;
      };
      if (!res.ok) {
        setError(data.error ?? 'Sign in as Station 2 Owner to view or generate scoped ChatGPT integration tokens.');
      } else {
        setTokens(Array.isArray(data.tokens) ? data.tokens : []);
        setLastExchange(data.lastChatGptExchange ?? null);
      }
    } catch {
      setError('Could not reach scoped token management API.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadTokens();
  }, [loadTokens]);

  function copyText(key: string, text: string) {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      void navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 2200);
    }
  }

  function toggleScope(scope: ExternalScope) {
    setSelectedScopes((prev) =>
      prev.includes(scope) ? (prev.length > 1 ? prev.filter((s) => s !== scope) : prev) : [...prev, scope],
    );
  }

  async function handleCreateToken(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    setNewlyCreatedToken(null);
    try {
      const res = await fetch('/api/production/integrations/tokens', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          label: label.trim() || 'ChatGPT Custom GPT — Station 2',
          provider: tokenProvider,
          scopes: selectedScopes,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        plainTokenOnce?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error ?? 'Owner sign-in is required to issue scoped ChatGPT tokens.');
      } else {
        setNewlyCreatedToken(data.plainTokenOnce ?? null);
        await loadTokens();
      }
    } catch {
      setError('Failed to create scoped token.');
    } finally {
      setCreating(false);
    }
  }

  async function handleRevoke(tokenId: string) {
    setError(null);
    try {
      const res = await fetch(`/api/production/integrations/tokens/${encodeURIComponent(tokenId)}`, {
        method: 'DELETE',
        headers: getStation2AuthHeaders({ Accept: 'application/json' }),
      });
      if (res.ok) {
        await loadTokens();
      } else {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        setError(data.error ?? 'Could not revoke token.');
      }
    } catch {
      setError('Network error revoking token.');
    }
  }

  async function runLiveChatGptExchangeTest() {
    setTesting(true);
    setError(null);
    setTestReceipt(null);
    try {
      const nonce = `CGPT-VERIFY-${Date.now().toString(36).toUpperCase()}`;
      const authHeaders: Record<string, string> = newlyCreatedToken
        ? { Authorization: `Bearer ${newlyCreatedToken}`, 'Content-Type': 'application/json' }
        : getStation2AuthHeaders({ 'Content-Type': 'application/json' });

      const progRes = await fetch('/api/external/chatgpt/progress', { headers: authHeaders });
      const progData = (await progRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        responseId?: string;
        agents?: Array<{ connectionState?: string }>;
        blockers?: unknown[];
      };
      if (!progRes.ok || !progData.ok) {
        setError(progData.error ?? 'Progress check failed. Sign in as Owner or generate a scoped token first.');
        return;
      }

      const msgRes = await fetch('/api/external/chatgpt/messages', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          roomId: 'general-collective',
          toAgentIds: ['bw-codex', 'bw-muse', 'agent-claude-code'],
          content: 'ChatGPT External Integration authenticated live verification ping from Station 2 Setup.',
          challengeNonce: nonce,
        }),
      });
      const msgData = (await msgRes.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        messageId?: string;
        roomId?: string;
        createdAt?: string;
        challengeNonceEcho?: string | null;
      };
      if (!msgRes.ok || !msgData.ok) {
        setError(msgData.error ?? 'Message exchange failed.');
        return;
      }

      setTestReceipt({
        ranAt: msgData.createdAt ?? new Date().toISOString(),
        progressResponseId: progData.responseId ?? 'ok',
        messageId: msgData.messageId ?? 'persisted',
        roomId: msgData.roomId ?? 'general-collective',
        challengeNonce: nonce,
        nonceMatched: msgData.challengeNonceEcho === nonce,
        connectedAgentsCount: (progData.agents ?? []).filter((a) => a.connectionState === 'connected').length,
        totalBlockers: (progData.blockers ?? []).length,
      });
      await loadTokens();
    } catch {
      setError('Failed to execute live ChatGPT external integration test.');
    } finally {
      setTesting(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Security Boundaries */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)] flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-red-500 shrink-0" />
              ChatGPT Supported External Integration Setup
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)] max-w-3xl">
              Connect your official ChatGPT Custom GPT (Actions) directly to Blackwing Station 2 using a scoped,
              revocable Bearer token. Zero API spending is required—ChatGPT uses your existing ChatGPT account via
              OpenAPI 3.1 Actions.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void runLiveChatGptExchangeTest()}
            disabled={testing}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60 shrink-0"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            {testing ? 'Verifying Exchange...' : 'Test ChatGPT Integration Now'}
          </button>
        </div>

        {/* Permitted vs Forbidden Boundaries */}
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/5 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" />
              What ChatGPT Is Authorized To Do (Scoped Token)
            </div>
            <ul className="space-y-1 text-xs text-[var(--bw-text-secondary)] list-disc pl-4">
              <li>Read real live progress, blockers, 12-map readiness &amp; connected AI statuses</li>
              <li>Read and post messages directly into shared AI Mesh rooms (Codex, Muse, Claude, Anti)</li>
              <li>Submit offline engineering tasks into the capability router with file/linker lock safety</li>
            </ul>
          </div>
          <div className="rounded-lg border border-red-500/35 bg-red-500/5 p-3.5 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-300">
              <ShieldAlert className="h-4 w-4" />
              Hard Security Locks (Blocked for External Tokens)
            </div>
            <ul className="space-y-1 text-xs text-[var(--bw-text-secondary)] list-disc pl-4">
              <li>Cannot access Owner gates, approvals, rollbacks, or collaborator settings (HTTP 401/403)</li>
              <li>Cannot install software, launch live BO7 matches, deploy publicly, or spend money</li>
              <li>Raw tokens are never stored on disk (SHA-256 hash only) and revoke immediately</li>
            </ul>
          </div>
        </div>

        {/* Live Test Receipt */}
        {testReceipt && (
          <div className="rounded-lg border border-emerald-500/45 bg-emerald-500/10 p-3.5 space-y-1.5 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" />
              Authenticated ChatGPT Exchange Verified
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 font-mono text-[11px] text-[var(--bw-text)]">
              <div className="truncate">Timestamp: {testReceipt.ranAt}</div>
              <div className="truncate">Message ID: {testReceipt.messageId}</div>
              <div className="truncate">
                Nonce Echo: {testReceipt.nonceMatched ? `MATCH (${testReceipt.challengeNonce})` : 'MISMATCH'}
              </div>
              <div className="truncate">
                Room: {testReceipt.roomId} ({testReceipt.totalBlockers} blockers)
              </div>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200">
            {error}
          </div>
        )}
      </section>

      {/* Step-by-Step Instructions */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
          4-Step Connection Guide for ChatGPT (Custom GPT Actions)
        </h3>

        <div className="space-y-3">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-2">
            <div className="text-xs font-semibold text-[var(--bw-text)]">
              Step 1 — Copy Your Live OpenAPI 3.1 Schema URL
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <code className="flex-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 font-mono text-xs text-[var(--bw-text)] break-all">
                {openApiUrl}
              </code>
              <button
                type="button"
                onClick={() => copyText('openapi', openApiUrl)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] shrink-0"
              >
                {copiedKey === 'openapi' ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'openapi' ? 'Copied' : 'Copy URL'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
              <div className="font-semibold text-[var(--bw-text)]">Step 2 — Generate Scoped Token Below</div>
              <p className="text-[var(--bw-muted)] leading-relaxed">
                Issue a dedicated <code className="font-mono">bw_ext_...</code> Bearer token below with only the scopes
                you want ChatGPT to use. Copy it once.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
              <div className="font-semibold text-[var(--bw-text)]">Step 3 — Import Into ChatGPT Actions</div>
              <p className="text-[var(--bw-muted)] leading-relaxed">
                In ChatGPT, open <strong>Explore GPTs → Create → Configure → Create new action</strong>, click{' '}
                <strong>Import from URL</strong>, paste the OpenAPI URL above, and set Authentication to{' '}
                <strong>API Key → Bearer</strong> with your token.
              </p>
            </div>
            <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 space-y-1">
              <div className="font-semibold text-[var(--bw-text)]">Step 4 — Verify Real Exchange</div>
              <p className="text-[var(--bw-muted)] leading-relaxed">
                Ask ChatGPT: <em>&ldquo;Call getBlackwingProgress and send a status check to bw-muse.&rdquo;</em> The
                exact UTC timestamp and message ID appear immediately in Live Diagnostics.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Scoped Token Generator & Active Token List */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)] flex items-center gap-2">
              <Lock className="h-4 w-4 text-amber-500" />
              Owner-Issued Scoped Integration Tokens
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Only SHA-256 hashes are persisted server-side. Revoking a token blocks ChatGPT access immediately.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTokens()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] self-start"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        <form onSubmit={(e) => void handleCreateToken(e)} className="space-y-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <label className="block text-xs font-medium text-[var(--bw-text)]">Token Label</label>
              <input
                type="text"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                maxLength={80}
                className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 text-xs text-[var(--bw-text)]"
                placeholder="ChatGPT Custom GPT — Station 2"
              />
            </div>
            <button
              type="submit"
              disabled={creating}
              className="h-9 rounded-md bg-red-600 px-3.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              {creating ? 'Generating...' : 'Generate Scoped Token'}
            </button>
          </div>

          <label className="block text-xs text-[var(--bw-text)]">
            Token recipient
            <select className="ml-2 rounded border p-1" value={tokenProvider} onChange={(e) => {
              const provider = e.target.value as 'chatgpt' | 'pc_sync_agent';
              setTokenProvider(provider);
              setSelectedScopes(provider === 'pc_sync_agent' ? ['gateway:execute'] : ['read:progress', 'write:messages', 'submit:tasks']);
            }}>
              <option value="chatgpt">ChatGPT</option>
              <option value="pc_sync_agent">PC gateway executor</option>
            </select>
          </label>
          {tokenProvider === 'pc_sync_agent' && <p className="text-xs">Gateway execution tokens expire after 24 hours. Keep the token on the authorized PC.</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {(tokenProvider === 'pc_sync_agent' ? [{ id: 'gateway:execute' as ExternalScope, label: 'gateway:execute', desc: 'Fetch and return gateway jobs' }] : ALL_SCOPES).map((s) => (
              <label
                key={s.id}
                className="flex items-start gap-2 rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] p-2.5 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={selectedScopes.includes(s.id)}
                  onChange={() => toggleScope(s.id)}
                  className="mt-0.5 accent-red-600"
                />
                <span className="min-w-0">
                  <span className="font-mono font-semibold text-[var(--bw-text)] block">{s.label}</span>
                  <span className="text-[11px] text-[var(--bw-muted)]">{s.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </form>

        {newlyCreatedToken && (
          <div className="rounded-lg border border-amber-500/50 bg-amber-500/10 p-3.5 space-y-2">
            <div className="text-xs font-semibold text-amber-800 dark:text-amber-200">
              Copy This Scoped Bearer Token Now — It Will Never Be Displayed Again
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <code className="flex-1 rounded border border-amber-500/40 bg-[var(--bw-surface)] px-3 py-2 font-mono text-xs text-[var(--bw-text)] break-all">
                {newlyCreatedToken}
              </code>
              <button
                type="button"
                onClick={() => copyText('newtok', newlyCreatedToken)}
                className="inline-flex items-center justify-center gap-1.5 rounded-md bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-500 shrink-0"
              >
                {copiedKey === 'newtok' ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                {copiedKey === 'newtok' ? 'Copied!' : 'Copy Token'}
              </button>
            </div>
          </div>
        )}

        {lastExchange && (
          <div className="rounded-lg border border-sky-500/35 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-900 dark:text-sky-200">
            <span className="font-semibold">Last Recorded ChatGPT Exchange:</span>{' '}
            <span className="font-mono">{lastExchange.timestamp}</span> • ID{' '}
            <span className="font-mono">{lastExchange.messageId}</span> • {lastExchange.summary}
          </div>
        )}

        <div className="space-y-2">
          {tokens.length === 0 ? (
            <p className="text-xs text-[var(--bw-muted)]">
              No scoped external tokens issued yet. Generate one above to authorize ChatGPT.
            </p>
          ) : (
            tokens.map((tok) => (
              <div
                key={tok.id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 text-xs"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-[var(--bw-text)]">{tok.label}</span>
                    <code className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--bw-muted)]">
                      {tok.tokenPrefix}…
                    </code>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                        tok.revokedAt
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {tok.revokedAt ? 'REVOKED' : 'ACTIVE'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--bw-muted)] font-mono">
                    Scopes: {tok.scopes.join(', ')} • Uses: {tok.usageCount} • Last used:{' '}
                    {tok.lastUsedAt ?? 'never'}
                  </div>
                </div>
                {!tok.revokedAt && (
                  <button
                    type="button"
                    onClick={() => void handleRevoke(tok.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-red-500/40 bg-red-500/10 px-2.5 py-1.5 text-xs font-semibold text-red-700 dark:text-red-300 hover:bg-red-500/20 self-start sm:self-auto shrink-0"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Revoke
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
