/**
 * Static preflight linter for BO7 Kronos Lua & GSC mods.
 * Encodes every verified failure mode documented in ANTIGRAVITY_BO7_HANDOFF.md
 * and CLAUDE_HANDOFF.md so broken builds are caught before KronosLauncher runs.
 */

export interface PreflightFinding {
  ruleId: string;
  severity: 'error' | 'warning';
  file: string;
  line: number | null;
  message: string;
  remediation: string;
}

export interface ModFileInput {
  relativePath: string;
  content: string;
}

const LATCHED_DVARS = ['party_maxplayers', 'sv_maxclients', 'com_maxclients'];

export function lintKronosModFiles(files: ModFileInput[]): PreflightFinding[] {
  const findings: PreflightFinding[] = [];

  for (const file of files) {
    const normPath = file.relativePath.replace(/\\/g, '/');

    // Rule 1: Never ship manually compiled .gscc files in scripts/compiled/
    if (/(^|\/)scripts\/compiled\/[^/]+\.gscc$/i.test(normPath)) {
      findings.push({
        ruleId: 'KRONOS-GSC-001',
        severity: 'error',
        file: normPath,
        line: null,
        message:
          'Pre-compiled .gscc found under scripts/compiled/. Manual acts.exe output lacks Kronos internal --name hash (0x0000000000000000) and causes gsc: link failed (-2).',
        remediation:
          'Remove .gscc files from scripts/compiled/ and compile-test into %TEMP% so Kronos compiles .gsc natively on launch.',
      });
      continue;
    }

    const lines = file.content.split(/\r?\n/);

    // Lua checks
    if (normPath.endsWith('.lua')) {
      lines.forEach((line, idx) => {
        // Rule 2: Dvar.SetDvarString on latched engine dvars -> cod25-cod.exe+a914414 crash
        if (/Dvar\.SetDvarString\s*\(/i.test(line)) {
          for (const dvar of LATCHED_DVARS) {
            if (line.includes(dvar)) {
              findings.push({
                ruleId: 'KRONOS-LUA-002',
                severity: 'error',
                file: normPath,
                line: idx + 1,
                message: `Calling Dvar.SetDvarString on latched engine dvar "${dvar}" triggers startup crash cod25-cod.exe+a914414.`,
                remediation: `Use Engine.ExecNow("set ${dvar} ...", 0) lazily when triggered interactively.`,
              });
            }
          }
        }
      });

      // Rule 3: QueueMouseInput hook must scale pixels and return boolean
      if (/QueueMouseInput/.test(file.content)) {
        const hasScale = /RootPixelsToUnits|pixelsTo1080p/.test(file.content);
        const hasBoolReturn = /return\s+(true|false|handled|res|result)\b/.test(file.content);
        if (!hasScale) {
          findings.push({
            ruleId: 'KRONOS-LUA-003',
            severity: 'warning',
            file: normPath,
            line: null,
            message:
              'QueueMouseInput hook does not reference RootPixelsToUnits or pixelsTo1080p; mouse coordinates will drift at 1440p/4K.',
            remediation:
              'Convert window pixel coordinates into 1920x1080 LUI units before hit-testing.',
          });
        }
        if (!hasBoolReturn) {
          findings.push({
            ruleId: 'KRONOS-LUA-004',
            severity: 'error',
            file: normPath,
            line: null,
            message: 'QueueMouseInput hook must return a Lua boolean.',
            remediation: 'Return true when handled or delegate to the original QueueMouseInput boolean result.',
          });
        }
      }
    }

    // GSC checks
    if (normPath.endsWith('.gsc')) {
      lines.forEach((line, idx) => {
        // Rule 4: Wrong calling convention for level.zm_dm_give_named_fn
        if (/\[\[\s*level\.zm_dm_give_named_fn\s*\]\]\s*\([^)]*,/.test(line)) {
          findings.push({
            ruleId: 'KRONOS-GSC-005',
            severity: 'error',
            file: normPath,
            line: idx + 1,
            message:
              'level.zm_dm_give_named_fn called with multiple arguments instead of using the player entity as self.',
            remediation: 'Call on player entity as self: p [[ level.zm_dm_give_named_fn ]](wname);',
          });
        }

        // Rule 5: Warn on autoexec directly calling setdvar / nengine_store_
        if (/autoexec\s+function/i.test(file.content) && /\b(setdvar|nengine_store_)\b/i.test(line)) {
          findings.push({
            ruleId: 'KRONOS-GSC-006',
            severity: 'warning',
            file: normPath,
            line: idx + 1,
            message:
              'Potential early setdvar/nengine_store_ call inside script containing autoexec function.',
            remediation:
              'Defer nengine_store_* and setdvar calls into a level thread after level.gamemodebundle is defined.',
          });
        }
      });
    }
  }

  return findings;
}
