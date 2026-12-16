import { useMemo, useState } from 'react';
import { Check, Copy, Search } from 'lucide-react';
import { TEAM_ASSIGNMENTS } from '../data/blackwingData';
import type { AgentAuthState, WorkspaceState } from '../types/blackwing';
import { generateTeamDispatchBrief } from '../utils/triageLogic';
import { NexusIntegrationPanel } from './NexusIntegrationPanel';

interface TeamsNexusViewProps {
  state: WorkspaceState;
  onUpdateAgentAuth: (agentId: string, authState: AgentAuthState, nexusVerified: boolean) => void;
  onToggleStation2Cap: (capId: string) => void;
  onBulkVerifyExpired: () => void;
}

const AUTH_COLOR: Record<AgentAuthState, string> = {
  Verified: 'text-[#4ADE80]',
  'Auth Expired': 'text-[#F87171]',
  Unverified: 'text-[#FBBF24]',
};

export function TeamsNexusView({
  state,
  onUpdateAgentAuth,
  onToggleStation2Cap,
  onBulkVerifyExpired,
}: TeamsNexusViewProps) {
  const [authFilter, setAuthFilter] = useState<'All' | AgentAuthState>('All');
  const [agentQuery, setAgentQuery] = useState('');
  const [copiedTeam, setCopiedTeam] = useState<string | null>(null);

  const authCounts = useMemo(() => {
    const verified = state.agents.filter((a) => a.authState === 'Verified').length;
    const expired = state.agents.filter((a) => a.authState === 'Auth Expired').length;
    const unverified = state.agents.filter((a) => a.authState === 'Unverified').length;
    const nexusOk = state.agents.filter((a) => a.nexusVerified).length;
    return { verified, expired, unverified, nexusOk };
  }, [state.agents]);

  const filteredAgents = useMemo(() => {
    const q = agentQuery.trim().toLowerCase();
    return state.agents.filter((ag) => {
      if (authFilter !== 'All' && ag.authState !== authFilter) return false;
      if (q) {
        const hay = `${ag.name} ${ag.team} ${ag.group} ${ag.lastHeartbeat}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [state.agents, authFilter, agentQuery]);

  async function handleCopyTeamBrief(teamName: string) {
    const text = generateTeamDispatchBrief(teamName, state);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard API may be restricted in headless mode; still show confirmation
    }
    setCopiedTeam(teamName);
    window.setTimeout(() => setCopiedTeam(null), 2200);
  }

  return (
    <div className="space-y-8">
      {/* Live Nexus Bridge, 5-Lane Queue & DeepSeek Overlap Check */}
      <NexusIntegrationPanel mode="queue" />

      {/* Section 1: Tonight's 8 Team Priorities */}
      <section aria-labelledby="tonight-teams-heading" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 id="tonight-teams-heading" className="text-lg font-semibold text-white">
              Tonight&apos;s Team Assignments
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-1">
              Concentrate all 8 lanes on clearing top blockers without expanding the 20,000-hour backlog. Copy ready-to-paste orders while Nexus direct messaging is offline.
            </p>
          </div>
          <span className="font-mono text-xs text-[#8C9AB0] tabular-nums">
            8 active lanes
          </span>
        </div>

        <div className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                  <th className="py-2.5 pl-5 pr-3 whitespace-nowrap">Team</th>
                  <th className="py-2.5 px-3">Tonight&apos;s Priority</th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Assigned Blockers</th>
                  <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Handoff</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1C2638]">
                {TEAM_ASSIGNMENTS.map((row) => {
                  const linked = state.blockers.filter((b) => row.blockerIds.includes(b.id));
                  const isCopied = copiedTeam === row.team;
                  return (
                    <tr key={row.id} className="hover:bg-[#151D2C]">
                      <td className="py-3 pl-5 pr-3 font-semibold text-white whitespace-nowrap">
                        {row.team}
                      </td>
                      <td className="py-3 px-3 text-[#C7D1E0]">{row.assignment}</td>
                      <td className="py-3 px-3 font-mono text-[11px] text-[#8C9AB0] whitespace-nowrap tabular-nums">
                        {linked.map((b) => `#${b.rank}`).join(', ')}
                      </td>
                      <td className="py-3 pl-3 pr-5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => handleCopyTeamBrief(row.team)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-[#4ADE80]" aria-hidden="true" />
                              Copied Brief
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5 text-[#8C9AB0]" aria-hidden="true" />
                              Copy Brief
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 2: Blackwing Station 2 Infrastructure Checklist */}
      <section aria-labelledby="station2-heading" className="border border-[#222D40] bg-[#111723] rounded-lg p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 id="station2-heading" className="text-sm font-semibold text-white">
              Blackwing Station 2 Communication &amp; Automation Checklist
            </h2>
            <p className="text-xs text-[#8C9AB0] mt-0.5">
              Fix Nexus authentication first to multiply existing 37 agents before expanding with Gemini capacity.
            </p>
          </div>
          <span className="font-mono text-xs text-[#8C9AB0] tabular-nums">
            {state.station2Capabilities.filter((c) => c.ready).length}/{state.station2Capabilities.length} ready
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {state.station2Capabilities.map((cap) => (
            <label
              key={cap.id}
              className="p-3.5 bg-[#0B0F17] border border-[#1E283A] rounded-md flex items-start gap-2.5 cursor-pointer hover:border-[#33435E] transition-colors"
            >
              <input
                type="checkbox"
                checked={cap.ready}
                onChange={() => onToggleStation2Cap(cap.id)}
                className="sr-only"
              />
              <span
                aria-hidden="true"
                className={`mt-0.5 w-4 h-4 rounded flex items-center justify-center border shrink-0 ${
                  cap.ready
                    ? 'bg-[#16A34A] border-[#16A34A] text-white'
                    : 'border-[#33435E] bg-[#111723]'
                }`}
              >
                {cap.ready && <Check className="w-3 h-3" />}
              </span>
              <div>
                <div className="text-xs font-medium text-[#E6ECF5]">{cap.label}</div>
                <div className="text-[11px] text-[#8C9AB0] mt-0.5 leading-relaxed">
                  {cap.detail}
                </div>
              </div>
            </label>
          ))}
        </div>
      </section>

      {/* Section 3: 37-Agent Roster & Nexus Identity Audit */}
      <section aria-labelledby="roster-heading" className="border border-[#222D40] bg-[#111723] rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[#222D40] space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 id="roster-heading" className="text-sm font-semibold text-white">
                37-Agent Roster &amp; Nexus Verification Audit
              </h2>
              <p className="text-xs text-[#8C9AB0] mt-0.5 font-mono tabular-nums">
                {authCounts.nexusOk}/37 Nexus-verified · {authCounts.verified} local auth OK · {authCounts.expired} expired · {authCounts.unverified} unverified
              </p>
            </div>

            {authCounts.expired > 0 && (
              <button
                type="button"
                onClick={onBulkVerifyExpired}
                className="px-3.5 py-2 text-xs font-medium bg-[#DC2626] hover:bg-[#B91C1C] text-white rounded-md whitespace-nowrap shrink-0 transition-colors focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              >
                Renew All Expired ({authCounts.expired})
              </button>
            )}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter roster by authentication state"
              className="inline-flex flex-wrap p-1 bg-[#0B0F17] border border-[#222D40] rounded-md"
            >
              {(['All', 'Verified', 'Auth Expired', 'Unverified'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setAuthFilter(st)}
                  aria-pressed={authFilter === st}
                  className={`px-2.5 py-1 text-xs rounded whitespace-nowrap transition-colors ${
                    authFilter === st
                      ? 'bg-[#1F2A3E] text-white font-medium'
                      : 'text-[#8C9AB0] hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="w-3.5 h-3.5 text-[#738299] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <label htmlFor="agent-search" className="sr-only">
                Search agents
              </label>
              <input
                id="agent-search"
                type="search"
                value={agentQuery}
                onChange={(e) => setAgentQuery(e.target.value)}
                placeholder="Search agent or team..."
                className="w-full h-8 pl-8 pr-2.5 text-xs bg-[#0B0F17] border border-[#222D40] rounded-md text-[#E6ECF5] placeholder:text-[#66758C] focus-visible:outline-2 focus-visible:outline-[#DC2626]"
              />
            </div>
          </div>
        </div>

        <div className="overflow-x-auto max-h-96 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="sticky top-0 bg-[#111723] z-10">
              <tr className="border-b border-[#222D40] text-[11px] text-[#738299]">
                <th className="py-2.5 pl-5 pr-3">Agent</th>
                <th className="py-2.5 px-3">Lane</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Credential State</th>
                <th className="py-2.5 px-3 whitespace-nowrap">Nexus Link</th>
                <th className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1C2638]">
              {filteredAgents.map((agent) => (
                <tr key={agent.id} className="hover:bg-[#151D2C]">
                  <td className="py-2.5 pl-5 pr-3 font-mono text-[#E6ECF5] whitespace-nowrap">
                    {agent.name}
                    <span className="ml-2 font-sans text-[11px] text-[#738299]">{agent.group}</span>
                  </td>
                  <td className="py-2.5 px-3 text-[#9AA8BE] whitespace-nowrap">{agent.team}</td>
                  <td className={`py-2.5 px-3 font-medium whitespace-nowrap ${AUTH_COLOR[agent.authState]}`}>
                    {agent.authState}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap">
                    <span className={agent.nexusVerified ? 'text-[#4ADE80]' : 'text-[#8C9AB0]'}>
                      {agent.nexusVerified ? 'Direct Ping OK' : 'Unverified'}
                    </span>
                  </td>
                  <td className="py-2.5 pl-3 pr-5 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateAgentAuth(
                          agent.id,
                          'Verified',
                          !agent.nexusVerified
                        )
                      }
                      className="px-2.5 py-1 text-[11px] font-medium bg-[#1A2232] hover:bg-[#243044] text-[#E6ECF5] rounded transition-colors"
                    >
                      {agent.nexusVerified ? 'Mark Unverified' : 'Verify on Nexus'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
