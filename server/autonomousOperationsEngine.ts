import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

// ============================================================================
// 1. AUTOMATIC PROGRESS RECONCILIATION TYPES
// ============================================================================

export type ReconcileReportTargetType = 'map_readiness' | 'blocker_status' | 'survival_status' | 'build_artifact';

export interface ReconciledAgentReport {
  id: string;
  ingestedAt: string;
  sourceAgentId: string;
  reportType: ReconcileReportTargetType;
  targetId: string;
  claimedStatus: string;
  evidenceSummary: string;
  evidenceHash: string;
  verified: boolean;
  staleAfterHours: number;
  status: 'accepted' | 'conflict_pending_review' | 'rejected_no_evidence';
}

export interface AgentReportConflict {
  id: string;
  detectedAt: string;
  targetId: string;
  reportType: ReconcileReportTargetType;
  reportA: { reportId: string; agentId: string; claimedStatus: string; evidenceSummary: string };
  reportB: { reportId: string; agentId: string; claimedStatus: string; evidenceSummary: string };
  status: 'open_pending_independent_review' | 'resolved';
  resolvedBy: string | null;
  resolvedAt: string | null;
  chosenStatus: string | null;
  resolutionEvidence: string | null;
}

// ============================================================================
// 2. DEVELOPER ERROR DIAGNOSTICS (GROUPED + REGRESSION GATE)
// ============================================================================

export interface GroupedDeveloperError {
  id: string;
  signature: string;
  category: 'compiler' | 'gsc_script' | 'linker' | 'runtime' | 'materials';
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
  failingLocations: Array<{ file: string; line: number | null }>;
  compilerVersionsSeen: string[];
  associatedKnownFix: string | null;
  dispatchedAgentId: string | null;
  status: 'open' | 'dispatched' | 'closed_verified';
  regressionTestPassed: boolean;
  regressionEvidence: string | null;
  closedBy: string | null;
  closedAt: string | null;
}

// ============================================================================
// 3. AUTOMATED BUILD PREPARATION QUEUE
// ============================================================================

export interface AutomatedBuildPrepItem {
  id: string;
  mapId: string;
  createdAt: string;
  requestedBy: string;
  status: 'blocked_prereqs' | 'queued_for_pc' | 'artifact_verified' | 'ready_for_owner_install';
  checks: {
    storageOk: boolean;
    dependenciesOk: boolean;
    authorizationOk: boolean;
    linkerFree: boolean;
  };
  blockingReasons: string[];
  artifactHash: string | null;
  artifactVerifiedAt: string | null;
  installPackageReady: boolean;
  rollbackManifestId: string | null;
  ownerNotifiedReady: boolean;
}

// ============================================================================
// 4. KRONOS COMPATIBILITY TRACKER (EDITOR vs IN-GAME RUNTIME STRICTLY SEPARATED)
// ============================================================================

export interface KronosCapabilityEntry {
  id: string;
  label: string;
  scope: 'editor_world_builder' | 'ingame_runtime';
  status: 'documented_supported' | 'experimental' | 'regression_detected' | 'unverified_runtime';
  notes: string;
}

export interface KronosCompatibilityState {
  installedKronosVersion: string | null;
  lastDetectedAt: string | null;
  detectionSource: 'pc_bridge_live' | 'not_detected_pc_offline';
  documentedSupportedInterfaces: string[];
  versionRegressions: Array<{ id: string; version: string; summary: string; detectedAt: string; status: 'open' | 'resolved' }>;
  editorCapabilities: KronosCapabilityEntry[];
  inGameRuntimeCapabilities: KronosCapabilityEntry[];
  separationNotice: string;
}

// ============================================================================
// 5. AUTOMATIC BACKUPS & RECOVERY (SHA-256 VERIFIED, PRESERVES FIRESTORE & AUTH)
// ============================================================================

export interface SystemBackupRecord {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  hubVersion: string;
  includedFiles: Array<{ fileName: string; bytes: number; sha256: string }>;
  bundleSha256: string;
  snapshotDir: string;
  preservesFirestoreAndAuth: true;
  verifiedAt: string | null;
  lastRestoredAt: string | null;
}

export interface ReleaseHistoryEntry {
  id: string;
  version: string;
  recordedAt: string;
  summary: string;
  artifactHash: string | null;
  classification: 'LIVE VERIFIED' | 'IMPLEMENTED — RUNTIME TEST PENDING' | 'EXPERIMENTAL' | 'BLOCKED';
}

export interface PersistedAutonomousOpsState {
  version: 1;
  reconciliation: {
    lastSuccessfulSyncAt: string | null;
    reports: ReconciledAgentReport[];
    conflicts: AgentReportConflict[];
    reconciledStatuses: Record<string, { status: string; agentId: string; updatedAt: string; evidenceHash: string }>;
  };
  scheduling: {
    lastScheduleRunAt: string | null;
    totalScheduledCount: number;
    abandonedTasksRescuedCount: number;
    lastScheduleSummary: string | null;
  };
  diagnostics: {
    groupedErrors: GroupedDeveloperError[];
    compilerVersionsObserved: string[];
  };
  buildPrep: {
    queue: AutomatedBuildPrepItem[];
    ownerNotifications: Array<{ id: string; at: string; title: string; detail: string; acknowledged: boolean }>;
  };
  kronos: KronosCompatibilityState;
  backups: {
    records: SystemBackupRecord[];
    releaseHistory: ReleaseHistoryEntry[];
    lastRecoveryTestAt: string | null;
    lastRecoveryTestPassed: boolean | null;
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
}

function sha256Text(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

const KNOWN_FIX_LIBRARY: Array<{ pattern: RegExp; category: GroupedDeveloperError['category']; fix: string; agentId: string }> = [
  {
    pattern: /usage of thread modifier on a builtin call/i,
    category: 'gsc_script',
    fix: 'Wrap the builtin call inside a user-defined GSC helper function before invoking it with thread.',
    agentId: 'bw-gamedev',
  },
  {
    pattern: /fastfile|zone.*not found|host map|world_registration/i,
    category: 'linker',
    fix: 'Verify standalone FastFile registration table and isolated Kronus mod manifest (Rule 001 safe; never overwrite stock BO7 files).',
    agentId: 'bw-anti-3',
  },
  {
    pattern: /material|shader|alpha|transparen|glass|foliage|water/i,
    category: 'materials',
    fix: 'Inspect BO7 transparent shader blend flags and alpha sorting probe on RTX 3060.',
    agentId: 'agent-claude-2',
  },
  {
    pattern: /navmesh|pathnode|collision|clip brush/i,
    category: 'compiler',
    fix: 'Seal clip brushes and re-export navmesh traversal links before running offline geometry validation.',
    agentId: 'bw-codex-12',
  },
];

const SOURCE_FILE_LINE_RE = /([A-Za-z0-9_./\\-]+\.(?:gsc|gsh|csc|cs|py|cpp|hpp|h|json|csv|zone|map))(?::(\d+)|\((\d+)\)|\s+line\s+(\d+))/i;

function createDefaultState(): PersistedAutonomousOpsState {
  const now = new Date().toISOString();
  return {
    version: 1,
    reconciliation: {
      lastSuccessfulSyncAt: '2026-12-17T09:21:53.000Z',
      reports: [
        {
          id: 'rec-survival-source-compiled',
          ingestedAt: '2026-12-17T09:21:53.000Z',
          sourceAgentId: 'bw-gamedev',
          reportType: 'survival_status',
          targetId: 'bw_survival_original',
          claimedStatus: 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING',
          evidenceSummary: 'Latest agent report reconciled: Blackwing Survival GSC source compiled cleanly; GSCC artifact hash & live BO7 playtest remain pending.',
          evidenceHash: sha256Text('bw_survival_original:source_compiled_verification_pending'),
          verified: true,
          staleAfterHours: 24,
          status: 'accepted',
        },
      ],
      conflicts: [],
      reconciledStatuses: {
        'survival_status:bw_survival_original': {
          status: 'SOURCE COMPILED — ARTIFACT AND LIVE VERIFICATION PENDING',
          agentId: 'bw-gamedev',
          updatedAt: '2026-12-17T09:21:53.000Z',
          evidenceHash: sha256Text('bw_survival_original:source_compiled_verification_pending'),
        },
      },
    },
    scheduling: {
      lastScheduleRunAt: null,
      totalScheduledCount: 0,
      abandonedTasksRescuedCount: 0,
      lastScheduleSummary: null,
    },
    diagnostics: {
      groupedErrors: [],
      compilerVersionsObserved: ['station2-diagnostics-2.6.0'],
    },
    buildPrep: {
      queue: [],
      ownerNotifications: [],
    },
    kronos: {
      installedKronosVersion: null,
      lastDetectedAt: null,
      detectionSource: 'not_detected_pc_offline',
      documentedSupportedInterfaces: [
        'Isolated Kronus mod folder loading (Rule 001 zero stock BO7 modifications)',
        'Read-only Windows process & Kronus launcher probe (check_kronus_status)',
        'Owner-approved isolated Kronus launch (launch_kronus_mod)',
        'Owner-approved isolated Blackwing mod manifest toggle (mods_toggle)',
      ],
      versionRegressions: [],
      editorCapabilities: [
        { id: 'ed-world-builder', label: 'World Builder Geometry & Brush Authoring', scope: 'editor_world_builder', status: 'documented_supported', notes: 'Offline authoring / conversion pipeline only; does not imply live BO7 loading.' },
        { id: 'ed-asset-spawn', label: 'Editor Asset Spawning & Placement', scope: 'editor_world_builder', status: 'documented_supported', notes: 'Entity placement schemas validated offline.' },
        { id: 'ed-collision', label: 'Collision Hull & Clip Export', scope: 'editor_world_builder', status: 'experimental', notes: 'Offline hull exporter drafted; live BO7 physics verification pending.' },
        { id: 'ed-animation', label: 'Animation & Rig Import', scope: 'editor_world_builder', status: 'experimental', notes: 'Reference specs separated from authorized integration assets.' },
        { id: 'ed-materials', label: 'Material & Transparency Probe Authoring', scope: 'editor_world_builder', status: 'experimental', notes: 'Transparency probe authored offline; live RTX 3060 verification pending.' },
      ],
      inGameRuntimeCapabilities: [
        { id: 'rt-independent-world', label: 'Independent Native Map Loading (No Stock Host)', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Blocker #1 unresolved — requires genuine live BO7 runtime proof.' },
        { id: 'rt-asset-spawn', label: 'In-Game Dynamic Asset & AI Spawning', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Blackwing Survival source compiled; artifact & live BO7 match verification pending.' },
        { id: 'rt-collision', label: 'Live In-Game Collision & Physics Stability', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Not yet tested inside live BO7 client.' },
        { id: 'rt-animation', label: 'Live Character & Weapon Animation Playback', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Requires live BO7 runtime capture.' },
        { id: 'rt-materials', label: 'Live Transparent Materials (Glass, Foliage, Water, Decals)', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Blocker #4 — awaiting live RTX 3060 capture.' },
        { id: 'rt-map-switch', label: 'Live 20-Cycle In-Game Map Switching', scope: 'ingame_runtime', status: 'unverified_runtime', notes: 'Blocker #6 — Python prototype only (0/20 live BO7 cycles).' },
      ],
      separationNotice:
        'Editor / World Builder offline capabilities are tracked strictly separately from live BO7 in-game runtime capabilities. Offline editor support never counts as live in-game verification.',
    },
    backups: {
      records: [],
      releaseHistory: [
        {
          id: 'rel-hist-2-7-0',
          version: '2.7.0',
          recordedAt: now,
          summary: 'Autonomous Operations Upgrade: 7-day Owner Approval Center + PC Auth Gate Sync, Survival Reconciliation, Reconciliation Conflict Review, Intelligent Scheduling, Grouped Diagnostics + Regression Gate, Build Prep, Kronos Tracker, Ready to Play & SHA-256 Backups.',
          artifactHash: null,
          classification: 'IMPLEMENTED — RUNTIME TEST PENDING',
        },
      ],
      lastRecoveryTestAt: null,
      lastRecoveryTestPassed: null,
    },
  };
}

export class AutonomousOperationsEngine {
  private readonly dataDir: string;
  private readonly storePath: string;
  private state: PersistedAutonomousOpsState;

  constructor(dataDir: string) {
    this.dataDir = path.resolve(dataDir);
    this.storePath = path.resolve(this.dataDir, 'autonomous-operations-state.json');
    this.state = this.loadState();
  }

  private loadState(): PersistedAutonomousOpsState {
    const baseline = createDefaultState();
    if (!fs.existsSync(this.storePath)) return baseline;
    try {
      const parsed = JSON.parse(fs.readFileSync(this.storePath, 'utf8')) as Partial<PersistedAutonomousOpsState>;
      return {
        ...baseline,
        ...parsed,
        reconciliation: parsed.reconciliation ? { ...baseline.reconciliation, ...parsed.reconciliation } : baseline.reconciliation,
        scheduling: parsed.scheduling ? { ...baseline.scheduling, ...parsed.scheduling } : baseline.scheduling,
        diagnostics: parsed.diagnostics ? { ...baseline.diagnostics, ...parsed.diagnostics } : baseline.diagnostics,
        buildPrep: parsed.buildPrep ? { ...baseline.buildPrep, ...parsed.buildPrep } : baseline.buildPrep,
        kronos: parsed.kronos ? { ...baseline.kronos, ...parsed.kronos } : baseline.kronos,
        backups: parsed.backups ? { ...baseline.backups, ...parsed.backups } : baseline.backups,
      };
    } catch {
      return baseline;
    }
  }

  private saveState(): void {
    try {
      fs.mkdirSync(this.dataDir, { recursive: true });
      const tmp = `${this.storePath}.${process.pid}.${Date.now()}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.state, null, 2), 'utf8');
      fs.renameSync(tmp, this.storePath);
    } catch {
      // Non-fatal in read-only test harnesses
    }
  }

  // ── §1 Automatic Progress Reconciliation ──────────────────────────────────

  public reconcileAgentReport(input: {
    sourceAgentId: string;
    reportType: ReconcileReportTargetType;
    targetId: string;
    claimedStatus: string;
    evidenceSummary: string;
    evidenceHash?: string;
  }): {
    ok: boolean;
    statusCode: number;
    report: ReconciledAgentReport;
    conflict: AgentReportConflict | null;
    error?: string;
  } {
    const sourceAgentId = input.sourceAgentId.trim();
    const targetId = input.targetId.trim();
    const claimedStatus = input.claimedStatus.trim();
    const evidenceSummary = input.evidenceSummary.trim();

    if (!sourceAgentId || /ollama/i.test(sourceAgentId)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Valid non-Ollama sourceAgentId is required.',
        report: null as unknown as ReconciledAgentReport,
        conflict: null,
      };
    }

    const now = new Date().toISOString();
    const hasEvidence = evidenceSummary.length >= 10;
    const evHash = input.evidenceHash?.trim() || sha256Text(`${sourceAgentId}:${targetId}:${claimedStatus}:${evidenceSummary}`);

    if (!hasEvidence) {
      const rejected: ReconciledAgentReport = {
        id: makeId('rec'),
        ingestedAt: now,
        sourceAgentId,
        reportType: input.reportType,
        targetId,
        claimedStatus,
        evidenceSummary,
        evidenceHash: evHash,
        verified: false,
        staleAfterHours: 24,
        status: 'rejected_no_evidence',
      };
      this.state.reconciliation.reports.unshift(rejected);
      this.state.reconciliation.reports = this.state.reconciliation.reports.slice(0, 100);
      this.saveState();
      return {
        ok: false,
        statusCode: 400,
        report: rejected,
        conflict: null,
        error: 'Report rejected: verified evidenceSummary (minimum 10 characters) is required to update status.',
      };
    }

    const key = `${input.reportType}:${targetId}`;
    const existing = this.state.reconciliation.reconciledStatuses[key];

    // Detect conflicting agent reports from a DIFFERENT agent claiming a different status
    if (
      existing &&
      existing.agentId !== sourceAgentId &&
      existing.status.toLowerCase() !== claimedStatus.toLowerCase()
    ) {
      const report: ReconciledAgentReport = {
        id: makeId('rec'),
        ingestedAt: now,
        sourceAgentId,
        reportType: input.reportType,
        targetId,
        claimedStatus,
        evidenceSummary,
        evidenceHash: evHash,
        verified: false,
        staleAfterHours: 24,
        status: 'conflict_pending_review',
      };
      const prevReport = this.state.reconciliation.reports.find(
        (r) => r.targetId === targetId && r.reportType === input.reportType && r.status === 'accepted',
      );
      const conflict: AgentReportConflict = {
        id: makeId('conf'),
        detectedAt: now,
        targetId,
        reportType: input.reportType,
        reportA: {
          reportId: prevReport?.id ?? 'baseline',
          agentId: existing.agentId,
          claimedStatus: existing.status,
          evidenceSummary: prevReport?.evidenceSummary ?? 'Prior reconciled state',
        },
        reportB: {
          reportId: report.id,
          agentId: sourceAgentId,
          claimedStatus,
          evidenceSummary,
        },
        status: 'open_pending_independent_review',
        resolvedBy: null,
        resolvedAt: null,
        chosenStatus: null,
        resolutionEvidence: null,
      };
      this.state.reconciliation.reports.unshift(report);
      this.state.reconciliation.conflicts.unshift(conflict);
      this.state.reconciliation.reports = this.state.reconciliation.reports.slice(0, 100);
      this.state.reconciliation.conflicts = this.state.reconciliation.conflicts.slice(0, 60);
      this.saveState();
      return { ok: true, statusCode: 202, report, conflict };
    }

    const accepted: ReconciledAgentReport = {
      id: makeId('rec'),
      ingestedAt: now,
      sourceAgentId,
      reportType: input.reportType,
      targetId,
      claimedStatus,
      evidenceSummary,
      evidenceHash: evHash,
      verified: true,
      staleAfterHours: 24,
      status: 'accepted',
    };
    this.state.reconciliation.reports.unshift(accepted);
    this.state.reconciliation.reports = this.state.reconciliation.reports.slice(0, 100);
    this.state.reconciliation.reconciledStatuses[key] = {
      status: claimedStatus,
      agentId: sourceAgentId,
      updatedAt: now,
      evidenceHash: evHash,
    };
    this.state.reconciliation.lastSuccessfulSyncAt = now;
    this.saveState();
    return { ok: true, statusCode: 201, report: accepted, conflict: null };
  }

  public resolveAgentReportConflict(input: {
    conflictId: string;
    reviewerAgentId: string;
    chosenStatus: string;
    resolutionEvidence: string;
  }): { ok: true; conflict: AgentReportConflict } | { ok: false; statusCode: number; error: string } {
    const conflict = this.state.reconciliation.conflicts.find((c) => c.id === input.conflictId);
    if (!conflict) {
      return { ok: false, statusCode: 404, error: 'Conflict record not found.' };
    }
    const reviewer = input.reviewerAgentId.trim();
    if (!reviewer || /ollama/i.test(reviewer)) {
      return { ok: false, statusCode: 400, error: 'Independent non-Ollama reviewerAgentId is required.' };
    }
    if (
      reviewer.toLowerCase() === conflict.reportA.agentId.toLowerCase() ||
      reviewer.toLowerCase() === conflict.reportB.agentId.toLowerCase()
    ) {
      return {
        ok: false,
        statusCode: 403,
        error: `Independent review required: "${reviewer}" authored one of the conflicting reports and cannot self-resolve.`,
      };
    }
    const evidence = input.resolutionEvidence.trim();
    if (evidence.length < 10) {
      return { ok: false, statusCode: 400, error: 'Concrete resolution evidence (min 10 chars) is required.' };
    }
    const now = new Date().toISOString();
    conflict.status = 'resolved';
    conflict.resolvedBy = reviewer;
    conflict.resolvedAt = now;
    conflict.chosenStatus = input.chosenStatus.trim();
    conflict.resolutionEvidence = evidence.slice(0, 600);

    const key = `${conflict.reportType}:${conflict.targetId}`;
    this.state.reconciliation.reconciledStatuses[key] = {
      status: conflict.chosenStatus,
      agentId: reviewer,
      updatedAt: now,
      evidenceHash: sha256Text(`${conflict.id}:${reviewer}:${conflict.chosenStatus}:${evidence}`),
    };
    this.state.reconciliation.lastSuccessfulSyncAt = now;
    this.saveState();
    return { ok: true, conflict };
  }

  public getStaleReconciliationItems(staleHours = 24) {
    const cutoff = Date.now() - staleHours * 3_600_000;
    return Object.entries(this.state.reconciliation.reconciledStatuses)
      .filter(([, entry]) => Date.parse(entry.updatedAt) < cutoff)
      .map(([key, entry]) => ({ key, ...entry }));
  }

  // ── §3 Intelligent Task Scheduling Telemetry & Prioritization ─────────────

  public recordIntelligentScheduleRun(input: {
    assignedCount: number;
    abandonedRescued: number;
    summary: string;
  }) {
    this.state.scheduling.lastScheduleRunAt = new Date().toISOString();
    this.state.scheduling.totalScheduledCount += input.assignedCount;
    this.state.scheduling.abandonedTasksRescuedCount += input.abandonedRescued;
    this.state.scheduling.lastScheduleSummary = input.summary;
    this.saveState();
    return this.state.scheduling;
  }

  // ── §4 Developer Error Diagnostics (Grouped + Regression Gate) ────────────

  public ingestDeveloperErrorLog(input: {
    logText: string;
    compilerVersion?: string;
    dispatchToAgent?: boolean;
  }): {
    groupedError: GroupedDeveloperError;
    isRecurring: boolean;
    associatedKnownFix: string | null;
    dispatchedAgentId: string | null;
  } {
    const raw = String(input.logText ?? '').slice(0, 20_000);
    const compilerVer = (input.compilerVersion?.trim() || 'station2-diagnostics-2.6.0').slice(0, 64);
    if (!this.state.diagnostics.compilerVersionsObserved.includes(compilerVer)) {
      this.state.diagnostics.compilerVersionsObserved.push(compilerVer);
    }

    const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const firstErrLine =
      lines.find((l) => /\b(error|fatal|exception|failed|usage of thread modifier)\b/i.test(l)) ?? lines[0] ?? 'Unknown compiler error';
    const refMatch = firstErrLine.match(SOURCE_FILE_LINE_RE) ?? raw.match(SOURCE_FILE_LINE_RE);
    const file = refMatch ? refMatch[1] : null;
    const lineNum = refMatch ? Number(refMatch[2] || refMatch[3] || refMatch[4] || 0) || null : null;

    // Normalize signature by removing dynamic line numbers/timestamps so recurring errors group cleanly
    const normalizedSig = firstErrLine
      .replace(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z?\s*/i, '')
      .replace(/:\d+\b/g, ':<line>')
      .trim()
      .slice(0, 220);

    const known = KNOWN_FIX_LIBRARY.find((k) => k.pattern.test(raw));
    const now = new Date().toISOString();

    let existing = this.state.diagnostics.groupedErrors.find(
      (e) => e.signature.toLowerCase() === normalizedSig.toLowerCase(),
    );
    let isRecurring = false;

    if (existing) {
      isRecurring = true;
      existing.occurrences += 1;
      existing.lastSeenAt = now;
      if (file && !existing.failingLocations.some((loc) => loc.file === file && loc.line === lineNum)) {
        existing.failingLocations.push({ file, line: lineNum });
      }
      if (!existing.compilerVersionsSeen.includes(compilerVer)) {
        existing.compilerVersionsSeen.push(compilerVer);
      }
      if (existing.status === 'closed_verified') {
        // Regression reopened!
        existing.status = 'open';
        existing.regressionTestPassed = false;
      }
    } else {
      existing = {
        id: makeId('errgrp'),
        signature: normalizedSig,
        category: known?.category ?? 'compiler',
        occurrences: 1,
        firstSeenAt: now,
        lastSeenAt: now,
        failingLocations: file ? [{ file, line: lineNum }] : [],
        compilerVersionsSeen: [compilerVer],
        associatedKnownFix: known?.fix ?? null,
        dispatchedAgentId: input.dispatchToAgent !== false ? (known?.agentId ?? 'bw-codex-1') : null,
        status: input.dispatchToAgent !== false ? 'dispatched' : 'open',
        regressionTestPassed: false,
        regressionEvidence: null,
        closedBy: null,
        closedAt: null,
      };
      this.state.diagnostics.groupedErrors.unshift(existing);
      this.state.diagnostics.groupedErrors = this.state.diagnostics.groupedErrors.slice(0, 80);
    }

    this.saveState();
    return {
      groupedError: existing,
      isRecurring,
      associatedKnownFix: existing.associatedKnownFix,
      dispatchedAgentId: existing.dispatchedAgentId,
    };
  }

  public closeDeveloperErrorWithRegression(input: {
    errorId: string;
    regressionTestPassed: boolean;
    regressionEvidence: string;
    closedBy: string;
  }): { ok: true; errorRecord: GroupedDeveloperError } | { ok: false; statusCode: number; error: string } {
    const rec = this.state.diagnostics.groupedErrors.find((e) => e.id === input.errorId);
    if (!rec) {
      return { ok: false, statusCode: 404, error: 'Grouped developer error not found.' };
    }
    if (!input.regressionTestPassed) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Cannot close issue: a passing regression test is mandatory before closing developer errors.',
      };
    }
    const evidence = input.regressionEvidence.trim();
    if (evidence.length < 10) {
      return {
        ok: false,
        statusCode: 400,
        error: 'Regression test evidence (minimum 10 characters, e.g. test command + output) is required.',
      };
    }
    rec.regressionTestPassed = true;
    rec.regressionEvidence = evidence.slice(0, 600);
    rec.status = 'closed_verified';
    rec.closedBy = input.closedBy;
    rec.closedAt = new Date().toISOString();
    this.saveState();
    return { ok: true, errorRecord: rec };
  }

  // ── §5 Automated Build Preparation ────────────────────────────────────────

  public prepareAutomatedBuild(input: {
    mapId: string;
    estimatedBuildGb?: number;
    storageCanRun: boolean;
    storageReasons: string[];
    dependenciesValid: boolean;
    authorizationActive: boolean;
    linkerFree: boolean;
    linkerLockOwner: string | null;
    requestedBy: string;
  }): AutomatedBuildPrepItem {
    const blockingReasons: string[] = [];
    if (!input.storageCanRun) blockingReasons.push(...input.storageReasons);
    if (!input.dependenciesValid) blockingReasons.push('Unresolved map/script dependencies detected.');
    if (!input.authorizationActive) {
      blockingReasons.push('No active 7-day offline authorization lease or explicit approval for this map scope.');
    }
    if (!input.linkerFree) {
      blockingReasons.push(`Linker currently locked by ${input.linkerLockOwner ?? 'active build'}.`);
    }

    const item: AutomatedBuildPrepItem = {
      id: makeId('bprep'),
      mapId: input.mapId.trim() || 'bw_survival_original',
      createdAt: new Date().toISOString(),
      requestedBy: input.requestedBy,
      status: blockingReasons.length === 0 ? 'queued_for_pc' : 'blocked_prereqs',
      checks: {
        storageOk: input.storageCanRun,
        dependenciesOk: input.dependenciesValid,
        authorizationOk: input.authorizationActive,
        linkerFree: input.linkerFree,
      },
      blockingReasons,
      artifactHash: null,
      artifactVerifiedAt: null,
      installPackageReady: false,
      rollbackManifestId: blockingReasons.length === 0 ? makeId('rbm') : null,
      ownerNotifiedReady: false,
    };

    this.state.buildPrep.queue.unshift(item);
    this.state.buildPrep.queue = this.state.buildPrep.queue.slice(0, 40);
    this.saveState();
    return item;
  }

  public verifyBuildPrepArtifact(input: {
    buildPrepId: string;
    artifactHash: string;
    actor: string;
  }): { ok: true; item: AutomatedBuildPrepItem } | { ok: false; statusCode: number; error: string } {
    const item = this.state.buildPrep.queue.find((q) => q.id === input.buildPrepId);
    if (!item) return { ok: false, statusCode: 404, error: 'Build prep item not found.' };
    const hash = input.artifactHash.trim();
    if (!/^[a-f0-9]{16,64}$/i.test(hash)) {
      return { ok: false, statusCode: 400, error: 'Valid SHA-256 hex artifactHash (16–64 hex chars) is required.' };
    }
    const now = new Date().toISOString();
    item.artifactHash = hash.toLowerCase();
    item.artifactVerifiedAt = now;
    item.installPackageReady = true;
    item.rollbackManifestId = item.rollbackManifestId ?? makeId('rbm');
    item.status = 'ready_for_owner_install';
    item.ownerNotifiedReady = true;

    this.state.buildPrep.ownerNotifications.unshift({
      id: makeId('own-notif'),
      at: now,
      title: `Build Artifact Verified & Install/Rollback Package Ready: ${item.mapId}`,
      detail: `SHA-256 ${item.artifactHash.slice(0, 16)} verified by ${input.actor}. Rollback manifest ${item.rollbackManifestId} prepared. Ready for explicit Owner installation approval.`,
      acknowledged: false,
    });
    this.state.buildPrep.ownerNotifications = this.state.buildPrep.ownerNotifications.slice(0, 30);
    this.saveState();
    return { ok: true, item };
  }

  // ── §6 Kronos Compatibility Tracker ───────────────────────────────────────

  public updateKronosTelemetry(input: {
    installedVersion?: string | null;
    regressionSummary?: string | null;
  }) {
    const now = new Date().toISOString();
    if (input.installedVersion?.trim()) {
      this.state.kronos.installedKronosVersion = input.installedVersion.trim().slice(0, 64);
      this.state.kronos.lastDetectedAt = now;
      this.state.kronos.detectionSource = 'pc_bridge_live';
    }
    if (input.regressionSummary?.trim()) {
      this.state.kronos.versionRegressions.unshift({
        id: makeId('kreg'),
        version: this.state.kronos.installedKronosVersion ?? 'unknown',
        summary: input.regressionSummary.trim().slice(0, 300),
        detectedAt: now,
        status: 'open',
      });
      this.state.kronos.versionRegressions = this.state.kronos.versionRegressions.slice(0, 30);
    }
    this.saveState();
    return this.state.kronos;
  }

  // ── §9 Automatic Backups & Recovery (SHA-256 Verified) ────────────────────

  public createSystemBackup(input: { reason: string; actor: string; hubVersion: string }): SystemBackupRecord {
    const backupId = makeId('bkp');
    const snapshotDir = path.join(this.dataDir, 'backups', backupId);
    fs.mkdirSync(snapshotDir, { recursive: true });

    const candidateFiles = [
      'command-center-state.json',
      'station2-ai-mesh.json',
      'production-engineering-state.json',
      'autonomous-operations-state.json',
      'workspace-state.json',
    ];

    const includedFiles: Array<{ fileName: string; bytes: number; sha256: string }> = [];
    for (const fileName of candidateFiles) {
      const srcPath = path.join(this.dataDir, fileName);
      if (fs.existsSync(srcPath) && fs.statSync(srcPath).isFile()) {
        const content = fs.readFileSync(srcPath);
        const destPath = path.join(snapshotDir, fileName);
        fs.writeFileSync(destPath, content);
        includedFiles.push({
          fileName,
          bytes: content.length,
          sha256: crypto.createHash('sha256').update(content).digest('hex'),
        });
      }
    }

    const manifestPayload = JSON.stringify({ backupId, createdAt: new Date().toISOString(), includedFiles }, null, 2);
    fs.writeFileSync(path.join(snapshotDir, 'manifest.sha256.json'), manifestPayload, 'utf8');
    const bundleSha256 = sha256Text(manifestPayload);

    const record: SystemBackupRecord = {
      id: backupId,
      createdAt: new Date().toISOString(),
      createdBy: input.actor,
      reason: input.reason.trim().slice(0, 240) || 'Scheduled automatic Station 2 state backup',
      hubVersion: input.hubVersion,
      includedFiles,
      bundleSha256,
      snapshotDir,
      preservesFirestoreAndAuth: true,
      verifiedAt: new Date().toISOString(),
      lastRestoredAt: null,
    };

    this.state.backups.records.unshift(record);
    this.state.backups.records = this.state.backups.records.slice(0, 25);
    this.saveState();
    return record;
  }

  public verifyAndRecoverBackup(input: {
    backupId: string;
    actor: string;
    dryRun?: boolean;
  }): {
    ok: boolean;
    statusCode: number;
    verifiedFilesCount: number;
    mismatchedFiles: string[];
    restoredFilesCount: number;
    dryRun: boolean;
    error?: string;
  } {
    const rec = this.state.backups.records.find((r) => r.id === input.backupId);
    if (!rec) {
      return {
        ok: false,
        statusCode: 404,
        verifiedFilesCount: 0,
        mismatchedFiles: [],
        restoredFilesCount: 0,
        dryRun: Boolean(input.dryRun),
        error: 'Backup snapshot not found.',
      };
    }

    const mismatchedFiles: string[] = [];
    let verifiedFilesCount = 0;

    for (const fileInfo of rec.includedFiles) {
      const snapFile = path.join(rec.snapshotDir, fileInfo.fileName);
      if (!fs.existsSync(snapFile)) {
        mismatchedFiles.push(`${fileInfo.fileName} (missing)`);
        continue;
      }
      const actualHash = crypto.createHash('sha256').update(fs.readFileSync(snapFile)).digest('hex');
      if (actualHash !== fileInfo.sha256) {
        mismatchedFiles.push(`${fileInfo.fileName} (SHA-256 mismatch)`);
      } else {
        verifiedFilesCount += 1;
      }
    }

    const now = new Date().toISOString();
    if (mismatchedFiles.length > 0) {
      this.state.backups.lastRecoveryTestAt = now;
      this.state.backups.lastRecoveryTestPassed = false;
      this.saveState();
      return {
        ok: false,
        statusCode: 409,
        verifiedFilesCount,
        mismatchedFiles,
        restoredFilesCount: 0,
        dryRun: Boolean(input.dryRun),
        error: `Backup integrity check failed on: ${mismatchedFiles.join(', ')}. Aborted recovery to prevent corruption.`,
      };
    }

    let restoredFilesCount = 0;
    if (!input.dryRun) {
      for (const fileInfo of rec.includedFiles) {
        if (fileInfo.fileName === 'autonomous-operations-state.json') continue;
        const snapFile = path.join(rec.snapshotDir, fileInfo.fileName);
        const targetFile = path.join(this.dataDir, fileInfo.fileName);
        fs.copyFileSync(snapFile, targetFile);
        restoredFilesCount += 1;
      }
      rec.lastRestoredAt = now;
    }

    rec.verifiedAt = now;
    this.state.backups.lastRecoveryTestAt = now;
    this.state.backups.lastRecoveryTestPassed = true;
    this.saveState();

    return {
      ok: true,
      statusCode: 200,
      verifiedFilesCount,
      mismatchedFiles: [],
      restoredFilesCount,
      dryRun: Boolean(input.dryRun),
    };
  }

  public getOverview() {
    const staleItems = this.getStaleReconciliationItems(24);
    return {
      reconciliation: {
        lastSuccessfulSyncAt: this.state.reconciliation.lastSuccessfulSyncAt,
        reportsCount: this.state.reconciliation.reports.length,
        recentReports: this.state.reconciliation.reports.slice(0, 20),
        openConflicts: this.state.reconciliation.conflicts.filter((c) => c.status === 'open_pending_independent_review'),
        resolvedConflicts: this.state.reconciliation.conflicts.filter((c) => c.status === 'resolved').slice(0, 10),
        staleItems,
        reconciledStatuses: this.state.reconciliation.reconciledStatuses,
      },
      scheduling: this.state.scheduling,
      diagnostics: {
        groupedErrors: this.state.diagnostics.groupedErrors,
        openErrorsCount: this.state.diagnostics.groupedErrors.filter((e) => e.status !== 'closed_verified').length,
        compilerVersionsObserved: this.state.diagnostics.compilerVersionsObserved,
        regressionTestRequiredToClose: true,
      },
      buildPrep: this.state.buildPrep,
      kronos: this.state.kronos,
      backups: this.state.backups,
    };
  }
}
