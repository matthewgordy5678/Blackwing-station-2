# Blackwing Station 2 — Blocker Command Center & Engineering Package

Non-destructive local deployment package targeting:
`C:\BO7 Kronos\integrations\blackwing-blocker-command-center\`

## Package Contents
- **Frontend & Backend (`src/`, `server.ts`, `server/`)**: Full Blocker Command Center dashboard + Express persistence server (replaces browser-only storage with confined atomic JSON storage and optional Blackwing Station 2 API sync).
- **BO7 Native Compiler Engineering Tools (`compiler_tools/`)**:
  - `navmeshScrPartsParser.ts` — Deterministic parser & structural validator for real BO7 `scr_parts` navmesh dumps (verifies 192-byte header, `0x00000070` pointer markers, primary tile buffers, observed array strides `104/16/40/56/76 B`, contiguous offset boundaries, and flags unresolved field contracts without inventing offsets).
  - `techsetsManifestValidator.ts` — Validator for `cod25`/`cod26`/`sp26` techsets `.ff`/`.fp` manifests (`techsets_ingame_zm`, `.ff`/`.fp` pairing, and `zm_sat_scarab` `0xc0000005` missing-collision-tile risk flagging).
  - `kronosPreflightLinter.ts` — Static preflight linter for BO7 Kronos `.lua`/`.gsc` mods catching 6 documented runtime crash/regression hazards.
- **Gemini Permanent Development Agent (`gemini_agent/`)**:
  - `geminiAdapter.ts` — Server-side `@google/genai` adapter with automatic free-tier model discovery, rolling RPM/RPD/TPM quota guard, and hard-enforced `allowPaidFallback: false` (`$0` spend guarantee).
  - `toolBridgeClient.ts` — Authenticated Blackwing Tool Bridge client with Anti-configurable directory roots across `C:`, `D:`, `E:`, `F:`, and Google Drive, staged unified-diff patch output, allowlisted test runner, session checkpointing, and explicit `NEEDS_ANTI_CONFIRMATION` remote bridge contracts.
- **VS Code Workspace & Windows Scripts (`.vscode/`, `*.code-workspace`, `scripts/`)**: One-click Windows install/start/verify scripts with stock BO7 file protection.
- **Documentation (`docs/`)**:
  - `docs/BO7_COMPILER_ENGINEERING_REPORT.md` — Priority 1–4 technical report, Mustafar/Ghosts analysis, verified open-source tool reuse matrix, and consolidated Anti handoff file request list.
  - `docs/ANTI_INTEGRATION_GUIDE.md` — Safe merge procedure and contract confirmation checklist for Anti.
  - `docs/GEMINI_CLI_AND_VSCODE_SETUP.md` — Gemini CLI, VS Code, and secure local credential setup (`$0` policy).
  - `docs/API.md` — Complete local HTTP API reference and unconfirmed upstream interface checklist.

## Quick Start (Windows)
1. Extract ZIP into `C:\BO7 Kronos\integrations\blackwing-blocker-command-center\` (never into stock `cod25\` or overwriting existing Station 2 files).
2. Run `scripts\install_windows.bat` (installs dependencies, copies `.env.example` to `.env`, runs all offline automated tests, and builds production assets).
3. Run `scripts\start_command_center.bat` and open `http://localhost:3000`.
4. Run `powershell -ExecutionPolicy Bypass -File scripts\verify_package.ps1` for pre-merge verification.
