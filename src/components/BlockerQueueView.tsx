import { useMemo, useState } from 'react';
import { Check, ChevronRight, FolderOpen, Plus, Search, X } from 'lucide-react';
import type {
  BlockerItem,
  BlockerStatus,
  Priority,
  WorkspaceState,
} from '../types/blackwing';
import {
  calculateFpsProjection,
  computeSummaryMetrics,
  filterBlockers,
  getUnlockedBlockers,
} from '../utils/triageLogic';

interface BlockerQueueViewProps {
  state: WorkspaceState;
  onUpdateStatus: (blockerId: string, status: BlockerStatus) => void;
  onToggleSubtask: (blockerId: string, subtaskId: string) => void;
  onUpdateNotes: (blockerId: string, notes: string) => void;
  onAddBlocker?: (blocker: BlockerItem) => void;
  onNavigateView: (view: 'clearances' | 'compiler' | 'performance' | 'teams' | 'kronos') => void;
}

const PRIORITY_TEXT_CLASS: Record<Priority, string> = {
  Critical: 'text-[#F87171] font-semibold',
  High: 'text-[#FBBF24] font-medium',
  Medium: 'text-[#93C5FD] font-medium',
};

const STATUS_TEXT_CLASS: Record<BlockerStatus, string> = {
  Blocked: 'text-[#F87171]',
  'In Progress': 'text-[#FBBF24]',
  'In Review': 'text-[#93C5FD]',
  Cleared: 'text-[#4ADE80]',
};

const STATUS_OPTIONS: BlockerStatus[] = ['Blocked', 'In Progress', 'In Review', 'Cleared'];

export function BlockerQueueView({
  state,
  onUpdateStatus,
  onToggleSubtask,
  onUpdateNotes,
  onAddBlocker,
  onNavigateView,
}: BlockerQueueViewProps) {
  const [priorityFilter, setPriorityFilter] = useState<Priority | 'All'>('All');
  const [statusFilter, setStatusFilter] = useState<BlockerStatus | 'All'>('All');
  const [teamFilter, setTeamFilter] = useState<string>('All');
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(state.blockers[0]?.id ?? '');
  const [addingOpen, setAddingOpen] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newPriority, setNewPriority] = useState<Priority>('High');
  const [newTeam, setNewTeam] = useState('Blackwing Collective');
  const [newHeldUp, setNewHeldUp] = useState('BO7 Custom Maps / Station 2');
  const [newSummary, setNewSummary] = useState('');
  const [newFirstStep, setNewFirstStep] = useState('');

  function handleCreateBlocker(e: React.FormEvent) {
    e.preventDefault();
    if (!onAddBlocker || !newTitle.trim()) return;
    const nextRank = Math.max(0, ...state.blockers.map((b) => b.rank)) + 1;
    const id = `blk-custom-${Date.now().toString(36)}`;
    const created: BlockerItem = {
      id,
      rank: nextRank,
      title: newTitle.trim().slice(0, 200),
      priority: newPriority,
      status: 'Blocked',
      ownerTeam: newTeam.trim().slice(0, 80) || 'Blackwing Collective',
      heldUp: newHeldUp.trim().slice(0, 140) || 'Station 2 Deliverable',
      summary: newSummary.trim().slice(0, 500) || 'Custom blocker added via Station 2 Hub.',
      subtasks: [
        {
          id: `${id}-step-1`,
          label: newFirstStep.trim().slice(0, 160) || 'Investigate root cause and verify fix',
          done: false,
        },
      ],
      unlocksIds: [],
      diskPaths: [],
      notes: '',
    };
    onAddBlocker(created);
    setSelectedId(id);
    setNewTitle('');
    setNewSummary('');
    setNewFirstStep('');
    setAddingOpen(false);
  }

  const summary = useMemo(() => computeSummaryMetrics(state), [state]);
  const fpsProj = useMemo(
    () => calculateFpsProjection(state.optimizationLevers),
    [state.optimizationLevers]
  );

  const teams = useMemo(
    () => Array.from(new Set(state.blockers.map((b) => b.ownerTeam))).sort(),
    [state.blockers]
  );

  const filtered = useMemo(
    () =>
      filterBlockers(state.blockers, {
        priority: priorityFilter,
        status: statusFilter,
        team: teamFilter,
        query,
      }),
    [state.blockers, priorityFilter, statusFilter, teamFilter, query]
  );

  const selectedBlocker: BlockerItem | undefined =
    state.blockers.find((b) => b.id === selectedId) ?? filtered[0] ?? state.blockers[0];

  const unlockedDownstream = useMemo(
    () => (selectedBlocker ? getUnlockedBlockers(selectedBlocker, state.blockers) : []),
    [selectedBlocker, state.blockers]
  );

  const hasFilters =
    priorityFilter !== 'All' || statusFilter !== 'All' || teamFilter !== 'All' || query.trim() !== '';

  return (
    <div className="space-y-6">
      {/* KPI Overview Strip — single flat bar separated by hairlines */}
      <section
        aria-label="Key blocker metrics"
        className="grid grid-cols-2 lg:grid-cols-4 border border-[#222D40] bg-[#111723] rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-[#222D40]"
      >
        <div className="p-4 lg:p-5">
          <div className="text-xs text-[#8C9AB0]">Critical Blockers Open</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#F87171] tabular-nums">
            {summary.criticalOpen}
            <span className="text-sm font-normal text-[#738299]">/{summary.criticalTotal}</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299] tabular-nums">
            {summary.clearedBlockers} of {summary.totalBlockers} cleared
          </div>
        </div>

        <button
          type="button"
          onClick={() => onNavigateView('clearances')}
          className="p-4 lg:p-5 text-left hover:bg-[#161F2F] transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
        >
          <div className="text-xs text-[#8C9AB0]">Codex 5 Reviews Pending</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#FBBF24] tabular-nums">
            {summary.pendingCodexReviews}
            <span className="text-sm font-normal text-[#738299]">/{summary.totalCodexReviews}</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299] tabular-nums">
            {summary.pendingOperatorGates} personal approvals open
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateView('compiler')}
          className="p-4 lg:p-5 text-left hover:bg-[#161F2F] transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
        >
          <div className="text-xs text-[#8C9AB0]">Native BO7 New-Map Gate</div>
          <div className="mt-1 font-mono text-2xl font-semibold text-[#E6ECF5] tabular-nums">
            {summary.passingMapGates}
            <span className="text-sm font-normal text-[#738299]">/{summary.totalMapGates}</span>
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299] tabular-nums">
            {summary.remainingContracts} contracts open
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateView('performance')}
          className="p-4 lg:p-5 text-left hover:bg-[#161F2F] transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
        >
          <div className="text-xs text-[#8C9AB0]">Projected Host FPS</div>
          <div
            className={`mt-1 font-mono text-2xl font-semibold tabular-nums ${
              fpsProj.avgFps >= 60 ? 'text-[#4ADE80]' : 'text-[#FBBF24]'
            }`}
          >
            {fpsProj.avgFps.toFixed(1)}
          </div>
          <div className="mt-1 font-mono text-[11px] text-[#738299] tabular-nums">
            1% low {fpsProj.onePercentLowFps.toFixed(1)} · target 60+
          </div>
        </button>
      </section>

      {/* Filter Toolbar */}
      <section
        aria-label="Filter blockers"
        className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Filter by priority"
            className="inline-flex items-center p-1 bg-[#111723] border border-[#222D40] rounded-lg"
          >
            {(['All', 'Critical', 'High', 'Medium'] as const).map((p) => {
              const active = priorityFilter === p;
              return (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPriorityFilter(p)}
                  aria-pressed={active}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626] ${
                    active
                      ? 'bg-[#1F2A3E] text-white'
                      : 'text-[#8C9AB0] hover:text-[#E6ECF5]'
                  }`}
                >
                  {p}
                </button>
              );
            })}
          </div>

          <label className="sr-only" htmlFor="blocker-status-filter">
            Filter by status
          </label>
          <select
            id="blocker-status-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as BlockerStatus | 'All')}
            className="h-9 px-3 text-xs bg-[#111723] border border-[#222D40] rounded-lg text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          >
            <option value="All">All Statuses</option>
            {STATUS_OPTIONS.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="blocker-team-filter">
            Filter by team
          </label>
          <select
            id="blocker-team-filter"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="h-9 px-3 text-xs bg-[#111723] border border-[#222D40] rounded-lg text-[#E6ECF5] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
          >
            <option value="All">All Teams</option>
            {teams.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          {hasFilters && (
            <button
              type="button"
              onClick={() => {
                setPriorityFilter('All');
                setStatusFilter('All');
                setTeamFilter('All');
                setQuery('');
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-[#8C9AB0] hover:text-white whitespace-nowrap shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
              Clear filters
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 w-full lg:w-auto">
          <div className="relative flex-1 lg:w-64">
            <Search
              className="w-4 h-4 text-[#738299] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <label htmlFor="blocker-search" className="sr-only">
              Search blockers
            </label>
            <input
              id="blocker-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search blockers, maps, or teams..."
              className="w-full h-9 pl-9 pr-3 text-xs bg-[#111723] border border-[#222D40] rounded-lg text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
            />
          </div>
          {onAddBlocker && (
            <button
              type="button"
              onClick={() => setAddingOpen((prev) => !prev)}
              className="h-9 inline-flex items-center gap-1.5 rounded-lg bg-[#DC2626] hover:bg-[#EF4444] px-3 text-xs font-semibold text-white whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingOpen ? 'Close' : 'Add Blocker'}
            </button>
          )}
        </div>
      </section>

      {addingOpen && onAddBlocker && (
        <form
          onSubmit={handleCreateBlocker}
          className="rounded-lg border border-[#222D40] bg-[#111723] p-4 grid grid-cols-1 gap-3 md:grid-cols-12 text-xs"
        >
          <div className="md:col-span-5">
            <label htmlFor="new-blocker-title" className="block text-[11px] text-[#8C9AB0] mb-1">
              Blocker / Task Title *
            </label>
            <input
              id="new-blocker-title"
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="e.g. Kino teleporter script trigger mismatch"
              className="w-full h-9 px-3 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            />
          </div>
          <div className="md:col-span-2">
            <label htmlFor="new-blocker-priority" className="block text-[11px] text-[#8C9AB0] mb-1">
              Priority
            </label>
            <select
              id="new-blocker-priority"
              value={newPriority}
              onChange={(e) => setNewPriority(e.target.value as Priority)}
              className="w-full h-9 px-2.5 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            >
              <option value="Critical">Critical</option>
              <option value="High">High</option>
              <option value="Medium">Medium</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <label htmlFor="new-blocker-team" className="block text-[11px] text-[#8C9AB0] mb-1">
              Owner / Team
            </label>
            <input
              id="new-blocker-team"
              type="text"
              value={newTeam}
              onChange={(e) => setNewTeam(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            />
          </div>
          <div className="md:col-span-3">
            <label htmlFor="new-blocker-heldup" className="block text-[11px] text-[#8C9AB0] mb-1">
              What It Holds Up
            </label>
            <input
              id="new-blocker-heldup"
              type="text"
              value={newHeldUp}
              onChange={(e) => setNewHeldUp(e.target.value)}
              className="w-full h-9 px-3 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            />
          </div>
          <div className="md:col-span-6">
            <label htmlFor="new-blocker-summary" className="block text-[11px] text-[#8C9AB0] mb-1">
              Summary
            </label>
            <input
              id="new-blocker-summary"
              type="text"
              value={newSummary}
              onChange={(e) => setNewSummary(e.target.value)}
              placeholder="Short description of the defect or deliverable"
              className="w-full h-9 px-3 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            />
          </div>
          <div className="md:col-span-4">
            <label htmlFor="new-blocker-step" className="block text-[11px] text-[#8C9AB0] mb-1">
              First Checklist Step
            </label>
            <input
              id="new-blocker-step"
              type="text"
              value={newFirstStep}
              onChange={(e) => setNewFirstStep(e.target.value)}
              placeholder="e.g. Capture crash dump & validate GSC trigger"
              className="w-full h-9 px-3 rounded-md bg-[#0B0F17] border border-[#222D40] text-[#E6ECF5]"
            />
          </div>
          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              className="w-full h-9 rounded-md bg-[#16A34A] hover:bg-[#22C55E] text-white font-semibold"
            >
              Save Blocker
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Ranked Table (left) + Selected Blocker Inspector (right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <section
          aria-label="Ranked Blackwing blockers table"
          className="xl:col-span-7 border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-[#222D40] flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#E6ECF5]">
              Ranked Technical Blockers
            </h2>
            <span className="font-mono text-xs text-[#8C9AB0] tabular-nums">
              Showing {filtered.length} of {state.blockers.length}
            </span>
          </div>

          {filtered.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <p className="text-sm text-[#8C9AB0]">
                No blockers match the active filters.
              </p>
              <button
                type="button"
                onClick={() => {
                  setPriorityFilter('All');
                  setStatusFilter('All');
                  setTeamFilter('All');
                  setQuery('');
                }}
                className="px-4 py-2 text-xs font-medium bg-[#1F2A3E] hover:bg-[#2A3952] text-white rounded-md transition-colors"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#222D40] text-[11px] font-medium text-[#738299]">
                    <th className="py-2.5 pl-4 pr-2 w-10 font-mono">Rank</th>
                    <th className="py-2.5 px-2">Blocker &amp; Held Up</th>
                    <th className="py-2.5 px-2 whitespace-nowrap">Priority</th>
                    <th className="py-2.5 pl-2 pr-4 sm:px-2 whitespace-nowrap">Status</th>
                    <th className="hidden sm:table-cell py-2.5 pl-2 pr-4 text-right whitespace-nowrap">Owner</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1C2638] text-xs">
                  {filtered.map((item) => {
                    const isSelected = selectedBlocker?.id === item.id;
                    const doneTasks = item.subtasks.filter((s) => s.done).length;
                    return (
                      <tr
                        key={item.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-[#192335]' : 'hover:bg-[#151D2C]'
                        }`}
                      >
                        <td className="py-3 pl-4 pr-2 font-mono text-[#8C9AB0] tabular-nums align-top">
                          {String(item.rank).padStart(2, '0')}
                        </td>
                        <td className="py-3 px-2 align-top">
                          <button
                            type="button"
                            onClick={() => setSelectedId(item.id)}
                            aria-current={isSelected ? 'true' : undefined}
                            className="text-left group focus-visible:outline-2 focus-visible:outline-[#DC2626] rounded"
                          >
                            <div className="font-medium text-[#E6ECF5] group-hover:text-white flex items-center gap-1.5">
                              <span>{item.title}</span>
                              {isSelected && (
                                <ChevronRight className="w-3.5 h-3.5 text-[#DC2626] shrink-0" aria-hidden="true" />
                              )}
                            </div>
                            <div className="text-[11px] text-[#8C9AB0] mt-0.5">
                              {item.heldUp}
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono tabular-nums">
                                {doneTasks}/{item.subtasks.length} steps
                              </span>
                              <span className="sm:hidden">
                                <span aria-hidden="true"> · </span>
                                {item.ownerTeam}
                              </span>
                            </div>
                          </button>
                        </td>
                        <td className={`py-3 px-2 align-top whitespace-nowrap ${PRIORITY_TEXT_CLASS[item.priority]}`}>
                          {item.priority}
                        </td>
                        <td className={`py-3 pl-2 pr-4 sm:px-2 align-top whitespace-nowrap font-medium ${STATUS_TEXT_CLASS[item.status]}`}>
                          {item.status}
                        </td>
                        <td className="hidden sm:table-cell py-3 pl-2 pr-4 align-top text-right text-[#8C9AB0] whitespace-nowrap">
                          {item.ownerTeam}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Detail Inspector */}
        {selectedBlocker && (
          <aside
            aria-label={`Details for ${selectedBlocker.title}`}
            className="xl:col-span-5 border border-[#222D40] bg-[#111723] rounded-lg divide-y divide-[#222D40]"
          >
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-3 text-xs text-[#8C9AB0]">
                <span className="font-mono tabular-nums">
                  Rank {selectedBlocker.rank} · {selectedBlocker.ownerTeam}
                </span>
                <span className={PRIORITY_TEXT_CLASS[selectedBlocker.priority]}>
                  {selectedBlocker.priority} Priority
                </span>
              </div>

              <div>
                <h3 className="text-lg font-semibold text-white leading-snug">
                  {selectedBlocker.title}
                </h3>
                <p className="mt-1 text-xs text-[#9AA8BE]">
                  Held up: {selectedBlocker.heldUp}
                </p>
              </div>

              <p className="text-sm text-[#C7D1E0] leading-relaxed">
                {selectedBlocker.summary}
              </p>

              {/* Status transition segmented bar */}
              <div className="pt-2">
                <div className="text-xs text-[#8C9AB0] mb-2">Blocker Status</div>
                <div
                  role="group"
                  aria-label={`Set status for ${selectedBlocker.title}`}
                  className="grid grid-cols-2 sm:grid-cols-4 gap-1 p-1 bg-[#0B0F17] border border-[#222D40] rounded-lg"
                >
                  {STATUS_OPTIONS.map((st) => {
                    const active = selectedBlocker.status === st;
                    return (
                      <button
                        key={st}
                        type="button"
                        onClick={() => onUpdateStatus(selectedBlocker.id, st)}
                        aria-pressed={active}
                        className={`px-2.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626] ${
                          active
                            ? st === 'Cleared'
                              ? 'bg-[#16A34A]/25 text-[#4ADE80]'
                              : 'bg-[#1F2A3E] text-white'
                            : 'text-[#8C9AB0] hover:text-white'
                        }`}
                      >
                        {st}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Actionable Checklist */}
            <div className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-[#E6ECF5]">Clearance Checklist</h4>
                <span className="font-mono text-xs text-[#8C9AB0] tabular-nums">
                  {selectedBlocker.subtasks.filter((s) => s.done).length}/{selectedBlocker.subtasks.length} done
                </span>
              </div>
              <ul className="space-y-2">
                {selectedBlocker.subtasks.map((task) => (
                  <li key={task.id}>
                    <label className="flex items-start gap-2.5 cursor-pointer group">
                      <input
                        type="checkbox"
                        checked={task.done}
                        onChange={() => onToggleSubtask(selectedBlocker.id, task.id)}
                        className="sr-only"
                      />
                      <span
                        aria-hidden="true"
                        className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 transition-colors ${
                          task.done
                            ? 'bg-[#16A34A] border-[#16A34A] text-white'
                            : 'border-[#33435E] bg-[#0B0F17] group-hover:border-[#64748B]'
                        }`}
                      >
                        {task.done && <Check className="w-3 h-3" />}
                      </span>
                      <span
                        className={`text-xs leading-relaxed ${
                          task.done ? 'line-through text-[#66758C]' : 'text-[#D6DFEC]'
                        }`}
                      >
                        {task.label}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>

            {/* Downstream Unlocks & Disk Paths */}
            <div className="p-5 space-y-4">
              {unlockedDownstream.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-[#E6ECF5] mb-2">
                    Unlocks When Cleared
                  </h4>
                  <ul className="space-y-1.5">
                    {unlockedDownstream.map((down) => (
                      <li key={down.id}>
                        <button
                          type="button"
                          onClick={() => setSelectedId(down.id)}
                          className="text-xs text-[#93C5FD] hover:text-white transition-colors text-left"
                        >
                          #{down.rank} {down.title} ({down.status})
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <h4 className="text-xs font-semibold text-[#E6ECF5] mb-2 flex items-center gap-1.5">
                  <FolderOpen className="w-3.5 h-3.5 text-[#8C9AB0]" aria-hidden="true" />
                  Referenced Disk Paths
                </h4>
                <ul className="space-y-1">
                  {selectedBlocker.diskPaths.map((p) => (
                    <li
                      key={p}
                      className="font-mono text-[11px] text-[#8C9AB0] break-all leading-relaxed"
                    >
                      {p}
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <label
                  htmlFor="blocker-operator-notes"
                  className="block text-xs font-semibold text-[#E6ECF5] mb-1.5"
                >
                  Triage Notes
                </label>
                <textarea
                  id="blocker-operator-notes"
                  rows={3}
                  value={selectedBlocker.notes}
                  onChange={(e) => onUpdateNotes(selectedBlocker.id, e.target.value)}
                  className="w-full p-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                />
              </div>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
