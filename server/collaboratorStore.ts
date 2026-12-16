import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type Station2UserRole = 'owner' | 'editor' | 'viewer';

export interface CollaboratorRecord {
  email: string;
  displayName: string;
  role: 'editor' | 'viewer';
  active: boolean;
  note: string;
  addedBy: string;
  addedAt: string;
  updatedAt: string;
}

export interface ActivityFeedEntry {
  id: string;
  actorEmail: string;
  actorRole: Station2UserRole;
  category: 'workspace' | 'blocker' | 'collaborator' | 'backup' | 'announcement' | 'approval';
  summary: string;
  detail: string;
  createdAt: string;
}

interface PersistedCollaboratorsFile {
  updatedAt: string;
  ownerEmail: string;
  collaborators: CollaboratorRecord[];
}

interface PersistedActivityFile {
  updatedAt: string;
  entries: ActivityFeedEntry[];
}

export const DEFAULT_STATION2_OWNER_EMAIL = 'matthewgordy5678@gmail.com';
const EMAIL_RE = /^[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}$/;
const MAX_COLLABORATORS = 100;
const MAX_ACTIVITY_ENTRIES = 120;

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmailAddress(raw: string): boolean {
  const email = normalizeEmail(raw);
  return email.length >= 5 && email.length <= 160 && EMAIL_RE.test(email);
}

export class Station2CollaboratorStore {
  private readonly baseDir: string;
  private readonly collaboratorsPath: string;
  private readonly activityPath: string;
  private readonly ownerEmail: string;

  constructor(baseDir: string, env: NodeJS.ProcessEnv = process.env) {
    const resolvedBase = path.resolve(baseDir);
    const collabPath = path.resolve(resolvedBase, 'station2-collaborators.json');
    const actPath = path.resolve(resolvedBase, 'station2-activity.json');
    if (!collabPath.startsWith(resolvedBase + path.sep) || !actPath.startsWith(resolvedBase + path.sep)) {
      throw new Error('Collaborator store path escapes confined storage directory.');
    }
    this.baseDir = resolvedBase;
    this.collaboratorsPath = collabPath;
    this.activityPath = actPath;
    this.ownerEmail = normalizeEmail(env.STATION2_OWNER_EMAIL ?? DEFAULT_STATION2_OWNER_EMAIL);
  }

  getOwnerEmail(): string {
    return this.ownerEmail;
  }

  private readCollaboratorsFile(): PersistedCollaboratorsFile {
    try {
      if (!fs.existsSync(this.collaboratorsPath)) {
        return {
          updatedAt: new Date().toISOString(),
          ownerEmail: this.ownerEmail,
          collaborators: [],
        };
      }
      const parsed = JSON.parse(fs.readFileSync(this.collaboratorsPath, 'utf8')) as Partial<PersistedCollaboratorsFile>;
      const list = Array.isArray(parsed.collaborators)
        ? parsed.collaborators.filter(
            (c): c is CollaboratorRecord =>
              Boolean(c) &&
              typeof c.email === 'string' &&
              isValidEmailAddress(c.email) &&
              (c.role === 'editor' || c.role === 'viewer') &&
              typeof c.active === 'boolean',
          )
        : [];
      return {
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        ownerEmail: this.ownerEmail,
        collaborators: list.slice(0, MAX_COLLABORATORS),
      };
    } catch {
      return {
        updatedAt: new Date().toISOString(),
        ownerEmail: this.ownerEmail,
        collaborators: [],
      };
    }
  }

  private writeCollaboratorsFile(data: PersistedCollaboratorsFile): void {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const tmp = `${this.collaboratorsPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, this.collaboratorsPath);
  }

  listCollaborators(): CollaboratorRecord[] {
    return this.readCollaboratorsFile().collaborators;
  }

  getCollaboratorByEmail(rawEmail: string): CollaboratorRecord | null {
    const email = normalizeEmail(rawEmail);
    return this.readCollaboratorsFile().collaborators.find((c) => c.email === email) ?? null;
  }

  resolveRoleForEmail(rawEmail: string): Station2UserRole | null {
    const email = normalizeEmail(rawEmail);
    if (!email || !isValidEmailAddress(email)) return null;
    if (email === this.ownerEmail) return 'owner';
    const found = this.getCollaboratorByEmail(email);
    if (!found || !found.active) return null;
    return found.role;
  }

  upsertCollaborator(input: {
    email: string;
    displayName?: string;
    role: 'editor' | 'viewer';
    active?: boolean;
    note?: string;
    addedBy?: string;
  }): { ok: true; record: CollaboratorRecord; collaborators: CollaboratorRecord[] } | { ok: false; error: string } {
    const email = normalizeEmail(input.email);
    if (!isValidEmailAddress(email)) {
      return { ok: false, error: 'Please provide a valid Google email address.' };
    }
    if (email === this.ownerEmail) {
      return { ok: false, error: 'The Station 2 Owner account already has permanent full access.' };
    }
    if (input.role !== 'editor' && input.role !== 'viewer') {
      return { ok: false, error: 'Role must be either "editor" or "viewer".' };
    }

    const file = this.readCollaboratorsFile();
    const now = new Date().toISOString();
    const idx = file.collaborators.findIndex((c) => c.email === email);
    const displayName =
      typeof input.displayName === 'string' && input.displayName.trim()
        ? input.displayName.trim().slice(0, 80)
        : email.split('@')[0].slice(0, 80);
    const note = typeof input.note === 'string' ? input.note.trim().slice(0, 240) : '';
    const active = input.active !== false;
    const addedBy =
      typeof input.addedBy === 'string' && input.addedBy.trim()
        ? normalizeEmail(input.addedBy).slice(0, 160)
        : this.ownerEmail;

    let record: CollaboratorRecord;
    if (idx >= 0) {
      record = {
        ...file.collaborators[idx],
        displayName,
        role: input.role,
        active,
        note,
        updatedAt: now,
      };
      file.collaborators[idx] = record;
    } else {
      if (file.collaborators.length >= MAX_COLLABORATORS) {
        return { ok: false, error: `Collaborator allowlist is full (max ${MAX_COLLABORATORS} accounts).` };
      }
      record = {
        email,
        displayName,
        role: input.role,
        active,
        note,
        addedBy,
        addedAt: now,
        updatedAt: now,
      };
      file.collaborators.unshift(record);
    }

    file.updatedAt = now;
    this.writeCollaboratorsFile(file);
    return { ok: true, record, collaborators: file.collaborators };
  }

  revokeCollaborator(rawEmail: string): { ok: true; removed: boolean; collaborators: CollaboratorRecord[] } | { ok: false; error: string } {
    const email = normalizeEmail(rawEmail);
    if (!isValidEmailAddress(email)) {
      return { ok: false, error: 'Invalid collaborator email address.' };
    }
    if (email === this.ownerEmail) {
      return { ok: false, error: 'Cannot revoke the Station 2 Owner account.' };
    }
    const file = this.readCollaboratorsFile();
    const before = file.collaborators.length;
    file.collaborators = file.collaborators.filter((c) => c.email !== email);
    const removed = file.collaborators.length < before;
    if (removed) {
      file.updatedAt = new Date().toISOString();
      this.writeCollaboratorsFile(file);
    }
    return { ok: true, removed, collaborators: file.collaborators };
  }

  private readActivityFile(): PersistedActivityFile {
    try {
      if (!fs.existsSync(this.activityPath)) {
        return {
          updatedAt: new Date().toISOString(),
          entries: [
            {
              id: 'act-station2-baseline',
              actorEmail: this.ownerEmail,
              actorRole: 'owner',
              category: 'announcement',
              summary: 'Station 2 Collaborative Hub Active',
              detail:
                'Owner-controlled editor access, shared Firestore workspace sync, and full state backup/restore are active. Rule 001 & $0 spend locked.',
              createdAt: new Date().toISOString(),
            },
          ],
        };
      }
      const parsed = JSON.parse(fs.readFileSync(this.activityPath, 'utf8')) as Partial<PersistedActivityFile>;
      const entries = Array.isArray(parsed.entries)
        ? parsed.entries.filter(
            (e): e is ActivityFeedEntry =>
              Boolean(e) && typeof e.id === 'string' && typeof e.summary === 'string',
          )
        : [];
      return {
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
        entries: entries.slice(0, MAX_ACTIVITY_ENTRIES),
      };
    } catch {
      return { updatedAt: new Date().toISOString(), entries: [] };
    }
  }

  private writeActivityFile(data: PersistedActivityFile): void {
    fs.mkdirSync(this.baseDir, { recursive: true });
    const tmp = `${this.activityPath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
    fs.renameSync(tmp, this.activityPath);
  }

  listActivity(limit = 40): ActivityFeedEntry[] {
    const safeLimit = Math.max(1, Math.min(limit, MAX_ACTIVITY_ENTRIES));
    return this.readActivityFile().entries.slice(0, safeLimit);
  }

  appendActivity(input: {
    actorEmail: string;
    actorRole: Station2UserRole;
    category: ActivityFeedEntry['category'];
    summary: string;
    detail?: string;
  }): ActivityFeedEntry {
    const file = this.readActivityFile();
    const now = new Date().toISOString();
    const entry: ActivityFeedEntry = {
      id: `act-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`,
      actorEmail: normalizeEmail(input.actorEmail || this.ownerEmail).slice(0, 160),
      actorRole: input.actorRole,
      category: input.category,
      summary: input.summary.trim().slice(0, 180) || 'Workspace updated',
      detail: (input.detail ?? '').trim().slice(0, 600),
      createdAt: now,
    };
    file.entries = [entry, ...file.entries].slice(0, MAX_ACTIVITY_ENTRIES);
    file.updatedAt = now;
    this.writeActivityFile(file);
    return entry;
  }
}
