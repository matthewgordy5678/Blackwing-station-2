import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  PauseCircle,
  PlayCircle,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import type { Station2ClientRole } from '../firebase';
import {
  deleteCollaboratorGrantFromFirestore,
  syncCollaboratorGrantToFirestore,
} from '../services/firestorePersistence';
import { getStation2AuthHeaders, station2Fetch } from '../services/station2Session';

interface CollaboratorItem {
  email: string;
  displayName: string;
  role: 'editor' | 'viewer';
  active: boolean;
  note: string;
  addedBy: string;
  addedAt: string;
  updatedAt: string;
}

interface CollaboratorsAccessPanelProps {
  userRole: Station2ClientRole;
  userEmail: string | null;
  onSignInClick: () => void;
}

export const CollaboratorsAccessPanel: React.FC<CollaboratorsAccessPanelProps> = ({
  userRole,
  userEmail,
  onSignInClick,
}) => {
  const [collaborators, setCollaborators] = useState<CollaboratorItem[]>([]);
  const [ownerEmail, setOwnerEmail] = useState('matthewgordy5678@gmail.com');
  const [serverIsOwner, setServerIsOwner] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  const [emailInput, setEmailInput] = useState('');
  const [displayNameInput, setDisplayNameInput] = useState('');
  const [roleInput, setRoleInput] = useState<'editor' | 'viewer'>('editor');
  const [noteInput, setNoteInput] = useState('');

  async function loadCollaborators() {
    setLoading(true);
    try {
      const res = await station2Fetch('/api/collaborators', {
        headers: getStation2AuthHeaders({ Accept: 'application/json' }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          isOwner?: boolean;
          ownerEmail?: string;
          collaborators?: CollaboratorItem[];
        };
        setServerIsOwner(Boolean(data.isOwner));
        if (data.ownerEmail) setOwnerEmail(data.ownerEmail);
        setCollaborators(Array.isArray(data.collaborators) ? data.collaborators : []);
      } else {
        setServerIsOwner(false);
        setCollaborators([]);
      }
    } catch {
      setServerIsOwner(false);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCollaborators();
  }, [userRole, userEmail]);

  const canManage = userRole === 'owner' || serverIsOwner;

  async function handleAddCollaborator(e: React.FormEvent) {
    e.preventDefault();
    const cleanedEmail = emailInput.trim().toLowerCase();
    if (!cleanedEmail) {
      setFeedback('Enter a Google email address to allow.');
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const res = await station2Fetch('/api/collaborators', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          email: cleanedEmail,
          displayName: displayNameInput.trim() || undefined,
          role: roleInput,
          active: true,
          note: noteInput.trim(),
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        collaborator?: CollaboratorItem;
        collaborators?: CollaboratorItem[];
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? `Unable to add collaborator (HTTP ${res.status}).`);
      } else {
        if (Array.isArray(data.collaborators)) {
          setCollaborators(data.collaborators);
        }
        if (data.collaborator && userRole === 'owner') {
          await syncCollaboratorGrantToFirestore({
            email: data.collaborator.email,
            displayName: data.collaborator.displayName,
            role: data.collaborator.role,
            active: data.collaborator.active,
            note: data.collaborator.note,
          }).catch(() => {});
        }
        setEmailInput('');
        setDisplayNameInput('');
        setNoteInput('');
        setFeedback(
          `Allowed ${cleanedEmail} as ${roleInput === 'editor' ? 'Editor (can edit hub)' : 'Viewer (read-only)'}. Share the Hub link so they can sign in with Google.`,
        );
      }
    } catch {
      setFeedback('Could not reach Station 2 collaborator API.');
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateCollaborator(
    item: CollaboratorItem,
    patch: { role?: 'editor' | 'viewer'; active?: boolean },
  ) {
    setBusy(true);
    setFeedback(null);
    try {
      const nextRole = patch.role ?? item.role;
      const nextActive = patch.active !== undefined ? patch.active : item.active;
      const res = await station2Fetch('/api/collaborators', {
        method: 'POST',
        headers: getStation2AuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          email: item.email,
          displayName: item.displayName,
          role: nextRole,
          active: nextActive,
          note: item.note,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        collaborator?: CollaboratorItem;
        collaborators?: CollaboratorItem[];
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? 'Failed to update collaborator permissions.');
      } else {
        if (Array.isArray(data.collaborators)) {
          setCollaborators(data.collaborators);
        }
        if (data.collaborator && userRole === 'owner') {
          await syncCollaboratorGrantToFirestore({
            email: data.collaborator.email,
            displayName: data.collaborator.displayName,
            role: data.collaborator.role,
            active: data.collaborator.active,
            note: data.collaborator.note,
          }).catch(() => {});
        }
        setFeedback(
          `Updated ${item.email}: ${nextActive ? 'Active' : 'Paused'} • ${nextRole === 'editor' ? 'Editor' : 'Viewer'}.`,
        );
      }
    } catch {
      setFeedback('Could not reach Station 2 collaborator API.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRevokeCollaborator(email: string) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await station2Fetch(`/api/collaborators/${encodeURIComponent(email)}`, {
        method: 'DELETE',
        headers: getStation2AuthHeaders(),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        collaborators?: CollaboratorItem[];
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error ?? 'Failed to revoke collaborator.');
      } else {
        if (Array.isArray(data.collaborators)) {
          setCollaborators(data.collaborators);
        }
        if (userRole === 'owner') {
          await deleteCollaboratorGrantFromFirestore(email).catch(() => {});
        }
        setFeedback(`Revoked hub access for ${email}.`);
      }
    } catch {
      setFeedback('Could not reach Station 2 collaborator API.');
    } finally {
      setBusy(false);
    }
  }

  async function handleCopyInviteLink() {
    try {
      await navigator.clipboard.writeText(window.location.origin);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      setFeedback(`Share this Hub URL with allowed collaborators: ${window.location.origin}`);
    }
  }

  return (
    <div className="space-y-5">
      {/* Header & Role Banner */}
      <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-base font-bold text-[var(--bw-text)] flex items-center gap-2">
              <Users className="h-4 w-4 text-red-500" />
              Collaborators &amp; Owner-Approved Editors
            </h2>
            <p className="mt-1 text-xs text-[var(--bw-muted)]">
              Add verified Google accounts you trust so they can edit blockers, notes, Kronos rules, and shared updates in real time. Sensitive security gates, rollbacks, and this allowlist stay strictly Owner-only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyInviteLink()}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 py-1.5 text-xs font-medium text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
            >
              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
              {copiedLink ? 'Invite Link Copied' : 'Copy Hub Invite Link'}
            </button>
            {userRole === 'anonymous' && (
              <button
                type="button"
                onClick={onSignInClick}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-500"
              >
                Sign In with Google
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--bw-muted)]">Hub Owner</div>
            <div className="mt-1 font-mono font-semibold text-[var(--bw-text)] truncate">{ownerEmail}</div>
            <div className="mt-0.5 text-[11px] text-emerald-600 dark:text-emerald-400">
              Full Control • Security Gates • Access Allowlist
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--bw-muted)]">Allowed Editors</div>
            <div className="mt-1 font-mono font-semibold text-[var(--bw-text)]">
              {collaborators.filter((c) => c.role === 'editor' && c.active).length} Active
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--bw-muted)]">
              Can edit blockers, subtasks, notes, rules &amp; post updates
            </div>
          </div>
          <div className="rounded-lg border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] p-3">
            <div className="text-[11px] uppercase tracking-wider text-[var(--bw-muted)]">Your Active Session</div>
            <div className="mt-1 font-semibold text-[var(--bw-text)] capitalize">
              {userRole === 'owner'
                ? 'Owner (Full Admin)'
                : userRole === 'editor'
                  ? 'Allowed Editor'
                  : userRole === 'viewer'
                    ? 'Read-Only Viewer'
                    : serverIsOwner
                      ? 'Local Owner Mode'
                      : 'Not Signed In'}
            </div>
            <div className="mt-0.5 text-[11px] text-[var(--bw-muted)] truncate">
              {userEmail ?? 'Sign in with Google to sync cloud edits'}
            </div>
          </div>
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className="rounded-md border border-sky-500/40 bg-sky-500/10 px-3.5 py-2.5 text-xs text-sky-800 dark:text-sky-200"
        >
          {feedback}
        </div>
      )}

      {/* Owner Add Collaborator Form */}
      {canManage ? (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[var(--bw-text)] flex items-center gap-2">
            <UserPlus className="h-4 w-4 text-red-500" />
            Allow Someone to Edit or View This Hub
          </h3>
          <form onSubmit={(e) => void handleAddCollaborator(e)} className="grid grid-cols-1 gap-3 md:grid-cols-12">
            <div className="md:col-span-4">
              <label htmlFor="collab-email" className="block text-[11px] font-medium text-[var(--bw-muted)] mb-1">
                Google Email Address *
              </label>
              <input
                id="collab-email"
                type="email"
                required
                value={emailInput}
                onChange={(e) => setEmailInput(e.target.value)}
                placeholder="teammate@gmail.com"
                className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)] focus-visible:outline-2 focus-visible:outline-red-600"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="collab-name" className="block text-[11px] font-medium text-[var(--bw-muted)] mb-1">
                Name / Callsign
              </label>
              <input
                id="collab-name"
                type="text"
                value={displayNameInput}
                onChange={(e) => setDisplayNameInput(e.target.value)}
                placeholder="Optional"
                className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)]"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="collab-role" className="block text-[11px] font-medium text-[var(--bw-muted)] mb-1">
                Permission Level
              </label>
              <select
                id="collab-role"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value as 'editor' | 'viewer')}
                className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2.5 text-xs text-[var(--bw-text)]"
              >
                <option value="editor">Editor (Can Edit)</option>
                <option value="viewer">Viewer (Read-Only)</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label htmlFor="collab-note" className="block text-[11px] font-medium text-[var(--bw-muted)] mb-1">
                Team / Note
              </label>
              <input
                id="collab-note"
                type="text"
                value={noteInput}
                onChange={(e) => setNoteInput(e.target.value)}
                placeholder="e.g. Map Dev"
                className="w-full h-9 rounded-md border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-3 text-xs text-[var(--bw-text)]"
              />
            </div>
            <div className="md:col-span-2 flex items-end">
              <button
                type="submit"
                disabled={busy}
                className="w-full h-9 rounded-md bg-red-600 px-3 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-60"
              >
                {busy ? 'Saving...' : 'Allow Access'}
              </button>
            </div>
          </form>

          {/* Roster List */}
          <div className="pt-2 border-t border-[var(--bw-border)]">
            {loading ? (
              <p className="text-xs text-[var(--bw-muted)]">Loading allowed collaborators...</p>
            ) : collaborators.length === 0 ? (
              <p className="text-xs text-[var(--bw-muted)]">
                No external collaborators added yet. Only the Owner ({ownerEmail}) can edit until you add an email above.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[var(--bw-border)] text-[var(--bw-muted)]">
                      <th className="py-2 pr-3 font-semibold">Collaborator</th>
                      <th className="py-2 px-3 font-semibold">Role</th>
                      <th className="py-2 px-3 font-semibold">Status</th>
                      <th className="py-2 px-3 font-semibold">Note</th>
                      <th className="py-2 pl-3 text-right font-semibold">Controls</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--bw-border)]">
                    {collaborators.map((c) => (
                      <tr key={c.email}>
                        <td className="py-2.5 pr-3">
                          <div className="font-semibold text-[var(--bw-text)]">{c.displayName}</div>
                          <div className="font-mono text-[11px] text-[var(--bw-muted)]">{c.email}</div>
                        </td>
                        <td className="py-2.5 px-3">
                          <select
                            aria-label={`Change role for ${c.email}`}
                            value={c.role}
                            disabled={busy}
                            onChange={(e) =>
                              void handleUpdateCollaborator(c, {
                                role: e.target.value as 'editor' | 'viewer',
                              })
                            }
                            className="rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 text-xs text-[var(--bw-text)]"
                          >
                            <option value="editor">Editor</option>
                            <option value="viewer">Viewer</option>
                          </select>
                        </td>
                        <td className="py-2.5 px-3">
                          <span
                            className={`inline-flex items-center rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                              c.active
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                            }`}
                          >
                            {c.active ? 'ACTIVE' : 'PAUSED'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 text-[var(--bw-muted)]">{c.note || '—'}</td>
                        <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleUpdateCollaborator(c, { active: !c.active })}
                              className="inline-flex items-center gap-1 rounded border border-[var(--bw-border)] bg-[var(--bw-surface-alt)] px-2 py-1 text-[11px] text-[var(--bw-text)] hover:bg-[var(--bw-surface-hover)]"
                            >
                              {c.active ? (
                                <>
                                  <PauseCircle className="h-3 w-3 text-amber-500" />
                                  Pause
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="h-3 w-3 text-emerald-500" />
                                  Resume
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleRevokeCollaborator(c.email)}
                              className="inline-flex items-center gap-1 rounded border border-red-500/35 bg-red-500/10 px-2 py-1 text-[11px] text-red-600 dark:text-red-300 hover:bg-red-500/20"
                            >
                              <Trash2 className="h-3 w-3" />
                              Revoke
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </section>
      ) : (
        <section className="rounded-xl border border-[var(--bw-border)] bg-[var(--bw-surface)] p-5 text-xs text-[var(--bw-muted)] flex items-center gap-3">
          <ShieldCheck className="h-5 w-5 text-amber-500 shrink-0" />
          <div>
            Only the Hub Owner (<span className="font-mono text-[var(--bw-text)]">{ownerEmail}</span>) can add, pause, or revoke collaborator access.
            {userRole === 'editor' && ' Your account currently has Editor permissions to update shared blockers, notes, and rules.'}
            {userRole === 'viewer' && ' Your account currently has read-only Viewer permissions.'}
          </div>
        </section>
      )}
    </div>
  );
};
