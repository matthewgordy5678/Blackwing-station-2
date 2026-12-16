import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type FieldValue,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  isAuthorizedOwnerUser,
  OWNER_EMAIL,
  OperationType,
} from '../firebase';
import type { BlockerItem, OperatorGateItem, WorkspaceState } from '../types/blackwing';

export interface Station2CloudSettings {
  theme: 'dark' | 'light';
  autoApproveSafeOffline: boolean;
  notifyOwnerDecisions: boolean;
  suspendInBackground: boolean;
  currentVersion: string;
  hostedVersion: string;
}

export interface CloudAgentMessageInput {
  id: string;
  senderAgent: string;
  targetAgent: string;
  kind: 'patch-handoff' | 'blocker-report' | 'regression-result' | 'owner-decision' | 'status-sync';
  title: string;
  summary: string;
  deliveryStatus: 'queued-offline' | 'delivered' | 'retry-scheduled';
}

export interface CloudHistoryEntryInput {
  id: string;
  version: string;
  previousVersion: string;
  contributor: 'Anti' | 'Codex' | 'DeepSeek' | 'Game Dev' | 'Kilo' | 'Muse' | 'Google';
  title: string;
  summary: string;
  kind: 'baseline' | 'incremental_upgrade' | 'rollback' | 'deployment';
  backupSnapshotId: string;
  testsPassed: boolean;
  rule001Verified: boolean;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const VALID_SEMVER_RE = /^[0-9]+\.[0-9]+\.[0-9]+$/;
const VALID_SNAP_RE = /^[a-zA-Z0-9_.-]{1,128}$/;

function sanitizeId(raw: string, fallback: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
  return VALID_ID_RE.test(cleaned) ? cleaned : fallback;
}

function sanitizeSemver(raw: string): string {
  return VALID_SEMVER_RE.test(raw) ? raw : '2.5.0';
}

function sanitizeRuleSelections(rules: Record<string, number>): Record<string, number> {
  const entries = Object.entries(rules).slice(0, 32);
  const clean: Record<string, number> = {};
  for (const [key, val] of entries) {
    if (typeof key === 'string' && key.length > 0 && key.length <= 64 && typeof val === 'number' && Number.isFinite(val)) {
      clean[key] = val;
    }
  }
  return clean;
}

function requireOwnerUid(): string | null {
  const user = auth.currentUser;
  if (!user || !isAuthorizedOwnerUser(user) || !VALID_ID_RE.test(user.uid)) {
    return null;
  }
  return user.uid;
}

export async function ensureOwnerProfileDoc(
  settings: Station2CloudSettings,
  ruleSelections: Record<string, number>,
): Promise<boolean> {
  const uid = requireOwnerUid();
  if (!uid) return false;
  const profilePath = `station2/${uid}`;
  const ref = doc(db, 'station2', uid);
  const payload = {
    ownerId: uid,
    currentVersion: sanitizeSemver(settings.currentVersion),
    hostedVersion: sanitizeSemver(settings.hostedVersion),
    theme: settings.theme === 'light' ? 'light' : 'dark',
    autoApproveSafeOffline: Boolean(settings.autoApproveSafeOffline),
    notifyOwnerDecisions: Boolean(settings.notifyOwnerDecisions),
    suspendInBackground: Boolean(settings.suspendInBackground),
    ruleSelections: sanitizeRuleSelections(ruleSelections),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (!existingSnap.exists()) {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        currentVersion: payload.currentVersion,
        hostedVersion: payload.hostedVersion,
        theme: payload.theme,
        autoApproveSafeOffline: payload.autoApproveSafeOffline,
        notifyOwnerDecisions: payload.notifyOwnerDecisions,
        suspendInBackground: payload.suspendInBackground,
        ruleSelections: payload.ruleSelections,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }
}

export async function hydrateWorkspaceFromFirestore(
  baseState: WorkspaceState,
): Promise<{
  hydrated: boolean;
  state: WorkspaceState;
  settings?: Partial<Station2CloudSettings>;
  messagesCount: number;
  historyCount: number;
}> {
  const uid = requireOwnerUid();
  if (!uid) {
    return { hydrated: false, state: baseState, messagesCount: 0, historyCount: 0 };
  }

  const profilePath = `station2/${uid}`;
  let profileData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'station2', uid));
    if (!snap.exists()) {
      return { hydrated: false, state: baseState, messagesCount: 0, historyCount: 0 };
    }
    profileData = snap.data() as Record<string, unknown>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, profilePath);
  }

  const nextState: WorkspaceState = structuredClone(baseState);
  if (profileData?.ruleSelections && typeof profileData.ruleSelections === 'object') {
    nextState.ruleSelections = {
      ...nextState.ruleSelections,
      ...(profileData.ruleSelections as Record<string, number>),
    };
  }

  const blockersPath = `station2/${uid}/blockers`;
  try {
    const bQuery = query(
      collection(db, blockersPath),
      where('ownerId', '==', uid),
      limit(100),
    );
    const bSnap = await getDocs(bQuery);
    const byId = new Map<string, Partial<BlockerItem>>();
    bSnap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(docSnap.id, {
        status: d.status as BlockerItem['status'],
        priority: d.priority as BlockerItem['priority'],
        ownerTeam: typeof d.ownerAgent === 'string' ? d.ownerAgent : undefined,
        notes: typeof d.notes === 'string' ? d.notes : undefined,
      });
    });
    nextState.blockers = nextState.blockers.map((b) => {
      const patch = byId.get(sanitizeId(b.id, b.id));
      if (!patch) return b;
      return {
        ...b,
        status: patch.status ?? b.status,
        priority: patch.priority ?? b.priority,
        ownerTeam: patch.ownerTeam ?? b.ownerTeam,
        notes: patch.notes ?? b.notes,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, blockersPath);
  }

  const approvalsPath = `station2/${uid}/approvals`;
  try {
    const aQuery = query(
      collection(db, approvalsPath),
      where('ownerId', '==', uid),
      limit(100),
    );
    const aSnap = await getDocs(aQuery);
    const byGate = new Map<string, Partial<OperatorGateItem>>();
    aSnap.forEach((docSnap) => {
      const d = docSnap.data();
      byGate.set(docSnap.id, {
        authorized: typeof d.authorized === 'boolean' ? d.authorized : undefined,
        authorizedAt: typeof d.authorizedAt === 'string' ? d.authorizedAt : null,
        revokedAt: typeof d.revokedAt === 'string' ? d.revokedAt : null,
      });
    });
    nextState.operatorGates = nextState.operatorGates.map((g) => {
      const patch = byGate.get(sanitizeId(g.id, g.id));
      if (!patch) return g;
      return {
        ...g,
        authorized: patch.authorized ?? g.authorized,
        authorizedAt: patch.authorizedAt !== undefined ? patch.authorizedAt : g.authorizedAt,
        revokedAt: patch.revokedAt !== undefined ? patch.revokedAt : g.revokedAt,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, approvalsPath);
  }

  let messagesCount = 0;
  const messagesPath = `station2/${uid}/agentMessages`;
  try {
    const mQuery = query(collection(db, messagesPath), where('ownerId', '==', uid), limit(50));
    const mSnap = await getDocs(mQuery);
    messagesCount = mSnap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, messagesPath);
  }

  let historyCount = 0;
  const historyPath = `station2/${uid}/projectHistory`;
  try {
    const hQuery = query(collection(db, historyPath), where('ownerId', '==', uid), limit(50));
    const hSnap = await getDocs(hQuery);
    historyCount = hSnap.size;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, historyPath);
  }

  return {
    hydrated: true,
    state: nextState,
    settings: {
      theme: profileData?.theme === 'light' ? 'light' : 'dark',
      autoApproveSafeOffline:
        typeof profileData?.autoApproveSafeOffline === 'boolean'
          ? profileData.autoApproveSafeOffline
          : true,
      notifyOwnerDecisions:
        typeof profileData?.notifyOwnerDecisions === 'boolean'
          ? profileData.notifyOwnerDecisions
          : true,
      suspendInBackground:
        typeof profileData?.suspendInBackground === 'boolean'
          ? profileData.suspendInBackground
          : true,
      currentVersion:
        typeof profileData?.currentVersion === 'string' ? profileData.currentVersion : '2.5.0',
      hostedVersion:
        typeof profileData?.hostedVersion === 'string' ? profileData.hostedVersion : '2.4.0',
    },
    messagesCount,
    historyCount,
  };
}

export async function syncWorkspaceSnapshotToFirestore(
  state: WorkspaceState,
  settings: Station2CloudSettings,
): Promise<{ syncedBlockers: number; syncedApprovals: number }> {
  const uid = requireOwnerUid();
  if (!uid) return { syncedBlockers: 0, syncedApprovals: 0 };

  await ensureOwnerProfileDoc(settings, state.ruleSelections);

  let syncedBlockers = 0;
  for (const b of state.blockers.slice(0, 50)) {
    const blockerId = sanitizeId(b.id, `blk_${syncedBlockers}`);
    const pathStr = `station2/${uid}/blockers/${blockerId}`;
    const ref = doc(db, 'station2', uid, 'blockers', blockerId);
    const fields = {
      ownerId: uid,
      blockerId,
      title: b.title.slice(0, 240) || 'Blocker',
      priority: b.priority,
      status: b.status,
      ownerAgent: (b.ownerTeam || 'Unassigned').slice(0, 80),
      notes: (b.notes || '').slice(0, 2000),
    };
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: fields.title,
          priority: fields.priority,
          status: fields.status,
          ownerAgent: fields.ownerAgent,
          notes: fields.notes,
          updatedAt: serverTimestamp(),
        });
      }
      syncedBlockers += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathStr);
    }
  }

  let syncedApprovals = 0;
  for (const g of state.operatorGates.slice(0, 50)) {
    const gateId = sanitizeId(g.id, `gate_${syncedApprovals}`);
    const pathStr = `station2/${uid}/approvals/${gateId}`;
    const ref = doc(db, 'station2', uid, 'approvals', gateId);
    const fields: Record<string, string | boolean | null | FieldValue> = {
      ownerId: uid,
      gateId,
      label: g.title.slice(0, 200) || gateId,
      authorized: Boolean(g.authorized),
      authorizedAt: g.authorizedAt ? g.authorizedAt.slice(0, 64) : null,
      revokedAt: g.revokedAt ? g.revokedAt.slice(0, 64) : null,
    };
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          label: fields.label,
          authorized: fields.authorized,
          authorizedAt: fields.authorizedAt,
          revokedAt: fields.revokedAt,
          updatedAt: serverTimestamp(),
        });
      }
      syncedApprovals += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathStr);
    }
  }

  return { syncedBlockers, syncedApprovals };
}

export async function persistAgentMessageToFirestore(msg: CloudAgentMessageInput): Promise<boolean> {
  const uid = requireOwnerUid();
  if (!uid) return false;
  const msgId = sanitizeId(msg.id, `msg_${Date.now()}`);
  const pathStr = `station2/${uid}/agentMessages/${msgId}`;
  const ref = doc(db, 'station2', uid, 'agentMessages', msgId);
  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ownerId: uid,
        senderAgent: msg.senderAgent.slice(0, 80) || 'Station 2',
        targetAgent: msg.targetAgent.slice(0, 80) || 'Nexus',
        kind: msg.kind,
        title: msg.title.slice(0, 200) || 'Agent Message',
        summary: msg.summary.slice(0, 2000) || 'Synced',
        deliveryStatus: msg.deliveryStatus,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        deliveryStatus: msg.deliveryStatus,
        summary: msg.summary.slice(0, 2000) || 'Synced',
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathStr);
  }
}

export async function appendProjectHistoryToFirestore(entry: CloudHistoryEntryInput): Promise<boolean> {
  const uid = requireOwnerUid();
  if (!uid) return false;
  const entryId = sanitizeId(entry.id, `hist_${Date.now()}`);
  const pathStr = `station2/${uid}/projectHistory/${entryId}`;
  const ref = doc(db, 'station2', uid, 'projectHistory', entryId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return true;
    }
    await setDoc(ref, {
      ownerId: uid,
      version: sanitizeSemver(entry.version),
      previousVersion: sanitizeSemver(entry.previousVersion),
      contributor: entry.contributor,
      title: entry.title.slice(0, 180) || 'Upgrade',
      summary: entry.summary.slice(0, 1000) || 'Verified',
      kind: entry.kind,
      backupSnapshotId: VALID_SNAP_RE.test(entry.backupSnapshotId)
        ? entry.backupSnapshotId
        : `snap-${Date.now()}`,
      testsPassed: Boolean(entry.testsPassed),
      rule001Verified: Boolean(entry.rule001Verified),
      createdAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, pathStr);
  }
}

// ── Shared Collaborative Hub & Owner-Managed Collaborator Allowlist ──────────

const VALID_EMAIL_RE = /^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

export async function syncCollaboratorGrantToFirestore(input: {
  email: string;
  displayName: string;
  role: 'editor' | 'viewer';
  active: boolean;
  note: string;
}): Promise<boolean> {
  const uid = requireOwnerUid();
  if (!uid) return false;
  const emailId = input.email.trim().toLowerCase();
  if (!VALID_EMAIL_RE.test(emailId) || emailId.length > 160) return false;

  const pathStr = `station2Access/${emailId}`;
  const ref = doc(db, 'station2Access', emailId);
  const fields = {
    email: emailId,
    displayName: (input.displayName.trim() || emailId.split('@')[0]).slice(0, 80),
    role: input.role === 'viewer' ? 'viewer' : 'editor',
    active: Boolean(input.active),
    note: (input.note || '').trim().slice(0, 240),
    ownerEmail: OWNER_EMAIL.toLowerCase(),
  };

  try {
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        displayName: fields.displayName,
        role: fields.role,
        active: fields.active,
        note: fields.note,
        updatedAt: serverTimestamp(),
      });
    }
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, pathStr);
  }
}

export async function deleteCollaboratorGrantFromFirestore(rawEmail: string): Promise<boolean> {
  const uid = requireOwnerUid();
  if (!uid) return false;
  const emailId = rawEmail.trim().toLowerCase();
  if (!VALID_EMAIL_RE.test(emailId)) return false;

  const pathStr = `station2Access/${emailId}`;
  try {
    await deleteDoc(doc(db, 'station2Access', emailId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, pathStr);
  }
}

export async function hydrateSharedWorkspaceFromFirestore(
  baseState: WorkspaceState,
): Promise<{ hydrated: boolean; state: WorkspaceState }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    return { hydrated: false, state: baseState };
  }

  const rootPath = 'station2Shared/primary';
  let rootData: Record<string, unknown> | null = null;
  try {
    const snap = await getDoc(doc(db, 'station2Shared', 'primary'));
    if (!snap.exists()) {
      return { hydrated: false, state: baseState };
    }
    rootData = snap.data() as Record<string, unknown>;
  } catch {
    // Shared workspace may not be initialized by the Owner yet
    return { hydrated: false, state: baseState };
  }

  const nextState: WorkspaceState = structuredClone(baseState);
  if (rootData?.ruleSelections && typeof rootData.ruleSelections === 'object') {
    nextState.ruleSelections = {
      ...nextState.ruleSelections,
      ...(rootData.ruleSelections as Record<string, number>),
    };
  }

  const blockersPath = 'station2Shared/primary/sharedBlockers';
  try {
    const q = query(
      collection(db, blockersPath),
      where('workspaceId', '==', 'primary'),
      limit(100),
    );
    const snap = await getDocs(q);
    const byId = new Map<string, Partial<BlockerItem>>();
    snap.forEach((docSnap) => {
      const d = docSnap.data();
      byId.set(docSnap.id, {
        title: typeof d.title === 'string' ? d.title : undefined,
        status: d.status as BlockerItem['status'],
        priority: d.priority as BlockerItem['priority'],
        ownerTeam: typeof d.ownerAgent === 'string' ? d.ownerAgent : undefined,
        notes: typeof d.notes === 'string' ? d.notes : undefined,
      });
    });
    nextState.blockers = nextState.blockers.map((b) => {
      const patch = byId.get(sanitizeId(b.id, b.id));
      if (!patch) return b;
      return {
        ...b,
        title: patch.title ?? b.title,
        status: patch.status ?? b.status,
        priority: patch.priority ?? b.priority,
        ownerTeam: patch.ownerTeam ?? b.ownerTeam,
        notes: patch.notes ?? b.notes,
      };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, blockersPath);
  }

  return { hydrated: true, state: nextState };
}

export async function syncSharedWorkspaceToFirestore(
  state: WorkspaceState,
  versions: { currentVersion: string; hostedVersion: string },
  role: 'owner' | 'editor',
): Promise<{ syncedBlockers: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) {
    return { syncedBlockers: 0 };
  }
  const actorEmail = user.email.trim().toLowerCase();
  if (!VALID_EMAIL_RE.test(actorEmail)) {
    return { syncedBlockers: 0 };
  }

  const rootRef = doc(db, 'station2Shared', 'primary');
  const rootPath = 'station2Shared/primary';
  try {
    const existingRoot = await getDoc(rootRef);
    if (!existingRoot.exists()) {
      if (role !== 'owner') {
        return { syncedBlockers: 0 };
      }
      await setDoc(rootRef, {
        workspaceId: 'primary',
        ownerEmail: OWNER_EMAIL.toLowerCase(),
        currentVersion: sanitizeSemver(versions.currentVersion),
        hostedVersion: sanitizeSemver(versions.hostedVersion),
        ruleSelections: sanitizeRuleSelections(state.ruleSelections),
        updatedByEmail: actorEmail,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (role === 'owner') {
      await updateDoc(rootRef, {
        currentVersion: sanitizeSemver(versions.currentVersion),
        hostedVersion: sanitizeSemver(versions.hostedVersion),
        ruleSelections: sanitizeRuleSelections(state.ruleSelections),
        updatedByEmail: actorEmail,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(rootRef, {
        ruleSelections: sanitizeRuleSelections(state.ruleSelections),
        updatedByEmail: actorEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, rootPath);
  }

  let syncedBlockers = 0;
  for (const b of state.blockers.slice(0, 50)) {
    const blockerId = sanitizeId(b.id, `blk_${syncedBlockers}`);
    const pathStr = `station2Shared/primary/sharedBlockers/${blockerId}`;
    const ref = doc(db, 'station2Shared', 'primary', 'sharedBlockers', blockerId);
    const fields = {
      workspaceId: 'primary',
      blockerId,
      title: b.title.slice(0, 240) || 'Blocker',
      priority: b.priority,
      status: b.status,
      ownerAgent: (b.ownerTeam || 'Unassigned').slice(0, 80),
      notes: (b.notes || '').slice(0, 2000),
      updatedByEmail: actorEmail,
    };
    try {
      const existing = await getDoc(ref);
      if (!existing.exists()) {
        await setDoc(ref, {
          ...fields,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          title: fields.title,
          priority: fields.priority,
          status: fields.status,
          ownerAgent: fields.ownerAgent,
          notes: fields.notes,
          updatedByEmail: fields.updatedByEmail,
          updatedAt: serverTimestamp(),
        });
      }
      syncedBlockers += 1;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, pathStr);
    }
  }

  return { syncedBlockers };
}

export async function persistAiMeshMessageToFirestore(input: {
  id: string;
  roomId: string;
  fromAgentId: string;
  fromAgentName: string;
  toAgentIds: string[];
  kind: 'chat' | 'handoff' | 'relay-turn' | 'consensus' | 'system' | 'review';
  deliveryStatus: 'delivered' | 'queued_for_agent' | 'failed';
  content: string;
}): Promise<boolean> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || !user.email) return false;
  const email = user.email.trim().toLowerCase();
  if (!VALID_EMAIL_RE.test(email)) return false;

  const msgId = sanitizeId(input.id, `mesh_${Date.now()}`);
  const ref = doc(db, 'station2Shared', 'primary', 'aiMeshMessages', msgId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return true;
    await setDoc(ref, {
      workspaceId: 'primary',
      roomId: input.roomId.slice(0, 64) || 'general-collective',
      fromAgentId: input.fromAgentId.slice(0, 64) || 'owner',
      fromAgentName: input.fromAgentName.slice(0, 80) || 'Station 2',
      targetSummary: (input.toAgentIds.join(', ') || 'all').slice(0, 160),
      kind: input.kind,
      deliveryStatus: input.deliveryStatus,
      content: input.content.slice(0, 4000) || 'Synced',
      postedByEmail: email,
      createdAt: serverTimestamp(),
    });
    return true;
  } catch {
    // Non-blocking mirror: server JSON remains source of truth even if shared root doc isn't created yet
    return false;
  }
}

