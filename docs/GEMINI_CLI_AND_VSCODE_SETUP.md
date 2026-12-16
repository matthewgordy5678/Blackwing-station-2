# Gemini Permanent Development Agent — CLI, VS Code & Zero-Cost Setup

## Objective
Integrate Gemini as a permanent, `$0`-spend development agent working alongside Anti, Muse, and the existing Blackwing 2.0 team via controlled local tooling and staged patches.

## 1. Secure Local Credential Storage (Zero Keys in Source Code)
Never place API keys inside `src/`, `server/`, `config/`, or git commits. Store your free-tier key locally in one of two ways:
- **Project `.env` (gitignored & ZIP-excluded)**:
  ```env
  GEMINI_API_KEY="your-local-free-tier-key"
  ALLOW_PAID_FALLBACK="false"
  ```
- **Windows User Environment Variable (PowerShell)**:
  ```powershell
  [Environment]::SetEnvironmentVariable("GEMINI_API_KEY", "<paste-key>", "User")
  [Environment]::SetEnvironmentVariable("ALLOW_PAID_FALLBACK", "false", "User")
  ```
Verify Google AI Studio billing is NOT attached to the project/key used for Blackwing so free-tier caps cannot incur charges. In addition, `gemini_agent/geminiAdapter.ts` enforces:
- Hard rejection if `ALLOW_PAID_FALLBACK=true` or `allowPaidFallback: true` is passed.
- Automatic model discovery via `ai.models.list()` filtering out deprecated (`gemini-1.5-*`, `gemini-2.0-*`) and paid-only (`gemini-4-carbon`, `gemini-4-neon`, `gemini-4-argon`, `-pro`, `imagen`, `veo`, `lyria`) models.
- Hard RPM (`10/min`), daily RPD (`200/day`), and estimated daily token (`250,000/day`) local circuit breakers persisted in a confined JSON ledger.

## 2. Gemini CLI Setup (Windows)
1. Install official Gemini CLI globally (free with Google account / free-tier API key):
   ```powershell
   npm install -g @google/gemini-cli
   ```
2. Launch inside the non-destructive integration workspace only:
   ```powershell
   cd "C:\BO7 Kronos\integrations\blackwing-blocker-command-center"
   gemini
   ```
3. Authenticate using your Google account or `GEMINI_API_KEY` (with paid billing disabled).

## 3. VS Code Integration
1. Open `blackwing-blocker-command-center.code-workspace` in VS Code.
2. Install recommended extensions from `.vscode/extensions.json` (includes `google.geminicodeassist`).
3. Use `.vscode/tasks.json` tasks (`Ctrl+Shift+B` / `Terminal -> Run Task`) to run offline tests (`npm test`) and start the local Command Center (`npm run dev`).

## 4. Multi-Drive Controlled Access (`C:`, `D:`, `E:`, `F:`, Google Drive)
Edit `config/gemini_agent.policy.json` -> `approvedProjectRoots` to enable only approved paths:
- `C:\BO7 Kronos\integrations\blackwing-blocker-command-center` (`read-and-stage-patches`)
- `C:\BO7 Kronos\blackwing` (`read-only` until Anti approves staging)
- `D:\Blackwing_Dumps` (`read-only`)
- `E:\BO3_Maps` (`read-only`)
- `F:\Blackwing_Staging` (`read-and-stage-patches`)
- `G:\My Drive\Blackwing_Station2` (`read-only`)

`DirectoryAccessPolicy` rejects `..` traversal, `.env`/`.key`/`.pem`/credential files, and direct patching of stock binaries (`.ff`, `.fp`, `.pak`, `.xpak`, `.exe`, `.dll`).

## 5. Session Recovery & Task Checkpointing
`CheckpointManager` atomically stores per-session checkpoints (`discovered` -> `investigating` -> `patch_staged` -> `tests_passed` -> `awaiting_review`) so interrupted sessions resume cleanly without redoing completed analysis or losing staged patch IDs.
