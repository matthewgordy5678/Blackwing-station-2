# Blackwing Station 2 — Complete Independent Operations & Maintenance Manual

**Canonical Source:** GitHub repository (synced from Station 2 workspace)  
**Preserved Fallback Website (DO NOT REMOVE UNTIL VERIFIED):** `https://blackwing-station-2.ai.studio`  
**Preserved Firestore Database:** `ai-studio-blackwingstation-cf4b00ba-1bb7-4ad7-b9d8-c7ecd548cd67`  
**Owner Identity:** `matthewgordy5678@gmail.com`  
**Spending Policy:** Strictly **$0 additional spending** (`ALLOW_PAID_FALLBACK=false`)  
**Rule 001:** Retail Call of Duty / BO7 stock files are permanently read-only.  
**Ollama Policy:** Permanently excluded from active development assignments (`ollamaExcludedFromDev=true`).

---

## 1. Hosting & Remote Access Comparison ($0 Additional Spending)

| Option | Monthly Cost | Manual Publish Needed? | Direct Local PC & Nexus Access? | Open Router Ports? | Notes |
| --- | --- | --- | --- | --- | --- |
| **1. Windows PC + Cloudflare Tunnel (Recommended Primary)** | **$0** | **No** (auto-updates from GitHub) | **Yes** (same machine as BO7 & Nexus) | **No** (outbound-only tunnel) | Runs Station 2 bound strictly to `127.0.0.1:3000` with Windows Task Scheduler `ONLOGON` auto-start, 5-minute GitHub auto-updater with automatic rollback, and HTTPS tunnel to phone/computers. |
| **2. Windows PC + Tailscale Funnel** | **$0** | **No** | **Yes** | **No** | Free permanent `https://<pc-name>.<tailnet>.ts.net` address (or private tailnet-only mode for phone & laptops). |
| **3. GitHub Actions -> Google Cloud Run Always Free Tier** | **$0** (within 2M req/mo, `min-instances=0`, `max-instances=1`) | **No** | No (uses outbound PC bridge) | **No** | Optional 24/7 cloud mirror when Windows PC is asleep; keyless OIDC + canary health check + automatic rollback. |
| **4. Existing AI Studio Website (Preserved Fallback)** | **$0** | Yes (manual Publish) | No | **No** | Preserved untouched at `https://blackwing-station-2.ai.studio` until independent host is fully verified. |

---

## 2. One-Time Owner Setup on Windows PC (No Manual Publish Required Afterward)

1. **Sync this workspace to GitHub** (click the GitHub sync action in AI Studio, or push from your repository).
2. **Download or clone the repo on your Windows PC** (for example `C:\Blackwing\Station2`), or download the ready-to-run bundle from Station 2 (`Operations -> Independent PC Host -> Download Independent Host Kit .ZIP` or `GET /api/command-center/independent-host/bundle.zip`).
3. **Create `.env` in `C:\Blackwing\Station2`** (never commit `.env` to Git):
   ```env
   NODE_ENV=production
   PORT=3000
   ALLOW_PAID_FALLBACK=false
   COMMAND_CENTER_WRITE_TOKEN=<strong-random-32-byte-token>
   STATION2_CICD_WEBHOOK_SECRET=<strong-random-32-byte-secret>
   ```
4. **Run the one-time Windows Installer (PowerShell as Administrator):**
   ```powershell
   powershell -ExecutionPolicy Bypass -File .\scripts\windows\install_station2_independent_host.ps1 `
     -InstallDir "C:\Blackwing\Station2" `
     -GitRepoUrl "https://github.com/<your-org>/<your-repo>.git" `
     -TunnelProvider "cloudflare" `
     -NexusStartCommand "C:\Blackwing\Nexus\start_nexus.bat"
   ```
   This registers four self-healing Windows Scheduled Tasks (`ONLOGON` + automatic restart on crash):
   - `BlackwingStation2-Hub` — runs `npm start` bound to `127.0.0.1:3000`.
   - `BlackwingStation2-AutoUpdater` — checks GitHub every 5 minutes (low CPU), **never interrupts active BO7 gameplay or PC linker builds**, holds security-sensitive changes for explicit Owner approval, runs `lint + test + build + health verify`, and **automatically rolls back** (`git reset --hard`) on any failure.
   - `BlackwingStation2-SecureTunnel` — starts `scripts/windows/start_secure_tunnel.ps1` (Cloudflare Tunnel or Tailscale Funnel), exposing ONLY `127.0.0.1:3000` over HTTPS without exposing Nexus or local OS ports.
   - `BlackwingNexus-Daemon` — starts Blackwing Nexus automatically alongside Station 2.
5. **Import the 5 Blackwing Menu Reference Images from Google Drive:**
   - Open `Operations -> Menu Design Center`, click **Connect Google Drive**, search for your 5 approved menu images, and click **Import** into each of the 5 slots (`Main Menu Hub`, `Zombies Lobby`, `Extinction Lobby`, `Special Ops Lobby`, `Blackwing Custom Maps Browser`).
   - Once imported, every AI agent can fetch them via `GET /api/command-center/menu-designs` and `GET /api/command-center/menu-designs/assets/:filename`.
6. **Bind ChatGPT Two-Way Sync (Optional 1-Minute Setup):**
   - Open `Settings -> Production Integrations`, generate a scoped ChatGPT Bearer token (`read:progress`, `write:messages`, `submit:tasks`), and import `/api/external/chatgpt/openapi.json` into your Custom GPT Action.
7. **Mobile Access ($0):**
   - **iPhone:** Open your HTTPS Station 2 URL in Safari -> Share -> **Add to Home Screen** (standalone PWA with custom `apple-touch-icon.png`).
   - **Android:** Trigger the `.github/workflows/build-blackwing-apk.yml` workflow in GitHub Actions (passing your `STATION2_PUBLIC_URL`) to download a fresh APK artifact for `$0`, or download the self-contained APK Kit ZIP directly from Station 2.

---

## 3. Autonomous AI Development & Deployment Workflow (Zero Gemini / AI Studio Dependency)

Any authorized AI agent (**Muse, Kilo, Codex 1–30+, Claude, Antigravity, Big Pickle, Iceman, ChatGPT, and newly authenticated T3 agents**) can maintain, test, and ship updates to Station 2 independently:

1. **Discover & Coordinate Without Code Changes:**
   - New authenticated T3 agents register dynamically via `POST /api/ai-mesh/agents/discover` or automatically on `POST /api/ai-mesh/heartbeat` (Ollama is automatically rejected).
   - Acquire file locks before editing (`POST /api/ai-mesh/locks`), exchange messages in shared rooms (`POST /api/ai-mesh/messages`), and acknowledge/report task completion to ChatGPT (`POST /api/external/chatgpt/tasks/:taskId/ack` & `/complete`).
2. **Run Mandatory Autonomous Pre-Push Verification:**
   ```bash
   node scripts/verify_independent_agent_update.mjs
   ```
   This script executes:
   - `npm run lint` (TypeScript strict check)
   - `npm run build` (Vite production bundle)
   - `npx tsx --test --test-force-exit server/server.test.ts` (full server acceptance suite)
   - Node 22 native TypeScript server boot check (`import('./server.ts')`)
   - Security boundary verification (`ALLOW_PAID_FALLBACK !== 'true'`, no hardcoded secrets)
3. **Push to `main` (or Approved Branch):**
   - **Routine changes** (UI, map trackers, docs, non-security backend improvements) are automatically pulled, tested, built, canary-verified, and deployed by `station2_auto_updater.ps1` on Windows PC (and optionally GitHub Actions -> Cloud Run Free Tier).
   - **Security-sensitive changes** (`server.ts` auth, `firestore.rules`, `.github/workflows/*`, `package.json`, `.env*`, `scripts/windows/*`) are automatically held in `awaiting_owner_approval` until Matthew explicitly approves them.
4. **Automatic Rollback & Self-Recovery:**
   - If lint, tests, build, or `scripts/verify_deployment_health.mjs` fails after restart, `station2_auto_updater.ps1` restores the previous known-good Git commit immediately and records an Owner attention notification.
   - Stale file locks, disconnected agents, and interrupted tasks can be recovered at any time via `POST /api/command-center/recovery/run` without losing task checkpoints.

---

## 4. Complete Station 2 Final Upgrades API Reference

- **Special Ops Command Center:** `GET /api/command-center/spec-ops`, `POST /api/command-center/spec-ops/missions`, `PATCH /api/command-center/spec-ops/systems/:systemId`, `PATCH /api/command-center/spec-ops/missions/:missionId/readiness`
- **Menu Design Center (Drive):** `GET /api/command-center/menu-designs`, `POST /api/command-center/menu-designs/drive-search`, `POST /api/command-center/menu-designs/import-from-drive`, `GET /api/command-center/menu-designs/assets/:filename`, `PATCH /api/command-center/menu-designs/:slotId`
- **Dynamic T3 AI Roster & Recovery:** `GET /api/ai-mesh/agents/roster`, `POST /api/ai-mesh/agents/discover`, `POST /api/command-center/recovery/run`
- **ChatGPT Two-Way & PC Verification:** `POST /api/external/chatgpt/tasks/:taskId/ack`, `POST /api/external/chatgpt/tasks/:taskId/complete`, `GET /api/command-center/chatgpt/verification`, `GET /api/command-center/pc/verification`
- **Strict 4-Trigger Owner Notifications:** `GET /api/command-center/owner-notifications`, `POST /api/command-center/owner-notifications`, `POST /api/command-center/owner-notifications/:id/ack` (only emits `playable_build_ready`, `critical_blocker`, `approval_needed`, `milestone_completed`; routine noise suppressed)
- **Game Readiness Dashboard (5-Stage Invariant):** `GET /api/command-center/readiness-dashboard` (strictly separates `development`, `compilation`, `offline_verification`, `installation`, `live_gameplay_verified` — offline tests NEVER mark a map playable)
- **Future Game Modes Roadmap (All 12 Modes):** `GET /api/command-center/future-modes`, `PATCH /api/command-center/future-modes/:modeId`
- **Independent Hosting, Audit & Handoff:** `GET /api/command-center/independent-host/status`, `GET /api/command-center/independent-host/bundle.zip`, `GET /api/command-center/integration-audit`, `POST /api/command-center/handoff/final-dispatch`

---

## 5. Honest Outstanding Engineering Blockers (Tracked Live in Station 2)

1. **Ghosts Extraction Clearance & IW6 Fastfile Extraction** — Replacement reviewers confirming security checks + Point of Contact geometry/asset extraction.
2. **BO7 Material Compiler** — Transparent materials, missing textures, and normal map conversion repairs.
3. **Native Independent Custom Map Loading & Seamless Map Switching** — Loading custom maps independently of stock host maps without restarting BO7.
4. **Live In-Game BO7 Gameplay Verification** — Live PC testing on Nacht, Giant, Kino, Origins, and Mustafar (none marked playable until Owner verifies live in-game).
