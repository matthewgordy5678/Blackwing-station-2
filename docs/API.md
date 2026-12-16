# Blackwing Station 2 Blocker Command Center — API Reference

Base URL (local): `http://localhost:3000`

## Security & Authentication
- All secrets (`GEMINI_API_KEY`, `BLACKWING_API_TOKEN`, `NEXUS_AUTH_TOKEN`, `COMMAND_CENTER_WRITE_TOKEN`, `BLACKWING_TOOL_BRIDGE_TOKEN`) live strictly in server-side `.env` / OS environment variables.
- When `COMMAND_CENTER_WRITE_TOKEN` is set, every write endpoint (`PUT /api/state`, `POST /api/state/reset`, `POST /api/blackwing/sync`, `POST /api/blackwing/approvals/:gateId`) requires `Authorization: Bearer <token>` validated with `crypto.timingSafeEqual`.
- No API keys are returned by any route or included in the downloadable ZIP.

## Local Command Center Routes

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public (local) | Server health, storage mode (`confined-local-json`), Blackwing upstream status, Gemini `$0` quota status, and package file count. |
| `GET` | `/api/state` | Public (local) | Returns persisted triage workspace state (`data/command-center-state.json`). |
| `PUT` | `/api/state` | Optional Bearer | Validates schema strictly and atomically persists workspace state (`tmp` -> `rename`). |
| `POST` | `/api/state/reset` | Optional Bearer | Resets workspace triage state back to baseline report values. |
| `POST` | `/api/blackwing/sync` | Optional Bearer | Pulls live blockers, Nexus agent auth, and compiler gate updates from configured Station 2 APIs (gracefully stays on local store if unconfigured). |
| `POST` | `/api/blackwing/approvals/:gateId` | Optional Bearer | Records operator gate authorization locally and forwards to Station 2 if configured. |
| `GET` | `/api/compiler/diagnostics` | Public (local) | Runs deterministic `navmeshScrPartsParser` and `techsetsManifestValidator` diagnostics over attached real BO7 dumps if present. |
| `GET` | `/api/gemini/status` | Public (local) | Reports Gemini `$0` spend policy (`allowPaidFallback: false`), free-tier quota utilization, and whether server-side `GEMINI_API_KEY` is configured (never returns key value). |
| `GET` | `/api/package/manifest` | Public (local) | Lists every secret-free file included in the downloadable ZIP package with byte sizes. |
| `GET` | `/api/package/download` | Public (local) | Streams `blackwing-station2-blocker-command-center.zip` (RFC-1951 DEFLATE). |

## Upstream Blackwing Station 2 & Tool Bridge Contracts (`NEEDS_ANTI_CONFIRMATION`)

Do NOT assume the template paths in `config/blackwing.integration.json` or `config/gemini_agent.policy.json` match your live Station 2 backend. Anti must confirm each interface below before setting `BLACKWING_API_BASE_URL` or `BLACKWING_TOOL_BRIDGE_URL`:

1. **Station 2 Health / Blocker / Compiler / Nexus Sync (`config/blackwing.integration.json`)**:
   - Exact base URL & TLS/localhost port
   - Auth header name and token format (`Authorization: Bearer` vs custom header)
   - Exact JSON shapes for blockers, Nexus agent roster (`37` agents), compiler new-map gate table (`14` map asset types), performance measurements, and owner approval recording
2. **Blackwing Tool Bridge (`config/gemini_agent.policy.json`)**:
   - `contractStatus` stays `"NEEDS_ANTI_CONFIRMATION"` and blocks live remote bridge calls until Anti fills and confirms:
     - `endpoints.agentHeartbeat`
     - `endpoints.pollTasks`
     - `endpoints.completeTask`
     - `endpoints.sendAgentMessage`
     - `endpoints.fetchInbox`
     - `endpoints.sharedKnowledgeSearch`
   - Approved project directories across `C:`, `D:`, `E:`, `F:`, and Google Drive (`read-only` vs `read-and-stage-patches`).
