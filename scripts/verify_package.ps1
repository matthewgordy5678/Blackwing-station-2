$ErrorActionPreference = "Stop"
Write-Host "=== Blackwing Station 2 Integration Package Verification ===" -ForegroundColor Cyan

if (Test-Path ".\cod25.exe") {
    throw "Refusing to run inside stock BO7 game directory. Place inside C:\BO7 Kronos\integrations\blackwing-blocker-command-center\."
}

$requiredPaths = @(
    "package.json",
    "server.ts",
    "config\blackwing.integration.json",
    "config\gemini_agent.policy.json",
    "compiler_tools\navmeshScrPartsParser.ts",
    "compiler_tools\navmeshSystem.ts",
    "compiler_tools\havokCollisionPipeline.ts",
    "compiler_tools\mapGateAndGameplayTools.ts",
    "compiler_tools\techsetsManifestValidator.ts",
    "compiler_tools\kronosPreflightLinter.ts",
    "blocker_doctor\blockerDoctor.ts",
    "gemini_agent\geminiAdapter.ts",
    "gemini_agent\toolBridgeClient.ts",
    "docs\API.md",
    "docs\ANTI_INTEGRATION_GUIDE.md",
    "docs\GEMINI_CLI_AND_VSCODE_SETUP.md",
    "docs\BO7_COMPILER_ENGINEERING_REPORT.md"
)

foreach ($p in $requiredPaths) {
    if (-not (Test-Path $p)) {
        throw "Missing required integration artifact: $p"
    }
}

Write-Host "[OK] All required files present." -ForegroundColor Green
Write-Host "[INFO] Running TypeScript check and offline unit tests..." -ForegroundColor Cyan
npm run lint
npm test
Write-Host "[OK] Verification complete — safe for Anti/Muse review." -ForegroundColor Green
