import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  InGameVerificationItem,
  ToolHealthStatus,
} from '../../compiler_tools/toolDoctorEngine';
import { INITIAL_INGAME_VERIFICATION_ITEMS } from '../../compiler_tools/toolDoctorEngine';
import { InGameDebuggerAndRegressionPanel } from './ReliabilitySuitePanels';
import { station2Fetch } from '../services/station2Session';

interface PlaytestPreflightResult {
  ranAt: string;
  mapId: string;
  passedChecks: string[];
  warnings: string[];
  readyForAuthorizedLaunch: boolean;
}

interface PlaytestCenterViewProps {
  ownerLaunchApproved: boolean;
  onNavigateSettings: () => void;
}

const STATUS_BADGE: Record<ToolHealthStatus, string> = {
  GREEN: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  YELLOW: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300',
  RED: 'border-red-500/40 bg-red-500/15 text-red-700 dark:text-red-300',
  GRAY: 'border-slate-500/40 bg-slate-500/15 text-slate-700 dark:text-slate-300',
};

export const PlaytestCenterView: React.FC<PlaytestCenterViewProps> = ({
  ownerLaunchApproved,
  onNavigateSettings,
}) => {
  const [playtestTab, setPlaytestTab] = useState<'preflight' | 'ingame-menu' | 'debugger'>('preflight');
  const [items, setItems] = useState<InGameVerificationItem[]>(INITIAL_INGAME_VERIFICATION_ITEMS);
  const [inGameMenu, setInGameMenu] = useState<{
    referenceTitle: string;
    referenceLocked: boolean;
    trackedSeparatelyFromHubUi: boolean;
    entries: Array<{
      id: string;
      slotOrder: number;
      label: string;
      group: 'stock_preserved' | 'blackwing_addition';
      implementationStatus: string;
      liveVerifiedInBo7: boolean;
      notes: string;
      lastUpdatedAt: string;
    }>;
  } | null>(null);
  const [selectedMap, setSelectedMap] = useState('zm_factory');
  const [preflight, setPreflight] = useState<PlaytestPreflightResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [evidenceInput, setEvidenceInput] = useState('');
  const [ownerConfirmed, setOwnerConfirmed] = useState(false);
  const [pcConnected, setPcConnected] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    station2Fetch('/api/playtest/state', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { verificationItems?: InGameVerificationItem[]; lastPreflight?: PlaytestPreflightResult } | null) => {
        if (data?.verificationItems) setItems(data.verificationItems);
        if (data?.lastPreflight) setPreflight(data.lastPreflight);
      })
      .catch(() => {});
    station2Fetch('/api/command-center/in-game-menu', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { inGameMenu?: typeof inGameMenu } | null) => {
        if (data?.inGameMenu) setInGameMenu(data.inGameMenu);
      })
      .catch(() => {});
    station2Fetch('/api/command-center/pc/game-status', { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { pcConnected?: boolean } | null) => {
        if (data) setPcConnected(Boolean(data.pcConnected));
      })
      .catch(() => {});
  }, []);

  async function updateMenuEntryStatus(entryId: string, implementationStatus: string) {
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/command-center/in-game-menu/${encodeURIComponent(entryId)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ implementationStatus }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; inGameMenu?: typeof inGameMenu };
      if (!res.ok || !data.ok) {
        setFeedback({ kind: 'error', text: data.error ?? 'Sign in as Owner or approved Editor to update menu tracker.' });
      } else if (data.inGameMenu) {
        setInGameMenu(data.inGameMenu);
        setFeedback({ kind: 'ok', text: `Updated BO7 in-game menu slot status to ${implementationStatus}.` });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Failed updating in-game menu tracker.' });
    }
  }

  async function runPreflight() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/playtest/preflight', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mapId: selectedMap,
          packNames: [selectedMap, 'bw_kronos_rules', 'bw_custom_weapons'],
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { preflight?: PlaytestPreflightResult; error?: string };
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data.error ?? 'Sign in as Owner or Editor to run preflight checks.' });
      } else if (data.preflight) {
        setPreflight(data.preflight);
        setFeedback({
          kind: 'ok',
          text: `Offline preflight completed for ${selectedMap}. Live gameplay systems stay YELLOW until real private-match playtest.`,
        });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Could not reach Station 2 backend for preflight.' });
    } finally {
      setBusy(false);
    }
  }

  async function stageAuthorizedLaunch() {
    if (!ownerLaunchApproved) {
      setFeedback({
        kind: 'error',
        text: 'Owner Launch Approval Gate is currently locked — opening Settings so you can authorize it first.',
      });
      onNavigateSettings();
      return;
    }
    if (!pcConnected) {
      setFeedback({
        kind: 'error',
        text: 'PC Bridge is offline — start your authenticated Windows Blackwing PC Bridge (Remote Control → Remote PC & Nexus Bridge) before staging a BO7 Kronos launch.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/command-center/pc/game-control', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'launch_kronus_mod',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        message?: string;
        approval?: { id?: string };
      };
      if (!res.ok || !data.ok) {
        setFeedback({
          kind: 'error',
          text: data.error ?? 'Owner authentication & online PC Bridge required to request BO7 Kronos launch.',
        });
      } else {
        setFeedback({
          kind: 'ok',
          text:
            data.message ??
            `Owner approval request (${data.approval?.id ?? 'pending'}) created for BO7 Kronos launch (${selectedMap}). Approve it in Settings → Owner Approvals to dispatch to your connected PC Bridge.`,
        });
      }
    } catch {
      setFeedback({ kind: 'error', text: 'Could not reach Station 2 PC game-control endpoint.' });
    } finally {
      setBusy(false);
    }
  }

  async function submitVerification(itemId: string, targetStatus: ToolHealthStatus) {
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/playtest/verify-item', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          itemId,
          status: targetStatus,
          ownerConfirmed,
          runtimeEvidenceNote: evidenceInput,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        verificationItems?: InGameVerificationItem[];
        error?: string;
      };
      if (!res.ok) {
        setFeedback({ kind: 'error', text: data.error ?? 'Honesty guard or auth blocked status update.' });
        return;
      }
      if (data.verificationItems) {
        setItems(data.verificationItems);
      }
      setActiveItemId(null);
      setEvidenceInput('');
      setOwnerConfirmed(false);
      setFeedback({
        kind: 'ok',
        text: `Updated verification item to ${targetStatus}.`,
      });
    } catch {
      setFeedback({ kind: 'error', text: 'Network error updating playtest verification item.' });
    }
  }

  const greenCount = items.filter((i) => i.status === 'GREEN').length;
  const yellowCount = items.filter((i) => i.status === 'YELLOW').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--bw-border)] pb-3">
        {[
          { id: 'preflight' as const, label: 'Preflight & 14-Point Checklist' },
          { id: 'ingame-menu' as const, label: 'In-Game Menu Development (BO7)' },
          { id: 'debugger' as const, label: 'In-Game Debugger & Regression Lab' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setPlaytestTab(tab.id)}
            className={`rounded-md px-3 py-1.5 text-xs font-semibold transition whitespace-nowrap ${
              playtestTab === tab.id
                ? 'bg-red-600 text-white'
                : 'border border-[var(--bw-border)] bg-[var(--bw-surface)] text-[var(--bw-muted)] hover:text-[var(--bw-text)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {playtestTab === 'debugger' ? (
        <InGameDebuggerAndRegressionPanel />
      ) : playtestTab === 'ingame-menu' ? (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h2 className="font-display text-lg font-bold text-[var(--bw-text)]">
                {inGameMenu?.referenceTitle ?? "Matthew's Approved Blackwing BO7 In-Game Menu Reference"}
              </h2>
              <p className="mt-1 text-xs text-[var(--bw-muted)]">
                Tracked strictly separately from the Station 2 Web Hub UI. Preserves your approved BO7 menu design exactly without visual redesign: stock entries (Campaign, Multiplayer, Zombies, Endgame) plus Extinction and Blackwing Custom Maps.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1 text-xs font-mono text-emerald-700 dark:text-emerald-300 shrink-0">
              <ShieldCheck className="h-3.5 w-3.5" />
              Design Reference Locked
            </span>
          </div>

          {feedback && (
            <div
              role="status"
              className={`rounded-md border px-3 py-2 text-xs ${
                feedback.kind === 'error'
                  ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
            >
              {feedback.text}
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(inGameMenu?.entries ?? []).map((entry) => (
              <div
                key={entry.id}
                className={`rounded-lg border p-3.5 space-y-2 ${
                  entry.group === 'blackwing_addition'
                    ? 'border-red-500/40 bg-red-500/5'
                    : 'border-[var(--bw-border)] bg-[var(--bw-surface-alt)]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-[10px] uppercase text-[var(--bw-muted)]">
                      Slot #{entry.slotOrder} · {entry.group === 'blackwing_addition' ? 'Blackwing Addition' : 'Stock Preserved'}
                    </div>
                    <div className="text-sm font-bold text-[var(--bw-text)]">{entry.label}</div>
                  </div>
                  <span className="font-mono text-[10px] uppercase font-semibold text-amber-700 dark:text-amber-400">
                    {entry.liveVerifiedInBo7 ? 'LIVE VERIFIED' : entry.implementationStatus.replace(/_/g, ' ')}
                  </span>
                </div>
                <p className="text-xs text-[var(--bw-muted)]">{entry.notes}</p>
                {entry.group === 'blackwing_addition' && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {(['ui_hook_in_progress', 'offline_tested'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => void updateMenuEntryStatus(entry.id, st)}
                        className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2 py-1 text-[11px] font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                      >
                        Mark {st.replace(/_/g, ' ')}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>
      ) : (
        <>
      {/* Automatic Game Test Center Header */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--bw-text)]">
              Playtest Center &amp; Automatic Game Test Harness
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Pre-launch verification, missing-asset &amp; 32-slot checks, rollback protection, and the 14-point live private-match checklist.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-xs font-medium ${
                ownerLaunchApproved
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300'
              }`}
            >
              {ownerLaunchApproved ? <ShieldCheck className="h-3.5 w-3.5" /> : <ShieldAlert className="h-3.5 w-3.5" />}
              {ownerLaunchApproved ? 'Owner Launch Gate: APPROVED' : 'Owner Launch Gate: LOCKED'}
            </span>
            <button
              type="button"
              onClick={onNavigateSettings}
              className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              Manage Approvals
            </button>
          </div>
        </div>

        {/* Map Selector + Preflight Controls */}
        <div className="mt-4 flex flex-col gap-3 rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="playtest-map-select" className="block text-xs font-medium text-[var(--bw-muted)] mb-1">
              Target Custom Map / Mod Build
            </label>
            <select
              id="playtest-map-select"
              value={selectedMap}
              onChange={(e) => setSelectedMap(e.target.value)}
              className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-2 text-xs text-[var(--bw-text)]"
            >
              <option value="zm_factory">The Giant (zm_factory — BO3 -&gt; BO7)</option>
              <option value="zm_mustafar">Mustafar Custom (zm_mustafar — BO3 -&gt; BO7)</option>
              <option value="mp_alien_town">Point of Contact (mp_alien_town — Extinction)</option>
              <option value="mp_alien_armory">Nightfall (mp_alien_armory — Extinction)</option>
              <option value="mp_alien_last">Exodus (mp_alien_last — Extinction)</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void runPreflight()}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
            >
              <Play className="h-3.5 w-3.5" />
              {busy ? 'Running Preflight...' : 'Run Pre-Launch Checks'}
            </button>
            <button
              type="button"
              disabled={busy || (ownerLaunchApproved && !pcConnected)}
              onClick={() => void stageAuthorizedLaunch()}
              title={
                !ownerLaunchApproved
                  ? 'Click to open Settings and authorize Owner Launch Approval Gate'
                  : !pcConnected
                    ? 'Disabled: Windows PC Bridge is currently offline. Connect it in Remote Control first.'
                    : 'Request Owner-approved BO7 Kronos launch via connected PC Bridge'
              }
              className={`inline-flex items-center gap-1.5 rounded-md border px-3.5 py-2 text-xs font-medium transition disabled:opacity-50 disabled:cursor-not-allowed ${
                ownerLaunchApproved && pcConnected
                  ? 'border-emerald-500/50 bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-600/25'
                  : 'border-amber-500/40 bg-[var(--bw-surface)] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]'
              }`}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {!ownerLaunchApproved
                ? 'Unlock Launch Approval →'
                : !pcConnected
                  ? 'Launch Unavailable (PC Offline)'
                  : 'Request Kronos Launch'}
            </button>
          </div>
        </div>

        {feedback && (
          <div
            role="status"
            className={`mt-3 rounded-md border px-3 py-2 text-xs ${
              feedback.kind === 'error'
                ? 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
                : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
            }`}
          >
            {feedback.text}
          </div>
        )}

        {preflight && (
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-3">
              <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 mb-1.5">
                Offline Preflight Passed ({preflight.mapId})
              </div>
              <ul className="space-y-1 text-xs text-[var(--bw-text-secondary)]">
                {preflight.passedChecks.map((c) => (
                  <li key={c} className="flex items-start gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 shrink-0 mt-0.5" />
                    <span>{c}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-lg border border-amber-500/30 bg-amber-500/5 p-3">
              <div className="text-xs font-semibold text-amber-800 dark:text-amber-300 mb-1.5">
                Honesty &amp; Safety Gates
              </div>
              <ul className="space-y-1 text-xs text-[var(--bw-text-secondary)]">
                {preflight.warnings.map((w) => (
                  <li key={w} className="flex items-start gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </section>

      {/* 14-Item Strict In-Game Gameplay Verification Checklist */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5">
        <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="font-display text-base font-semibold text-[var(--bw-text)]">
              14-Point Live In-Game Verification Checklist
            </h3>
            <p className="text-xs text-[var(--bw-muted)]">
              Strict honesty policy: Offline checks NEVER promote an item to GREEN. Recording GREEN requires explicit owner confirmation + live private-match evidence.
            </p>
          </div>
          <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
            <span className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-emerald-700 dark:text-emerald-300">
              {greenCount} GREEN
            </span>
            <span className="rounded border border-amber-500/40 bg-amber-500/10 px-2 py-0.5 text-amber-800 dark:text-amber-300">
              {yellowCount} YELLOW
            </span>
          </div>
        </div>

        <div className="space-y-2.5">
          {items.map((item) => {
            const isEditing = activeItemId === item.id;
            return (
              <div
                key={item.id}
                className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3.5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[var(--bw-muted)]">
                        #{String(item.number).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-medium text-[var(--bw-text)]">{item.label}</span>
                    </div>
                    <p className="text-xs text-[var(--bw-muted)]">{item.offlineChecksSummary}</p>
                    {item.runtimeEvidenceNote && (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300 font-mono">
                        Live evidence: {item.runtimeEvidenceNote}
                      </p>
                    )}
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`rounded border px-2 py-0.5 font-mono text-[11px] font-semibold ${STATUS_BADGE[item.status]}`}
                    >
                      {item.status}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveItemId(isEditing ? null : item.id);
                        setEvidenceInput(item.runtimeEvidenceNote || '');
                        setOwnerConfirmed(item.verifiedByOwner);
                      }}
                      className="rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-2.5 py-1 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                    >
                      {isEditing ? 'Close' : 'Record Live Result'}
                    </button>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-3 space-y-2.5 border-t border-[var(--bw-border)] pt-3">
                    <div>
                      <label
                        htmlFor={`evidence-${item.id}`}
                        className="block text-xs font-medium text-[var(--bw-muted)] mb-1"
                      >
                        Live Private-Match Evidence (map, round, measured FPS / crash log note — min 12 chars for GREEN)
                      </label>
                      <input
                        id={`evidence-${item.id}`}
                        type="text"
                        value={evidenceInput}
                        onChange={(e) => setEvidenceInput(e.target.value)}
                        placeholder="e.g., Verified in BO7 private match on The Giant round 10 — 114 FPS avg, zero collision clips"
                        className="w-full rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface)] px-3 py-1.5 text-xs text-[var(--bw-text)]"
                      />
                    </div>
                    <label className="flex items-center gap-2 text-xs text-[var(--bw-text)]">
                      <input
                        type="checkbox"
                        checked={ownerConfirmed}
                        onChange={(e) => setOwnerConfirmed(e.target.checked)}
                        className="rounded border-[var(--bw-border)]"
                      />
                      <span>I confirm this was verified live inside an authorized BO7 private match (not offline only).</span>
                    </label>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void submitVerification(item.id, 'GREEN')}
                        className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        Verify Live (GREEN)
                      </button>
                      <button
                        type="button"
                        onClick={() => void submitVerification(item.id, 'YELLOW')}
                        className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
                      >
                        Keep Offline (YELLOW)
                      </button>
                      <button
                        type="button"
                        onClick={() => void submitVerification(item.id, 'RED')}
                        className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-300"
                      >
                        Flag Failed (RED)
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>
        </>
      )}
    </div>
  );
};
