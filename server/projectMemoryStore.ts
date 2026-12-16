/**
 * Persistent Project Memory, Rollback Snapshots, Drive Sync Cache, and Nexus Outbox Store.
 *
 * Stored atomically inside confined `data/` directory so agents never repeat already-verified
 * work across restarts, rollback snapshots protect every state mutation, and Nexus handoff
 * packets queue safely while waiting for local PC access.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WorkspaceState } from '../src/types/blackwing.ts';
import { splitUploadedBundle } from '../blocker_doctor/uploadPatcher.ts';

export interface CompletedMemoryEntry {
  id: string;
  dedupeKey: string;
  blockerId: string;
  title: string;
  assignedAgent: string;
  reviewerModel: string;
  sourceHash: string;
  completedAt: string;
  verificationStatus: 'verified-patch' | 'verified-diagnostic' | 'review-flagged';
  summary: string;
  unifiedPatch: string;
  independentReviewNotes: string[];
  findingsCount: number;
}

export interface DriveSyncRecord {
  fileId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string | null;
  md5Checksum: string | null;
  contentSha256: string;
  syncedAt: string;
  splitFileNames: string[];
  wasMultiFileBundle: boolean;
}

export interface RollbackSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  state: WorkspaceState;
}

export interface NexusOutboxPacket {
  id: string;
  createdAt: string;
  kind: 'patch-handoff' | 'blocker-report' | 'regression-result' | 'owner-decision';
  targetAgent: string;
  title: string;
  payloadSummary: string;
  unifiedPatch?: string;
  deliveryStatus: 'queued-offline' | 'delivered' | 'retry-scheduled';
  attempts: number;
  lastAttemptAt: string | null;
  lastError: string | null;
}

export interface RegressionRunRecord {
  id: string;
  ranAt: string;
  command: string;
  exitCode: number;
  passed: number;
  failed: number;
  total: number;
  durationMs: number;
  summary: string;
}

export interface TaskRecoveryRecord {
  taskId: string;
  blockerId: string;
  originalAgent: string;
  reassignedAgent: string;
  reason: string;
  retryCount: number;
  recoveredAt: string;
}

export interface ProjectMemoryData {
  schemaVersion: 1;
  updatedAt: string;
  completedWork: CompletedMemoryEntry[];
  driveSync: DriveSyncRecord | null;
  snapshots: RollbackSnapshot[];
  nexusOutbox: NexusOutboxPacket[];
  regressionRuns: RegressionRunRecord[];
  recoveryLog: TaskRecoveryRecord[];
  singleLinkerLock: {
    locked: boolean;
    holderTaskId: string | null;
    acquiredAt: string | null;
  };
}

export function sha256Text(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

function createEmptyMemory(): ProjectMemoryData {
  return {
    schemaVersion: 1,
    updatedAt: new Date().toISOString(),
    completedWork: [],
    driveSync: null,
    snapshots: [],
    nexusOutbox: [],
    regressionRuns: [],
    recoveryLog: [],
    singleLinkerLock: {
      locked: false,
      holderTaskId: null,
      acquiredAt: null,
    },
  };
}

export class ProjectMemoryStore {
  private readonly baseDir: string;
  private readonly memoryPath: string;
  private readonly driveContentPath: string;

  constructor(baseDir: string) {
    const resolved = path.resolve(baseDir);
    this.baseDir = resolved;
    this.memoryPath = path.resolve(resolved, 'project-memory.json');
    this.driveContentPath = path.resolve(resolved, 'drive-sync-bundle.txt');

    if (
      !this.memoryPath.startsWith(resolved + path.sep) ||
      !this.driveContentPath.startsWith(resolved + path.sep)
    ) {
      throw new Error('ProjectMemoryStore paths escape confined data directory.');
    }
  }

  private hydrateDriveSyncFromDisk(): DriveSyncRecord | null {
    try {
      if (!fs.existsSync(this.driveContentPath)) {
        return null;
      }
      const stat = fs.statSync(this.driveContentPath);
      if (!stat.isFile() || stat.size === 0) {
        return null;
      }
      const raw = fs.readFileSync(this.driveContentPath, 'utf8');
      const split = splitUploadedBundle('ALL_8_GEMINI_FILES_COMBINED.txt', raw);
      return {
        fileId: '1kzJvFic3FGAsRGgqZMiOWjMBG3vW3yID',
        fileName: 'ALL_8_GEMINI_FILES_COMBINED.txt',
        mimeType: 'text/plain',
        sizeBytes: Buffer.byteLength(raw, 'utf8'),
        modifiedTime: stat.mtime.toISOString(),
        md5Checksum: null,
        contentSha256: sha256Text(raw),
        syncedAt: stat.mtime.toISOString(),
        splitFileNames: split.files.map((f) => f.filename),
        wasMultiFileBundle: split.wasMultiFileBundle,
      };
    } catch {
      return null;
    }
  }

  public read(): ProjectMemoryData {
    try {
      if (!fs.existsSync(this.memoryPath)) {
        const empty = createEmptyMemory();
        const hydrated = this.hydrateDriveSyncFromDisk();
        if (hydrated) {
          empty.driveSync = hydrated;
        }
        return empty;
      }
      const raw = JSON.parse(fs.readFileSync(this.memoryPath, 'utf8')) as Partial<ProjectMemoryData>;
      const empty = createEmptyMemory();
      const driveSync =
        raw.driveSync && typeof raw.driveSync === 'object'
          ? raw.driveSync
          : this.hydrateDriveSyncFromDisk();
      return {
        schemaVersion: 1,
        updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : empty.updatedAt,
        completedWork: Array.isArray(raw.completedWork) ? raw.completedWork : [],
        driveSync,
        snapshots: Array.isArray(raw.snapshots) ? raw.snapshots : [],
        nexusOutbox: Array.isArray(raw.nexusOutbox) ? raw.nexusOutbox : [],
        regressionRuns: Array.isArray(raw.regressionRuns) ? raw.regressionRuns : [],
        recoveryLog: Array.isArray(raw.recoveryLog) ? raw.recoveryLog : [],
        singleLinkerLock:
          raw.singleLinkerLock && typeof raw.singleLinkerLock === 'object'
            ? raw.singleLinkerLock
            : empty.singleLinkerLock,
      };
    } catch {
      return createEmptyMemory();
    }
  }

  public write(data: ProjectMemoryData): ProjectMemoryData {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const next: ProjectMemoryData = {
      ...data,
      updatedAt: new Date().toISOString(),
    };
    const tmp = `${this.memoryPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
    fs.renameSync(tmp, this.memoryPath);
    return next;
  }

  public findCompletedByDedupeKey(dedupeKey: string): CompletedMemoryEntry | undefined {
    return this.read().completedWork.find((entry) => entry.dedupeKey === dedupeKey);
  }

  public recordCompletedWork(entry: CompletedMemoryEntry): ProjectMemoryData {
    const data = this.read();
    const filtered = data.completedWork.filter((e) => e.dedupeKey !== entry.dedupeKey);
    data.completedWork = [entry, ...filtered].slice(0, 120);
    return this.write(data);
  }

  public saveDriveSyncBundle(record: DriveSyncRecord, rawContent: string): ProjectMemoryData {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const tmp = `${this.driveContentPath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, rawContent, 'utf8');
    fs.renameSync(tmp, this.driveContentPath);

    const data = this.read();
    data.driveSync = record;
    return this.write(data);
  }

  public readSyncedDriveContent(): { record: DriveSyncRecord; content: string } | null {
    const data = this.read();
    if (!data.driveSync || !fs.existsSync(this.driveContentPath)) {
      return null;
    }
    return {
      record: data.driveSync,
      content: fs.readFileSync(this.driveContentPath, 'utf8'),
    };
  }

  public createRollbackSnapshot(state: WorkspaceState, reason: string): RollbackSnapshot {
    const data = this.read();
    const snapshot: RollbackSnapshot = {
      id: `snap-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      createdAt: new Date().toISOString(),
      reason: reason.slice(0, 180),
      state: structuredClone(state),
    };
    data.snapshots = [snapshot, ...data.snapshots].slice(0, 15);
    this.write(data);
    return snapshot;
  }

  public getRollbackSnapshot(snapshotId: string): RollbackSnapshot | undefined {
    return this.read().snapshots.find((s) => s.id === snapshotId);
  }

  public enqueueNexusPacket(
    packet: Omit<NexusOutboxPacket, 'id' | 'createdAt' | 'attempts' | 'lastAttemptAt' | 'lastError'>,
  ): NexusOutboxPacket {
    const data = this.read();
    const created: NexusOutboxPacket = {
      ...packet,
      id: `nx-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`,
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastAttemptAt: null,
      lastError: null,
    };
    data.nexusOutbox = [created, ...data.nexusOutbox].slice(0, 100);
    this.write(data);
    return created;
  }

  public recordRegressionRun(run: RegressionRunRecord): ProjectMemoryData {
    const data = this.read();
    data.regressionRuns = [run, ...data.regressionRuns].slice(0, 25);
    return this.write(data);
  }

  public recordRecovery(entry: TaskRecoveryRecord): ProjectMemoryData {
    const data = this.read();
    data.recoveryLog = [entry, ...data.recoveryLog].slice(0, 50);
    return this.write(data);
  }

  public getStorageReport(): {
    dataDirBytes: number;
    memoryEntries: number;
    snapshotCount: number;
    outboxCount: number;
    driveBundleBytes: number;
  } {
    let dataDirBytes = 0;
    if (fs.existsSync(this.baseDir)) {
      for (const name of fs.readdirSync(this.baseDir)) {
        const full = path.join(this.baseDir, name);
        try {
          const stat = fs.statSync(full);
          if (stat.isFile()) dataDirBytes += stat.size;
        } catch {
          // Ignore transient tmp files
        }
      }
    }
    const data = this.read();
    const driveBundleBytes = fs.existsSync(this.driveContentPath)
      ? fs.statSync(this.driveContentPath).size
      : 0;
    return {
      dataDirBytes,
      memoryEntries: data.completedWork.length,
      snapshotCount: data.snapshots.length,
      outboxCount: data.nexusOutbox.length,
      driveBundleBytes,
    };
  }

  public pruneStaleCache(): { removedSnapshots: number; removedDeliveredOutbox: number } {
    const data = this.read();
    const beforeSnaps = data.snapshots.length;
    const beforeOutbox = data.nexusOutbox.length;
    // Always preserve at least the 5 most recent rollback snapshots
    data.snapshots = data.snapshots.slice(0, 5);
    data.nexusOutbox = data.nexusOutbox.filter((p) => p.deliveryStatus !== 'delivered');
    this.write(data);
    return {
      removedSnapshots: Math.max(0, beforeSnaps - data.snapshots.length),
      removedDeliveredOutbox: Math.max(0, beforeOutbox - data.nexusOutbox.length),
    };
  }
}
