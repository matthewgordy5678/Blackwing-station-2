import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  ChevronDown,
  ChevronRight,
  Cpu,
  KeyRound,
  Lock,
  Moon,
  RefreshCw,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sun,
} from 'lucide-react';
import type { Station2ClientRole } from '../firebase';
import type { ReviewStatus, WorkspaceState } from '../types/blackwing';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';
import { ClearancesView } from './ClearancesView';
import { CollaboratorsAccessPanel } from './CollaboratorsAccessPanel';
import { KronosReferenceView } from './KronosReferenceView';
import { OwnerApprovalCenterPanel } from './OwnerApprovalCenterPanel';

type SettingsSubTab = 'approvals' | 'preferences' | 'ai-providers' | 'collaborators' | 'clearances' | 'kronos';

interface OwnerProviderRow {
  agentId: string;
  name: string;
  vendor: string;
  category: string;
  billingTier: 'bridge_local_free' | 'cloud_free_tier' | 'cloud_paid_optional';
  requiresApiKey: boolean;
  envKeyName: string | null;
  serverEnvConfigured: boolean;
  connectionStatus: 'connected' | 'disconnected' | 'awaiting_credentials';
  enabled: boolean;
  freeTierOnly: boolean;
  statusDetail: string;
}

interface OwnerProviderSettingsPayload {
  allExternalApiKeysOptional: boolean;
  nexusAndLocalPriorityFirst: boolean;
  freeTierModelsOnlyDefault: boolean;
  paidFallbackDisabled: boolean;
  autoBillingDisabled: boolean;
  additionalSpendUsd: number;
  providers: OwnerProviderRow[];
}

interface AutoUpgradePolicyState {
  enabled: boolean;
  channel: 'stable' | 'canary';
  autoBackupBeforeUpgrade: boolean;
  autoRunPreflightChecks: boolean;
  autoRollbackOnFailure: boolean;
  requireOwnerApprovalForHostedDeploy: boolean;
  checkIntervalMinutes: number;
  lastCheckAt: string | null;
  lastAutoUpgradeAt: string | null;
  lastAutoUpgradeStatus: string;
  pendingUpgrades: Array<{
    id: string;
    title: string;
    contributor: string;
    incrementalModules: string[];
    queuedAt: string;
  }>;
}

interface UpgradesSnapshotPayload {
  currentVersion: string;
  autoUpgradePolicy: AutoUpgradePolicyState;
}

interface SettingsCenterViewProps {
  state: WorkspaceState;
  theme: 'dark' | 'light';
  userRole: Station2ClientRole;
  userEmail: string | null;
  onSignInClick: () => void;
  onToggleTheme: () => void;
  onUpdateReviewStatus: (reviewId: string, status: ReviewStatus) => void;
  onAssignSupportAgent: (reviewId: string, supportAgent: string) => void;
  onToggleReviewCheck: (reviewId: string, checkId: string) => void;
  onToggleOperatorGate: (gateId: string) => void;
  onSetRuleValue: (dvar: string, value: number) => void;
  onResetWorkspace: () => void;
  onReplaceWorkspaceState: (next: WorkspaceState) => void;
  initialSubTab?: SettingsSubTab;
}

export const SettingsCenterView: React.FC<SettingsCenterViewProps> = ({
  state,
  theme,
  userRole,
  userEmail,
  onSignInClick,
  onToggleTheme,
  onUpdateReviewStatus,
  onAssignSupportAgent,
  onToggleReviewCheck,
  onToggleOperatorGate,
  onSetRuleValue,
  onResetWorkspace,
  onReplaceWorkspaceState,
  initialSubTab = 'preferences',
}) => {
  const [subTab, setSubTab] = useState<SettingsSubTab>(initialSubTab);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  const [autoApproveSafeOffline, setAutoApproveSafeOffline] = useState(true);
  const [notifyOwnerDecisions, setNotifyOwnerDecisions] = useState(true);
  const [suspendInBackground, setSuspendInBackground] = useState(true);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // Owner Optional AI Provider Settings & Auto-Upgrades state
  const [providerSettings, setProviderSettings] = useState<OwnerProviderSettingsPayload | null>(null);
  const [upgradeSnap, setUpgradeSnap] = useState<UpgradesSnapshotPayload | null>(null);
  const [settingsBusyId, setSettingsBusyId] = useState<string | null>(null);
  const [settingsNotice, setSettingsNotice] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);

  const loadOwnerPolicies = useCallback(async () => {
    try {
      const [provRes, upgRes] = await Promise.all([
        station2Fetch('/api/ai-mesh/owner-provider-settings', { headers: { Accept: 'application/json' } }),
        station2Fetch('/api/station2/upgrades', { headers: { Accept: 'application/json' } }),
      ]);
      if (provRes.ok) {
        setProviderSettings((await provRes.json()) as OwnerProviderSettingsPayload);
      }
      if (upgRes.ok) {
        setUpgradeSnap((await upgRes.json()) as UpgradesSnapshotPayload);
      }
    } catch {
      // Keep last loaded state silently
    }
  }, []);

  useEffect(() => {
    if (subTab === 'ai-providers') {
      void loadOwnerPolicies();
    }
  }, [subTab, loadOwnerPolicies]);

  async function handleToggleProvider(agentId: string, enabled: boolean, freeTierOnly: boolean) {
    setSettingsBusyId(agentId);
    setSettingsNotice(null);
    setSettingsError(null);
    try {
      const res = await station2Fetch(`/api/ai-mesh/owner-provider-settings/${encodeURIComponent(agentId)}`, {
        method: 'PATCH',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ enabled, freeTierOnly }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        settings?: OwnerProviderSettingsPayload;
      };
      if (!res.ok || !data.ok) {
        setSettingsError(data.error || 'Owner sign-in is required to update AI provider policy.');
      } else {
        if (data.settings) setProviderSettings(data.settings);
        setSettingsNotice(`Updated server-side policy for ${agentId}. Paid fallback & automatic billing remain disabled ($0).`);
      }
    } catch {
      setSettingsError('Network error saving provider policy.');
    } finally {
      setSettingsBusyId(null);
    }
  }

  async function handleUpdateAutoUpgradePolicy(patch: Partial<AutoUpgradePolicyState>) {
    setSettingsBusyId('auto-upgrade-policy');
    setSettingsNotice(null);
    setSettingsError(null);
    try {
      const res = await station2Fetch('/api/station2/upgrades/auto-policy', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(patch),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        upgrades?: UpgradesSnapshotPayload;
      };
      if (!res.ok || !data.ok) {
        setSettingsError(data.error || 'Owner sign-in is required to update auto-upgrade policy.');
      } else {
        if (data.upgrades) setUpgradeSnap(data.upgrades);
        setSettingsNotice('Saved Station 2 Auto-Upgrade policy.');
      }
    } catch {
      setSettingsError('Network error saving auto-upgrade policy.');
    } finally {
      setSettingsBusyId(null);
    }
  }

  async function handleRunAutoUpgradeNow() {
    setSettingsBusyId('auto-upgrade-run');
    setSettingsNotice(null);
    setSettingsError(null);
    try {
      const res = await station2Fetch('/api/station2/upgrades/auto-run', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({}),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        statusMessage?: string;
        backup?: { backupId?: string } | null;
        state?: UpgradesSnapshotPayload;
      };
      if (!res.ok) {
        setSettingsError(data.error || data.statusMessage || 'Auto-upgrade cycle requires Owner sign-in.');
      } else {
        if (data.state) setUpgradeSnap(data.state);
        setSettingsNotice(
          `${data.statusMessage ?? 'Auto-upgrade check complete.'}${data.backup?.backupId ? ` Pre-upgrade backup: ${data.backup.backupId}.` : ''} Public hosted deploy stays owner-gated.`,
        );
      }
    } catch {
      setSettingsError('Network error running auto-upgrade cycle.');
    } finally {
      setSettingsBusyId(null);
    }
  }

  const bridgeLocalProviders = (providerSettings?.providers ?? []).filter(
    (p) => p.billingTier === 'bridge_local_free',
  );
  const optionalCloudProviders = (providerSettings?.providers ?? []).filter(
    (p) => p.billingTier !== 'bridge_local_free',
  );
  const autoUpg = upgradeSnap?.autoUpgradePolicy;

  return (
    <div className="space-y-5">
      {/* Sub-navigation bar */}
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-border)] pb-3">
        {[
          { id: 'approvals' as const, label: 'Owner Approval Center' },
          { id: 'preferences' as const, label: 'Preferences & Policies' },
          { id: 'ai-providers' as const, label: 'AI Keys, Free-Tier & Auto-Upgrades' },
          { id: 'collaborators' as const, label: 'Collaborators & Editors' },
          { id: 'clearances' as const, label: 'Permissions & Owner Gates' },
          { id: 'kronos' as const, label: 'Kronos Rules & Reference' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition ${
              subTab === tab.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {subTab === 'approvals' && <OwnerApprovalCenterPanel />}

      {subTab === 'preferences' && (
        <div className="space-y-5">
          {/* Appearance & Notifications */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
            <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Sliders className="h-4 w-4 text-red-500" />
              Appearance, Notifications &amp; Scoped Auto-Approval
            </h2>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5">
                <div>
                  <div className="text-xs font-semibold text-[var(--bw-text)]">
                    Interface Theme
                  </div>
                  <div className="text-xs text-[var(--bw-muted)]">
                    Default Tactical Obsidian Dark or optional crisp Light Mode.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleTheme}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                >
                  {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
                  {theme === 'dark' ? 'Switch to Light' : 'Switch to Dark'}
                </button>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                    <Bell className="h-3.5 w-3.5 text-amber-500" />
                    Owner Decision Alerts
                  </div>
                  <div className="text-xs text-[var(--bw-muted)]">
                    Highlight pending installs, game launches, or extraction gates.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={notifyOwnerDecisions}
                  onChange={(e) => setNotifyOwnerDecisions(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--bw-text)] flex items-center gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-500" />
                    Scoped Auto-Approval (Offline Safe Only)
                  </div>
                  <div className="text-xs text-[var(--bw-muted)]">
                    Allow automated offline regression checks &amp; linting; stock edits and launches stay owner-gated.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={autoApproveSafeOffline}
                  onChange={(e) => setAutoApproveSafeOffline(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
              </label>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 cursor-pointer">
                <div>
                  <div className="text-xs font-semibold text-[var(--bw-text)]">
                    Suspend Background Polling When Hidden
                  </div>
                  <div className="text-xs text-[var(--bw-muted)]">
                    Pauses unnecessary UI refresh timers when minimized or tabbed away.
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={suspendInBackground}
                  onChange={(e) => setSuspendInBackground(e.target.checked)}
                  className="h-4 w-4 accent-red-600"
                />
              </label>
            </div>
          </section>

          {/* Advanced Settings — Hidden Until Needed */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)]">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              aria-expanded={advancedOpen}
              className="w-full flex items-center justify-between px-5 py-3.5 text-left text-xs font-semibold text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)] rounded-xl"
            >
              <span>Advanced Settings (Hidden Until Needed)</span>
              {advancedOpen ? (
                <ChevronDown className="h-4 w-4 text-[var(--bw-muted)]" />
              ) : (
                <ChevronRight className="h-4 w-4 text-[var(--bw-muted)]" />
              )}
            </button>
            {advancedOpen && (
              <div className="border-t border-[var(--bw-border)] p-5 space-y-4">
                <div className="text-xs text-[var(--bw-muted)] space-y-1">
                  <p>• Rule 001 (No stock .ff/.fp/.exe/.dll modifications): ENFORCED</p>
                  <p>• $0 Spending Policy (ALLOW_PAID_FALLBACK=false): ENFORCED</p>
                  <p>• Station 1 Rollback Backup Preservation: ENABLED</p>
                </div>
                <div className="pt-2 border-t border-[var(--bw-border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[var(--bw-muted)]">
                    Reset triage workspace state back to the clean Station 2 baseline (does not delete backups).
                  </div>
                  {confirmReset ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          onResetWorkspace();
                          setConfirmReset(false);
                        }}
                        className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                      >
                        Confirm Reset
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="rounded-md border border-[var(--bw-border)] px-3 py-1.5 text-xs text-[var(--bw-muted)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset Triage State
                    </button>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {subTab === 'ai-providers' && (
        <div className="space-y-5">
          {/* Policy Lock Summary */}
          <section className="rounded-xl border border-emerald-500/35 bg-emerald-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                <Lock className="h-4 w-4" />
                Zero-Key Startup &amp; $0 Spending Lock Active
              </div>
              <p className="text-xs text-[var(--bw-muted)]">
                All external AI API keys are 100% optional. Station 2 connects to Blackwing Nexus AI Bridge and local workers first. Paid fallback and automatic billing are permanently disabled ($0 additional spend).
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {userRole !== 'owner' && (
                <button
                  type="button"
                  onClick={onSignInClick}
                  className="rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
                >
                  Owner Sign-In
                </button>
              )}
              <button
                type="button"
                onClick={() => void loadOwnerPolicies()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Refresh Status
              </button>
            </div>
          </section>

          {(settingsNotice || settingsError) && (
            <div
              role="status"
              className={`rounded-lg border px-3.5 py-2.5 text-xs ${
                settingsError
                  ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-200'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
              }`}
            >
              {settingsError || settingsNotice}
            </div>
          )}

          {/* Section 1: Safe Auto-Upgrades Controller */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
                  <Rocket className="h-4 w-4 text-red-500" />
                  Station 2 Automated Upgrades (Backup + Preflight + Auto-Rollback)
                </h2>
                <p className="mt-0.5 text-xs text-[var(--bw-muted)]">
                  Current version <span className="font-mono font-semibold text-[var(--bw-text)]">v{upgradeSnap?.currentVersion ?? '2.5.0'}</span> •{' '}
                  {autoUpg?.pendingUpgrades.length ?? 0} queued upgrade(s) • Public hosted deploys always remain Owner-gated.
                </p>
              </div>
              <button
                type="button"
                disabled={settingsBusyId !== null || userRole !== 'owner'}
                onClick={() => void handleRunAutoUpgradeNow()}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
              >
                <Rocket className="h-3.5 w-3.5" />
                {settingsBusyId === 'auto-upgrade-run' ? 'Running Safe Cycle...' : 'Check & Run Safe Auto-Upgrade'}
              </button>
            </div>

            {autoUpg && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {[
                  {
                    key: 'enabled' as const,
                    title: 'Auto-Upgrades Enabled',
                    desc: 'Automatically validate and apply queued local Station 2 upgrades.',
                    checked: autoUpg.enabled,
                  },
                  {
                    key: 'autoBackupBeforeUpgrade' as const,
                    title: 'Auto-Backup Before Every Upgrade',
                    desc: 'Saves a verified SHA-256 rollback backup snapshot before applying changes.',
                    checked: autoUpg.autoBackupBeforeUpgrade,
                  },
                  {
                    key: 'autoRunPreflightChecks' as const,
                    title: 'Auto-Run Preflight & Rule 001 Checks',
                    desc: 'Verifies Route Auth Guard, Drive Write Guard, and Rule 001 before promotion.',
                    checked: autoUpg.autoRunPreflightChecks,
                  },
                  {
                    key: 'autoRollbackOnFailure' as const,
                    title: 'Auto-Rollback on Verification Failure',
                    desc: 'Instantly reverts to the last verified version if any preflight or upgrade check fails.',
                    checked: autoUpg.autoRollbackOnFailure,
                  },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5 cursor-pointer"
                  >
                    <div>
                      <div className="text-xs font-semibold text-[var(--bw-text)]">{opt.title}</div>
                      <div className="text-xs text-[var(--bw-muted)]">{opt.desc}</div>
                    </div>
                    <input
                      type="checkbox"
                      disabled={userRole !== 'owner' || settingsBusyId !== null}
                      checked={opt.checked}
                      onChange={(e) => void handleUpdateAutoUpgradePolicy({ [opt.key]: e.target.checked })}
                      className="h-4 w-4 accent-red-600"
                    />
                  </label>
                ))}
              </div>
            )}

            {autoUpg && (
              <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3.5 py-2.5 text-xs text-[var(--bw-muted)] flex flex-wrap items-center justify-between gap-2">
                <span>
                  Last check:{' '}
                  <strong className="text-[var(--bw-text)]">
                    {autoUpg.lastCheckAt ? new Date(autoUpg.lastCheckAt).toLocaleString() : 'Not run yet'}
                  </strong>{' '}
                  • Status: <span className="text-[var(--bw-text)]">{autoUpg.lastAutoUpgradeStatus}</span>
                </span>
                <span className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">
                  Hosted Deploy Approval Gate: ENFORCED
                </span>
              </div>
            )}
          </section>

          {/* Section 2: Nexus Bridge & Local Workers (No API Key Needed) */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
                <Cpu className="h-4 w-4 text-emerald-500" />
                Primary Workers — Blackwing Nexus Bridge &amp; Local PC AIs (No API Key Required)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--bw-muted)]">
                Codex 1–30, Claude, Muse, Antigravity, Kilo, and newly authenticated T3 workers connect directly through your authorized Nexus bridge at $0 cost (Ollama excluded).
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {bridgeLocalProviders.map((prov) => (
                <div
                  key={prov.agentId}
                  className="flex items-center justify-between gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[var(--bw-text)] truncate">{prov.name}</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          prov.connectionStatus === 'connected'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-500/40 bg-slate-500/10 text-[var(--bw-muted)]'
                        }`}
                      >
                        {prov.connectionStatus === 'connected' ? 'Connected' : 'Disconnected'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] text-[var(--bw-muted)] truncate">{prov.statusDetail}</div>
                  </div>
                  <button
                    type="button"
                    disabled={userRole !== 'owner' || settingsBusyId === prov.agentId}
                    onClick={() => void handleToggleProvider(prov.agentId, !prov.enabled, true)}
                    className={`shrink-0 rounded-md px-2.5 py-1 text-[11px] font-semibold border ${
                      prov.enabled
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
                    } disabled:opacity-50`}
                  >
                    {prov.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              ))}
            </div>
          </section>

          {/* Section 3: Optional External Cloud Providers (Server-Side Env Vars Only) */}
          <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-3">
            <div>
              <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
                <KeyRound className="h-4 w-4 text-sky-500" />
                Optional External Cloud Providers (Server-Side Environment Variables Only)
              </h2>
              <p className="mt-0.5 text-xs text-[var(--bw-muted)]">
                API keys are never entered or exposed in the browser. To activate any optional free-tier provider later, add its server environment variable in AI Studio Secrets or your server host environment and enable it below. Paid providers remain blocked under the $0 policy.
              </p>
            </div>

            <div className="space-y-2">
              {optionalCloudProviders.map((prov) => (
                <div
                  key={prov.agentId}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--bw-text)]">{prov.name}</span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          prov.connectionStatus === 'connected'
                            ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                            : prov.connectionStatus === 'awaiting_credentials'
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'border-slate-500/40 bg-slate-500/10 text-[var(--bw-muted)]'
                        }`}
                      >
                        {prov.connectionStatus === 'connected'
                          ? 'Connected'
                          : prov.connectionStatus === 'awaiting_credentials'
                            ? 'Awaiting Credentials'
                            : 'Disconnected'}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 text-[10px] font-semibold ${
                          prov.billingTier === 'cloud_free_tier'
                            ? 'border-sky-500/35 bg-sky-500/10 text-sky-700 dark:text-sky-300'
                            : 'border-slate-500/35 bg-slate-500/10 text-[var(--bw-muted)]'
                        }`}
                      >
                        {prov.billingTier === 'cloud_free_tier' ? '$0 Free Tier Available' : 'Paid API — Blocked ($0 Lock)'}
                      </span>
                    </div>
                    <div className="text-[11px] text-[var(--bw-muted)]">
                      Server Env Var:{' '}
                      <code className="font-mono text-[var(--bw-text)]">{prov.envKeyName ?? 'None'}</code> •{' '}
                      {prov.serverEnvConfigured ? 'Configured on Server' : 'Not set (Optional)'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={userRole !== 'owner' || settingsBusyId === prov.agentId}
                      onClick={() => void handleToggleProvider(prov.agentId, !prov.enabled, true)}
                      className={`rounded-md px-2.5 py-1 text-[11px] font-semibold border ${
                        prov.enabled
                          ? 'border-sky-500/40 bg-sky-500/15 text-sky-700 dark:text-sky-300'
                          : 'border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)]'
                      } disabled:opacity-50`}
                    >
                      {prov.enabled ? 'Allowed (Free-Tier Only)' : 'Disabled'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {subTab === 'collaborators' && (
        <CollaboratorsAccessPanel
          userRole={userRole}
          userEmail={userEmail}
          onSignInClick={onSignInClick}
        />
      )}

      {subTab === 'clearances' && (
        <div className="rounded-xl bg-[#0B0F17] p-4 sm:p-5 text-[#E6ECF5] border border-[#1E283A]">
          <ClearancesView
            state={state}
            onUpdateReviewStatus={onUpdateReviewStatus}
            onAssignSupportAgent={onAssignSupportAgent}
            onToggleReviewCheck={onToggleReviewCheck}
            onToggleOperatorGate={onToggleOperatorGate}
            onReplaceWorkspaceState={onReplaceWorkspaceState}
          />
        </div>
      )}

      {subTab === 'kronos' && (
        <div className="rounded-xl bg-[#0B0F17] p-4 sm:p-5 text-[#E6ECF5] border border-[#1E283A]">
          <KronosReferenceView state={state} onSetRuleValue={onSetRuleValue} />
        </div>
      )}
    </div>
  );
};

