# Anti Integration & Review Guide

## Target Non-Destructive Deployment Path
Extract the downloaded archive into:
`C:\BO7 Kronos\integrations\blackwing-blocker-command-center\`

**Non-Overwrite Rules:**
- Never extract into `C:\BO7 Kronos\cod25\` or overwrite any existing Blackwing Station 2 runtime files, stock `.ff`/`.fp` archives, or existing compiler scripts.
- All Gemini agent patches are written strictly to `staged_patches/` as `.patch` + `.meta.json` artifacts for independent review by Anti, Muse, and (where security-scoped) Codex 5.

## Step-by-Step Verification for Anti
1. **Extract & Inspect**: Unzip into `C:\BO7 Kronos\integrations\blackwing-blocker-command-center\`. Confirm `.env` is absent (only `.env.example` ships in the ZIP).
2. **Verify Package Offline**:
   ```powershell
   cd "C:\BO7 Kronos\integrations\blackwing-blocker-command-center"
   .\scripts\install_windows.bat
   powershell -ExecutionPolicy Bypass -File .\scripts\verify_package.ps1
   ```
   All 4 test suites run offline with zero live credentials and `$0` spend:
   - `src/utils/triageLogic.test.ts`
   - `server/server.test.ts`
   - `compiler_tools/compiler_tools.test.ts`
   - `gemini_agent/gemini_agent.test.ts`
3. **Confirm Existing Blackwing Station 2 Contracts**:
   - Review `config/blackwing.integration.json` and update endpoint paths to match your real Station 2 backend routes (do not create competing endpoints if Station 2 already exposes them).
   - Review `config/gemini_agent.policy.json`, enable only the exact `C:`, `D:`, `E:`, `F:`, and Google Drive folders you want Gemini to inspect, confirm the Tool Bridge route contract, and flip `contractStatus` from `"NEEDS_ANTI_CONFIRMATION"` to `"CONFIRMED_BY_ANTI"`.
4. **Configure Local Secrets Safely**:
   - Copy `.env.example` -> `.env` (gitignored, excluded from ZIP exports).
   - Set `COMMAND_CENTER_WRITE_TOKEN` if running on a shared LAN interface.
   - Keep `ALLOW_PAID_FALLBACK="false"` at all times.
5. **Security Gates Respected**:
   - Codex 5 independent review lanes (GrayWolf clearance, Rev75 security review, Compiler CP2/CP3, Manifest codec, Writer review) are NEVER bypassed by this package.
   - No arbitrary shell execution exists anywhere in `server/` or `gemini_agent/toolBridgeClient.ts` (allowlisted `execFile` with `shell: false` only).
