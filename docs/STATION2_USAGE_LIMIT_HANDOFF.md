# Blackwing Station 2 — Usage Limit & Multi-Agent Handoff Document

**Generated:** 2026-12-16
**Station 2 Hosted URL:** `https://blackwing-station-2.ai.studio`
**Owner:** Matthew Gordy (`matthewgordy5678@gmail.com`)
**Coordination Targets:** Muse (`bw-muse`), Kilo (`agent-kilo`), ChatGPT (`cloud-openai`), Codex 1–30, Claude 1–3, Antigravity 1–3, Iceman, Gemini, Big Pickle
**Core Policies Enforced:** Rule 001 (never edit stock retail BO7 files), $0 Additional Spending Policy (paid fallback locked OFF), Ollama permanently excluded from active dev assignments, zero simulated controls/telemetry/progress.

---

## 1. Completed Upgrades & Verified Files Modified

### Upgrade 1 — Autonomous AI Command Center (`/server/aiMeshHub.ts`, `/server.ts`)
- **Expanded Collective Roster**: Preserved Codex 1–30, Muse, Kilo, Iceman, Gemini, Claude Code 1, Antigravity 1; added **Big Pickle** (`bw-big-pickle`), **Claude Code 2 & 3** (`agent-claude-2`, `agent-claude-3`), and **Antigravity 2 & 3** (`bw-anti-2`, `bw-anti-3`). **Ollama** remains permanently excluded from active development assignments (`HTTP 409` if targeted).
- **Honest Operational Reporting (`GET /api/ai-mesh/collective-ops`)**: Separates `online`, `offline`, `activelyWorking`, `idleReady`, `rateLimited`, `excludedFromDev`, and `queuedNotCountedAsActive` (queued tasks are never counted as active agents). Exposes active `fileLocks`, `linkerLock`, `agentPerformance`, `providerUsageLimits`, and direct `chatgptReports`.
- **ChatGPT Individual & Collective Assignments (`POST /api/ai-mesh/chatgpt/assign`)**: Prevents duplicate active assignments (`HTTP 409`), enforces per-file lock conflict checks (`HTTP 409`), blocks Ollama (`HTTP 409`), and automatically redistributes away from rate-limited agents at $0 cost.
- **Direct Agent-to-ChatGPT Completion Reports (`POST /api/ai-mesh/tasks/:taskId/report-to-chatgpt`)**: Persists completion reports directly to `chatgptReports`, notifies ChatGPT (`cloud-openai`) and Muse (`bw-muse`) via Nexus, releases task file/linker locks, and automatically assigns the next unfinished queued task if available.

### Upgrade 2 — Native Zombies Development Center (`/server/zombiesExtinctionEngine.ts`, `/src/components/NativeZombiesCenterPanel.tsx`, `/src/components/MapStudioView.tsx`, `/server.ts`)
- Dedicated individual map pages for **Nacht**, **Giant**, **Kino**, **Origins**, **Mustafar**, **Der Eisendrache**, **Shadows of Evil**, plus custom map registration (`POST /api/command-center/zombies-maps/register`).
- Exposes all 19 requested fields per map via `GET /api/command-center/zombies-maps` and `GET /api/command-center/zombies-maps/:mapId`.
- Clearly distinguishes **Primary Goal: Native Independent BO7 Build** from **Temporary Workaround: Hybrid Build** (never promoted as native). Keeps unmeasured FPS/VRAM/RAM strictly `null` (zero fabricated telemetry).

### Upgrade 3 — Ghosts Extinction Command Center (`/server/zombiesExtinctionEngine.ts`, `/src/components/StudiosAndExtinctionViews.tsx`, `/server.ts`)
- Dedicated clickable episode pages for **Point of Contact**, **Nightfall**, **Mayday**, **Awakening**, **Exodus**, plus custom Extinction map registration (`POST /api/command-center/extinction-center/maps`).
- Tracks all **8 pipeline stages separately** (`extraction`, `conversion`, `compilation`, `materials`, `collision`, `navigation`, `gameplay`, `testing`).
- Tracks all **24 individual Extinction gameplay systems** (`PATCH /api/command-center/extinction-center/systems/:systemId`): Teeth upgrades, all 4 original classes, class abilities, Relics, Prestige, skill points, weapon loadouts, original weapons, BO7 weapon integration, cash/economy, hive drilling, challenges, Cryptids, boss encounters, crafting, escape sequences, Hardcore mode, Chaos mode, solo & 4-player co-op, revives, persistent progression, leaderboards, custom difficulty, and endless survival.
- Includes the dedicated **Point of Contact Beta Readiness Checklist** with genuine blocking conditions (honestly locked until PC/in-game gates pass).

### Upgrade 7 — Research-to-Implementation Pipeline (`/server/externalResearchCenterEngine.ts`, `/src/components/ExternalResearchCenterView.tsx`, `/server.ts`)
- Expanded read-only catalog with **GrayWolf**, **Husky**, **gsc-tool**, and **ZoneTool** alongside **OpenAssetTools**.
- Added `upstreamVersion`, `localVersion`, `pipelineStage` (`research` → `assigned` → `implementing` → `verifying` → `completed`), and `implementationOutcome` wired to `PATCH /api/research/center/discoveries/:id/stage` (blocks incompatible tools with `HTTP 409`, preserves read-only default & review gating).

### Upgrade 13 — Owner Approval Center Safe Batch Approvals (`/server/commandCenterEngines.ts`, `/src/components/OwnerApprovalCenterPanel.tsx`, `/server.ts`)
- Added repeat-request deduplication in `createApprovalRequest(...)` (returns existing active gate for identical category + title).
- Added `POST /api/command-center/approvals/batch-decide` (`requireOwnerAuth`) and the **Safe Batch Approve Routine Tasks** control in `OwnerApprovalCenterPanel.tsx`: approves only non-security-sensitive `offline_task` requests and explicitly skips all security-sensitive categories (`installation`, `live_launch`, `privileged_change`, `public_deployment`, `spending_request`) for individual Owner review.

### Upgrade 17 — Release Center Channels (`/server/commandCenterSuiteEngine.ts`, `/src/components/CommandCenterSuiteView.tsx`)
- Added release channels (`stable`, `beta`, `experimental`, `diagnostic`), SHA-256 `packageHash`, `compatibilityRequirements`, `releaseNotes`, `knownIssues`, `previousVersions`, `rollbackPackageRef`, and a read-only `diagnostic` preflight bundle.

### Upgrade 19 — Usage Limit Handoff & Nexus Dispatch (`/docs/STATION2_USAGE_LIMIT_HANDOFF.md`, `/server.ts`)
- Added `GET /api/command-center/handoff` and `POST /api/command-center/handoff/dispatch` to surface live honest counts, read this handoff document, and enqueue coordinated Nexus handoff packets directly to **Muse (`bw-muse`)**, **Kilo (`agent-kilo`)**, and **ChatGPT (`cloud-openai`)**.

### Already-Implemented & Preserved Systems (Verified Intact Across Upgrades 4–6, 8–12, 14–16, 18)
- **Native Compiler Center (4)**: `Bo7ToolsWorkbench`, `P0LocalIntegrationPanel`, `CompilerAssetsView`, `ReliabilitySuitePanels` (live queue, contract checks, linker lock, Blocker Doctor).
- **One-Click Playtest Center (5)**: `PlaytestCenterView` & `CommandCenterSuiteView` (Kronus integration, ready-to-play vs ready-to-install separation, preflight checks, rollback).
- **Performance Center (6)**: `PerformanceView` & RTX 3060 12GB map profiles (strictly measured telemetry only).
- **Remote PC Management (8) & Storage Center (9)**: `RemotePcCommandCenterPanel`, `ToolDoctorCenterView`, Google Drive verified archive/restore, C: headroom protection, auto-recovery service monitor.
- **Weapons & Characters (10) & Main Menu Tracker (11)**: `WeaponStudioView`, `CharacterStudioView`, `/api/command-center/in-game-menu` (exact 6 modes preserved).
- **Mobile App & PWA (12)**: Free Android APK ZIP generator (`server/apkBuilder.ts`), `DownloadsCenterView`, PWA manifest & service worker.
- **Automatic Updates (14), Crash & Blocker Doctor (15), Automatic Reporting (16), Reliability & Security (18)**: `CentralizedUpdateHubControl` (3 modes), `CommandCenterSuiteView`, `MorningReportPanel`, `ConnectionDoctor`, Firebase Owner auth, Rule 001 & $0 spend enforcement.

---

## 2. Unresolved Blockers & Remaining PC-Dependent Work

| Priority | Blocker | What Is Still Required (Cannot Be Faked in Web Container) |
|---|---|---|
| **P1 Critical** | Ghosts extraction clearance | Replacement reviewers confirm security clearance acceptance. |
| **P2 Critical** | Ghosts IW6 FastFile extraction | Authorized PC extraction of Point of Contact geometry & assets (`mp_alien_town.ff`). |
| **P3 Critical** | BO7 material compiler | Kilo & compiler agents finish transparent materials, missing albedo textures, and normal map repairs on PC. |
| **P4 Critical** | Native custom map loading | Load custom maps independently in BO7 without stock host maps + restart-free map switching. |
| **P5 Critical** | AI agent live connectivity | Muse verifies newly provisioned local PC agents (`Codex 1–30`, `Claude 2–3`, `Antigravity 2–3`, `Big Pickle`) responding over Nexus. |
| **Gameplay** | Live BO7 testing (Nacht, Giant, Kino, Origins, Mustafar) | Owner-authorized local PC install, Kronus launch, FPS/VRAM capture, and screenshot verification. |

---

## 3. Repository, Build & Deployment Notes

- **Git Status Note**: This AI Studio workspace container is not initialized with a local `.git` repository (`git status` reports `not a git repository`). Pushing to GitHub and updating the published URL (`https://blackwing-station-2.ai.studio`) must be performed through AI Studio's **GitHub Sync** / **Publish** controls (which rebuild and redeploy Cloud Run with `npm run build` and `node server.ts`).
- **Node 22 Production Boot Constraint**: `package.json` runs `"start": "node server.ts"` under Node 22 native TypeScript stripping. All server modules MUST avoid TypeScript constructor parameter properties and use explicit `.ts` relative import extensions.
- **Verification Commands**:
  - `npm run build` (Vite production build)
  - `npm run lint` (`tsc --noEmit`)
  - `npx tsx --test server/server.test.ts` (full server + acceptance test suite)
  - `node -e "import('./server.ts').then(() => console.log('NODE22_NATIVE_OK'))"`

---

## 4. Direct Next Steps for Muse, Kilo & ChatGPT

1. **Muse (`bw-muse`)**:
   - Complete replacement reviewer acceptance for Priority 1 (Ghosts extraction clearance) and verify all local PC Codex 1–30 / Claude / Antigravity / Big Pickle bridge sessions against `GET /api/ai-mesh/collective-ops`.
   - Connect `bw_pc_nexus_sync_agent.py` so real PC telemetry, disk free space, compiler logs, and Kronus launch status flow live into Station 2.
2. **Kilo (`agent-kilo`)**:
   - Prioritize Priority 3 (BO7 material compiler: transparency, missing textures, normal maps) and Priority 4 (independent native map loader).
   - Report completed patches back through `POST /api/ai-mesh/tasks/:taskId/report-to-chatgpt` so locks release and next tasks auto-queue cleanly.
3. **ChatGPT (`cloud-openai`)**:
   - Dispatch individual or collective assignments via `POST /api/ai-mesh/chatgpt/assign` (Ollama is blocked automatically; duplicates & file-lock collisions are rejected with `HTTP 409`).
   - Monitor live honest status via `GET /api/ai-mesh/collective-ops`, `GET /api/command-center/zombies-maps`, `GET /api/command-center/extinction-center`, and `GET /api/command-center/handoff`.
