/**
 * Blackwing Station 2 — Combined-Bundle File Splitter & Deterministic Unified Patch Generator
 *
 * Pure, side-effect-free analyzer for user-uploaded or pasted code/log bundles
 * (including Anti's `ALL_8_GEMINI_FILES_COMBINED.txt` multi-file handoff).
 *
 * Security invariants:
 *  - Never executes uploaded code
 *  - Sanitizes all filenames to block path traversal (`..`, absolute drive prefixes, NUL bytes)
 *  - Generates reviewable unified diffs (`--- a/...` / `+++ b/...`) without modifying local files
 */

import {
  runBlockerDoctor,
  type BlockerDoctorReport,
  type DoctorFinding,
} from './blockerDoctor.ts';
import type { ModFileInput } from '../compiler_tools/kronosPreflightLinter.ts';

export interface VirtualUploadedFile {
  filename: string;
  extension: string;
  lineCount: number;
  byteLength: number;
  content: string;
  detectedDomain:
    | 'bo7-compiler-py'
    | 'bo7-navmesh-dump'
    | 'bo7-techsets-csv'
    | 'kronos-script'
    | 'bo3-zone'
    | 'crash-log'
    | 'contract-doc-or-json'
    | 'generic';
}

export interface FilePatchArtifact {
  filename: string;
  summary: string;
  unifiedDiff: string;
  changedLines: number;
}

export interface UploadAnalysisResult {
  sourceFilename: string;
  wasMultiFileBundle: boolean;
  files: Array<Omit<VirtualUploadedFile, 'content'> & { preview: string }>;
  doctorReport: BlockerDoctorReport;
  extraContractFindings: DoctorFinding[];
  allFindings: DoctorFinding[];
  filePatches: FilePatchArtifact[];
  combinedUnifiedDiff: string;
  recommendedReviewers: string[];
  summary: string;
}

const KNOWN_FILENAME_EXT_REGEX =
  /\.(py|json|md|txt|lua|gsc|csc|zone|csv|log|ts|tsx|js|bat|ps1|cfg|gdt|yaml|yml)$/i;

export function sanitizeVirtualFilename(raw: string, fallback = 'uploaded_snippet.txt'): string {
  const cleaned = raw
    .replace(/\0/g, '')
    .replace(/^[a-zA-Z]:[\\/]+/, '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .split('/')
    .filter((seg) => seg && seg !== '.' && seg !== '..')
    .join('/');

  const trimmed = cleaned.replace(/^["'`\s]+|["'`\s]+$/g, '').slice(0, 180);
  return trimmed || fallback;
}

function getExtension(filename: string): string {
  const idx = filename.lastIndexOf('.');
  return idx >= 0 ? filename.slice(idx).toLowerCase() : '.txt';
}

function classifyFileDomain(
  filename: string,
  content: string,
): VirtualUploadedFile['detectedDomain'] {
  const ext = getExtension(filename);
  const lowerName = filename.toLowerCase();

  if (ext === '.py') return 'bo7-compiler-py';
  if (ext === '.lua' || ext === '.gsc' || ext === '.csc') return 'kronos-script';
  if (ext === '.zone') return 'bo3-zone';
  if (ext === '.json' || ext === '.md') return 'contract-doc-or-json';
  if (ext === '.log' || /0xc0000005|G_Spawn:\s*no free entities|gsc:\s*link/i.test(content)) {
    return 'crash-log';
  }
  if (
    ext === '.csv' &&
    (/techsets_ingame_zm|zm_sat_|fastfile/i.test(content) || lowerName.includes('techset'))
  ) {
    return 'bo7-techsets-csv';
  }
  if (
    (ext === '.txt' || lowerName.includes('scr_parts')) &&
    /Asset\s+\d+.*navmesh|\[0x00\]\s+u64|scr_parts/i.test(content) &&
    /0x[0-9a-f]{2,4}/i.test(content)
  ) {
    return 'bo7-navmesh-dump';
  }
  return 'generic';
}

/**
 * Matches common combined-file header markers produced by Anti/Codex/scripts:
 *   === FILE: bo7_ff_writer.py ===
 *   ==== bo7_ff_writer.py ====
 *   --- FILE: bw_nav_reach.py ---
 *   # FILE: bw_poc_extraction_gate.py
 *   <<< bo7_ff_writer.py >>>
 *   FILE: bo7_ff_writer.py (when preceded or followed by a === / --- separator bar)
 */
function extractHeaderFilename(line: string, prevLine?: string, nextLine?: string): string | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 220) return null;

  const patterns: RegExp[] = [
    /^={3,}\s*(?:FILE|BEGIN\s+FILE|SOURCE|PATH)?\s*[:#-]?\s*([^\s=<>|]+\.[a-z0-9]{1,6})\s*={3,}$/i,
    /^-{3,}\s*(?:FILE|BEGIN\s+FILE|SOURCE|PATH)\s*[:#-]\s*([^\s=<>|]+\.[a-z0-9]{1,6})\s*-{0,}$/i,
    /^#{1,4}\s*(?:FILE|BEGIN\s+FILE|SOURCE)\s*[:#-]\s*([^\s=<>|]+\.[a-z0-9]{1,6})\s*#*$/i,
    /^<{3,}\s*(?:FILE\s*:\s*)?([^\s=<>|]+\.[a-z0-9]{1,6})\s*>{3,}$/i,
    /^={3,}\s*\[\s*\d+\s*\/\s*\d+\s*\]\s*([^\s=<>|]+\.[a-z0-9]{1,6})\s*={3,}$/i,
  ];

  for (const rx of patterns) {
    const m = rx.exec(trimmed);
    if (m?.[1] && KNOWN_FILENAME_EXT_REGEX.test(m[1])) {
      return sanitizeVirtualFilename(m[1]);
    }
  }

  // Handle two-line header banner:
  //   ========================================
  //   FILE: bo7_ff_writer.py
  //   ========================================
  const isDivider = (s?: string) => Boolean(s && /^([=\-#*]{10,})$/.test(s.trim()));
  if (isDivider(prevLine) || isDivider(nextLine)) {
    const m = /^(?:FILE|FILENAME|PATH|SOURCE|DOCUMENT)?\s*[:#-]?\s*(?:\[\d+\/\d+\]\s*)?([^\s=<>|]+\.[a-z0-9]{1,6})(?:\s+\(.*\))?$/i.exec(
      trimmed,
    );
    if (m?.[1] && KNOWN_FILENAME_EXT_REGEX.test(m[1])) {
      return sanitizeVirtualFilename(m[1]);
    }
  }

  return null;
}

export function splitUploadedBundle(
  sourceFilename: string,
  rawText: string,
): { wasMultiFileBundle: boolean; files: VirtualUploadedFile[] } {
  const safeSource = sanitizeVirtualFilename(sourceFilename, 'uploaded_bundle.txt');
  const normalized = rawText.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');

  const markers: Array<{ lineIdx: number; filename: string; consumeNextDivider: boolean }> = [];
  for (let i = 0; i < lines.length; i++) {
    const detected = extractHeaderFilename(lines[i], lines[i - 1], lines[i + 1]);
    if (detected) {
      const nextIsDiv = Boolean(lines[i + 1] && /^([=\-#*]{10,})$/.test(lines[i + 1].trim()));
      markers.push({ lineIdx: i, filename: detected, consumeNextDivider: nextIsDiv });
    }
  }

  if (markers.length === 0) {
    const content = normalized;
    return {
      wasMultiFileBundle: false,
      files: [
        {
          filename: safeSource,
          extension: getExtension(safeSource),
          lineCount: lines.length,
          byteLength: Buffer.byteLength(content, 'utf8'),
          content,
          detectedDomain: classifyFileDomain(safeSource, content),
        },
      ],
    };
  }

  const files: VirtualUploadedFile[] = [];
  for (let m = 0; m < markers.length; m++) {
    const current = markers[m];
    const startLine = current.lineIdx + (current.consumeNextDivider ? 2 : 1);
    let endLine = m + 1 < markers.length ? markers[m + 1].lineIdx : lines.length;
    // Strip trailing separator divider belonging to the next marker
    if (endLine > startLine && /^([=\-#*]{10,})$/.test(lines[endLine - 1].trim())) {
      endLine -= 1;
    }
    const sectionContent = lines.slice(startLine, endLine).join('\n').replace(/^\n+|\n+$/g, '') + '\n';
    const cleanContent = sectionContent === '\n' ? '' : sectionContent;
    files.push({
      filename: current.filename,
      extension: getExtension(current.filename),
      lineCount: cleanContent ? cleanContent.split('\n').length : 0,
      byteLength: Buffer.byteLength(cleanContent, 'utf8'),
      content: cleanContent,
      detectedDomain: classifyFileDomain(current.filename, cleanContent),
    });
  }

  return {
    wasMultiFileBundle: files.length > 1 || markers.length >= 1,
    files,
  };
}

/**
 * Pure deterministic unified diff generator (`--- a/file` / `+++ b/file`) with 2-line context.
 * Works line-by-line for targeted deterministic edits without external shell dependencies.
 */
export function buildUnifiedDiff(
  filename: string,
  beforeText: string,
  afterText: string,
): { unifiedDiff: string; changedLines: number } {
  const normBefore = beforeText.replace(/\r\n/g, '\n');
  const normAfter = afterText.replace(/\r\n/g, '\n');

  if (normBefore === normAfter) {
    return { unifiedDiff: '', changedLines: 0 };
  }

  const splitLines = (s: string) => {
    const arr = s.split('\n');
    if (arr.length > 0 && arr[arr.length - 1] === '') {
      arr.pop();
    }
    return arr;
  };

  const beforeLines = splitLines(normBefore);
  const afterLines = splitLines(normAfter);

  // Compute line-level diff via greedy lookahead sync with standard grouped del-then-add blocks
  type DiffOp = { type: 'eq' | 'del' | 'add'; line: string };
  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  let changedLines = 0;

  while (i < beforeLines.length || j < afterLines.length) {
    if (i < beforeLines.length && j < afterLines.length && beforeLines[i] === afterLines[j]) {
      ops.push({ type: 'eq', line: beforeLines[i] });
      i++;
      j++;
      continue;
    }

    // Search for nearest resync point up to 64 lines ahead (minimize total edits)
    let bestBefore = -1;
    let bestAfter = -1;
    let bestCost = Number.POSITIVE_INFINITY;
    const maxLook = 64;
    for (let db = 0; db <= maxLook && i + db < beforeLines.length; db++) {
      for (let da = 0; da <= maxLook && j + da < afterLines.length; da++) {
        if (db === 0 && da === 0) continue;
        if (db + da >= bestCost) break;
        if (beforeLines[i + db] === afterLines[j + da]) {
          // Prefer matches that align at least 2 consecutive lines or reach EOF
          const nextMatches =
            i + db + 1 === beforeLines.length ||
            j + da + 1 === afterLines.length ||
            beforeLines[i + db + 1] === afterLines[j + da + 1];
          if (nextMatches || db + da <= 4) {
            bestCost = db + da;
            bestBefore = i + db;
            bestAfter = j + da;
            break;
          }
        }
      }
    }

    if (bestBefore !== -1) {
      while (i < bestBefore) {
        ops.push({ type: 'del', line: beforeLines[i++] });
        changedLines++;
      }
      while (j < bestAfter) {
        ops.push({ type: 'add', line: afterLines[j++] });
        changedLines++;
      }
    } else {
      while (i < beforeLines.length) {
        ops.push({ type: 'del', line: beforeLines[i++] });
        changedLines++;
      }
      while (j < afterLines.length) {
        ops.push({ type: 'add', line: afterLines[j++] });
        changedLines++;
      }
    }
  }

  // Group into unified hunks with 2 context lines
  const context = 2;
  const changedIndices: number[] = [];
  ops.forEach((op, idx) => {
    if (op.type !== 'eq') changedIndices.push(idx);
  });

  if (changedIndices.length === 0) {
    return { unifiedDiff: '', changedLines: 0 };
  }

  const hunks: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - context);
    const end = Math.min(ops.length - 1, idx + context);
    const prev = hunks[hunks.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = Math.max(prev.end, end);
    } else {
      hunks.push({ start, end });
    }
  }

  const safePath = sanitizeVirtualFilename(filename);
  const out: string[] = [`--- a/${safePath}`, `+++ b/${safePath}`];

  for (const hunk of hunks) {
    let oldStart = 1;
    let newStart = 1;
    for (let k = 0; k < hunk.start; k++) {
      if (ops[k].type !== 'add') oldStart++;
      if (ops[k].type !== 'del') newStart++;
    }
    let oldCount = 0;
    let newCount = 0;
    const body: string[] = [];
    for (let k = hunk.start; k <= hunk.end; k++) {
      const op = ops[k];
      if (op.type === 'eq') {
        oldCount++;
        newCount++;
        body.push(` ${op.line}`);
      } else if (op.type === 'del') {
        oldCount++;
        body.push(`-${op.line}`);
      } else {
        newCount++;
        body.push(`+${op.line}`);
      }
    }
    out.push(`@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`);
    out.push(...body);
  }

  return { unifiedDiff: out.join('\n') + '\n', changedLines };
}

function auditPythonOrContractFile(file: VirtualUploadedFile): {
  findings: DoctorFinding[];
  autoPatchedContent: string | null;
  patchSummary: string | null;
} {
  const findings: DoctorFinding[] = [];
  const text = file.content;

  if (/subprocess\.(run|Popen|call|check_output)\([^)]*shell\s*=\s*True/i.test(text)) {
    findings.push({
      id: 'SEC-PY-SHELL-TRUE',
      blockerRank: 2,
      category: 'kronos-script',
      severity: 'high',
      title: `Shell injection risk (shell=True) in ${file.filename}`,
      evidence: `${file.filename} invokes subprocess with shell=True`,
      recommendedFix:
        'Pass an argument list with shell=False to satisfy Codex 5 security review before shipping.',
      autoStageable: true,
    });
  }

  if (/0x0000000000000000/.test(text)) {
    findings.push({
      id: 'CONTRACT-ZERO-HASH',
      blockerRank: 7,
      category: 'kronos-script',
      severity: 'medium',
      title: `Zeroed 64-bit asset/script hash reference in ${file.filename}`,
      evidence: `${file.filename} references 0x0000000000000000`,
      recommendedFix:
        'Verify FNV1a/script-name hashing is populated before linking (Kronos rejects unhashed .gscc with error -2).',
      autoStageable: false,
    });
  }

  if (/\bzm_sat_scarab\b/i.test(text) && !/avoid|risk|hazard|broken|crash|fallback/i.test(text)) {
    findings.push({
      id: 'CONTRACT-SCARAB-HOST',
      blockerRank: 5,
      category: 'collision',
      severity: 'medium',
      title: `zm_sat_scarab host reference detected in ${file.filename}`,
      evidence: `${file.filename} references zm_sat_scarab without collision-tile guard note`,
      recommendedFix:
        'Prefer zm_sat_firefly for Survival host testing until native Havok collision tiles are validated.',
      autoStageable: false,
    });
  }

  if (
    /bw_poc_extraction_gate|point_of_contact|graywolf|ghosts/i.test(file.filename + '\n' + text.slice(0, 600))
  ) {
    findings.push({
      id: 'GATE-CODEX5-POC-CLEARANCE',
      blockerRank: 2,
      category: 'kronos-script',
      severity: 'info',
      title: `Point of Contact / Ghosts clearance boundary detected in ${file.filename}`,
      evidence: `${file.filename} touches Ghosts/Point of Contact extraction gate (6/8 live gate status).`,
      recommendedFix:
        'Keep all patches strictly inside existing Codex 5 GrayWolf clearance boundaries until full approval is recorded.',
      autoStageable: false,
    });
  }

  // --- Real BO7 Contract Auditor & Deterministic Patcher #1: bo7_ff_writer.py ---
  if (file.extension === '.py' && /bo7_ff_writer\.py$/i.test(file.filename)) {
    let patched = text;
    const appliedFixes: string[] = [];

    // Bug 1A: write() checks blob_size(tafa_ents) != len(blob) BEFORE updating TAFA 0x7337dacf via with_manifest_entry()
    const oldWriteCheck =
      '    if blob_size(tafa_ents) != len(blob):\n' +
      '        raise BadZone("blob %d bytes, TAFA says %d" % (len(blob), blob_size(tafa_ents)))\n' +
      '    tafa_ents = with_manifest_entry(tafa_ents, blob)     # 422: size + XXH3_64 checksum, stock form (needs xxhash when blob)';
    const newWriteCheck =
      '    has_tafa_blob = any(e == TAFA_BLOB for e, _d in tafa_ents)\n' +
      '    if bool(blob) != has_tafa_blob:\n' +
      '        raise BadZone("blob %d bytes, TAFA says %d" % (len(blob), blob_size(tafa_ents)))\n' +
      '    tafa_ents = with_manifest_entry(tafa_ents, blob)     # 422: size + XXH3_64 checksum, stock form (needs xxhash when blob)';

    if (patched.includes(oldWriteCheck)) {
      findings.push({
        id: 'BO7-FF-MANIFEST-REBUILD-BLOCKED',
        blockerRank: 1,
        category: 'kronos-script',
        severity: 'high',
        title: `bo7_ff_writer.py write() rejects changed-size FlatBuffers manifests before updating TAFA 0x7337dacf`,
        evidence:
          'write() checks `blob_size(tafa_ents) != len(blob)` before calling `with_manifest_entry(tafa_ents, blob)`, causing any rebuilt manifest from bw_bo7_manifest_codec.py with a different byte size to raise BadZone.',
        recommendedFix:
          'Validate presence parity (`bool(blob) == has_tafa_blob`) and update TAFA 0x7337dacf size + XXH3_64 checksum via with_manifest_entry() first.',
        autoStageable: true,
      });
      patched = patched.replace(oldWriteCheck, newWriteCheck);
      appliedFixes.push('recompute TAFA 0x7337dacf before size check');
    }

    // Bug 1B: rebuild() & repack CLI lack --manifest hook for rebuilt FlatBuffers asset lists
    const oldRebuild =
      'def rebuild(b, name, raw=None, oodle=None, fp_bytes=None, compress=None):\n' +
      '    """b = a zone file; -> new container bytes for zone `name` (its own raw, the .fp-patched raw, or `raw`)."""\n' +
      '    p = parse(b)\n' +
      '    if fp_bytes:\n' +
      '        raw0, hdr, ents, blob = patched(b, p, fp_bytes, oodle)\n' +
      '    else:\n' +
      '        raw0, hdr, ents, blob = None, bytes(b[:0xE0]), p["tafa"], p["blob"]\n' +
      '    if raw is None:\n' +
      '        raw = raw0 if raw0 is not None else raw_of(b, p, oodle)\n' +
      '    return write(raw, name, hdr, ents, p["signature"], blob, b[p["fs_at"]:p["fs_at"] + CHUNK],\n' +
      '                 compress=compress, oodle=oodle)';
    const newRebuild =
      'def rebuild(b, name, raw=None, oodle=None, fp_bytes=None, compress=None, blob=None):\n' +
      '    """b = a zone file; -> new container bytes for zone `name` (its own raw, the .fp-patched raw, or `raw`, with optional rebuilt manifest `blob`)."""\n' +
      '    p = parse(b)\n' +
      '    if fp_bytes:\n' +
      '        raw0, hdr, ents, base_blob = patched(b, p, fp_bytes, oodle)\n' +
      '    else:\n' +
      '        raw0, hdr, ents, base_blob = None, bytes(b[:0xE0]), p["tafa"], p["blob"]\n' +
      '    if raw is None:\n' +
      '        raw = raw0 if raw0 is not None else raw_of(b, p, oodle)\n' +
      '    use_blob = base_blob if blob is None else blob\n' +
      '    if blob is not None:\n' +
      '        manifest_assets = assets(raw, use_blob)\n' +
      '        if not manifest_assets["ends_exactly"]:\n' +
      '            raise BadZone("replacement manifest does not match raw stream length")\n' +
      '    return write(raw, name, hdr, ents, p["signature"], use_blob, b[p["fs_at"]:p["fs_at"] + CHUNK],\n' +
      '                 compress=compress, oodle=oodle)';

    if (patched.includes(oldRebuild)) {
      findings.push({
        id: 'BO7-FF-MANIFEST-CLI-HOOK',
        blockerRank: 3,
        category: 'kronos-script',
        severity: 'high',
        title: `bo7_ff_writer.py rebuild()/repack cannot accept a rebuilt FlatBuffers manifest (--manifest)`,
        evidence:
          'rebuild() and repack CLI accept --raw and --compress 6 (Kraken) but have no blob/--manifest parameter to wire bw_bo7_manifest_codec.py output into a single CLI repack.',
        recommendedFix:
          'Add optional `blob=None` to rebuild() and `--manifest` to repack CLI with fail-closed `assets(raw, blob)["ends_exactly"]` verification.',
        autoStageable: true,
      });
      patched = patched.replace(oldRebuild, newRebuild);
      appliedFixes.push('add rebuild(..., blob=None) + --manifest CLI hook');
    }

    const oldCliArg =
      '    a.add_argument("--raw", help="replacement raw zone (as bo7_ff_reader decompress writes it)")';
    const newCliArg =
      '    a.add_argument("--raw", help="replacement raw zone (as bo7_ff_reader decompress writes it)")\n' +
      '    a.add_argument("--manifest", help="replacement 0x7337dacf FlatBuffers manifest blob (from bw_bo7_manifest_codec.py)")';
    if (patched.includes(oldCliArg) && !patched.includes('"--manifest"')) {
      patched = patched.replace(oldCliArg, newCliArg);
    }

    // Bug 1C: Non-atomic write in repack CLI (Codex 5 rev-writer check wr-1)
    const oldRepackWrite =
      '    fp = open(o.patch, "rb").read() if o.patch else None\n' +
      '    raw = open(o.raw, "rb").read() if o.raw else None\n' +
      '    nb = rebuild(b, o.name, raw=raw, oodle=o.oodle, fp_bytes=fp,\n' +
      '                 compress=(int(o.compress) if o.compress else None))\n' +
      '    with open(o.out, "wb") as f:\n' +
      '        f.write(nb)';
    const newRepackWrite =
      '    fp = open(o.patch, "rb").read() if o.patch else None\n' +
      '    raw = open(o.raw, "rb").read() if o.raw else None\n' +
      '    manifest_blob = open(o.manifest, "rb").read() if o.manifest else None\n' +
      '    nb = rebuild(b, o.name, raw=raw, oodle=o.oodle, fp_bytes=fp,\n' +
      '                 compress=(int(o.compress) if o.compress else None), blob=manifest_blob)\n' +
      '    tmp_out = "%s.%d.tmp" % (o.out, os.getpid())\n' +
      '    try:\n' +
      '        with open(tmp_out, "wb") as f:\n' +
      '            f.write(nb)\n' +
      '        os.replace(tmp_out, o.out)\n' +
      '    except BaseException:\n' +
      '        if os.path.exists(tmp_out):\n' +
      '            os.unlink(tmp_out)\n' +
      '        raise';

    if (patched.includes(oldRepackWrite)) {
      findings.push({
        id: 'CODEX5-WRITER-NON-ATOMIC',
        blockerRank: 2,
        category: 'kronos-script',
        severity: 'medium',
        title: `bo7_ff_writer.py repack writes directly to target .ff instead of atomic tmp + os.replace()`,
        evidence:
          'Direct open(o.out, "wb") can leave a partial corrupted .ff on I/O failure (flagged by Codex 5 rev-writer check wr-1).',
        recommendedFix:
          'Write to a sibling `.tmp` file and atomically commit with `os.replace()` with cleanup on exception.',
        autoStageable: true,
      });
      patched = patched.replace(oldRepackWrite, newRepackWrite);
      appliedFixes.push('atomic tmp + os.replace output write');
    }

    if (patched !== text) {
      return {
        findings,
        autoPatchedContent: patched,
        patchSummary: `Fix bo7_ff_writer.py (${appliedFixes.join('; ')})`,
      };
    }
  }

  // --- Real BO7 Contract Auditor & Deterministic Patcher #2: bw_bo7_manifest_codec.py ---
  if (file.extension === '.py' && /bw_bo7_manifest_codec\.py$/i.test(file.filename)) {
    let patched = text;
    const appliedFixes: string[] = [];

    const oldParserHelpers =
      '    def u32(o: int) -> int:\n' +
      '        return struct.unpack_from("<I", blob, o)[0]\n' +
      '\n' +
      '    def table_fields(t: int) -> List[int]:\n' +
      '        vt = t - struct.unpack_from("<i", blob, t)[0]\n' +
      '        vsize = struct.unpack_from("<H", blob, vt)[0]\n' +
      '        n = max(0, (vsize - 4) // 2)\n' +
      '        return [struct.unpack_from("<H", blob, vt + 4 + 2 * k)[0] for k in range(n)]\n' +
      '\n' +
      '    root = u32(0)\n' +
      '    roffs = table_fields(root)\n' +
      '    if not roffs or not roffs[0]:\n' +
      '        raise ValueError("Manifest root table missing field 0 (record vector)")\n' +
      '\n' +
      '    root_f1 = u32(root + roffs[1]) if len(roffs) > 1 and roffs[1] else 0\n' +
      '    root_f3 = u32(root + roffs[3]) if len(roffs) > 3 and roffs[3] else 0\n' +
      '    root_f4 = u32(root + roffs[4]) if len(roffs) > 4 and roffs[4] else 0\n' +
      '\n' +
      '    vec = root + roffs[0] + u32(root + roffs[0])\n' +
      '    count = u32(vec)\n' +
      '    records: List[ManifestRecord] = []\n' +
      '    for i in range(count):\n' +
      '        t = vec + 4 + 4 * i + u32(vec + 4 + 4 * i)\n' +
      '        fo = table_fields(t)\n' +
      '        aid = struct.unpack_from("<Q", blob, t + fo[0])[0] if len(fo) > 0 and fo[0] else 0\n' +
      '        th = u32(t + fo[1]) if len(fo) > 1 and fo[1] else 0\n' +
      '        sz = u32(t + fo[2]) if len(fo) > 2 and fo[2] else 0\n' +
      '        f3 = blob[t + fo[3]] if len(fo) > 3 and fo[3] else 0\n' +
      '        f5 = u32(t + fo[5]) if len(fo) > 5 and fo[5] else 0\n' +
      '        records.append(ManifestRecord(aid, th, sz, f3, f5))';

    const newParserHelpers =
      '    nbytes = len(blob)\n' +
      '\n' +
      '    def check_span(o: int, size: int, label: str) -> None:\n' +
      '        if o < 0 or size < 0 or o + size > nbytes:\n' +
      '            raise ValueError(f"Manifest {label} out of bounds: offset={o}, size={size}, blob={nbytes}")\n' +
      '\n' +
      '    def u32(o: int) -> int:\n' +
      '        check_span(o, 4, "u32")\n' +
      '        return struct.unpack_from("<I", blob, o)[0]\n' +
      '\n' +
      '    def u64(o: int) -> int:\n' +
      '        check_span(o, 8, "u64")\n' +
      '        return struct.unpack_from("<Q", blob, o)[0]\n' +
      '\n' +
      '    def table_fields(t: int) -> List[int]:\n' +
      '        check_span(t, 4, "table soffset")\n' +
      '        vt = t - struct.unpack_from("<i", blob, t)[0]\n' +
      '        check_span(vt, 4, "vtable header")\n' +
      '        vsize = struct.unpack_from("<H", blob, vt)[0]\n' +
      '        if vsize < 4 or (vsize % 2) != 0:\n' +
      '            raise ValueError(f"Manifest vtable size invalid: {vsize}")\n' +
      '        check_span(vt, vsize, "vtable")\n' +
      '        n = (vsize - 4) // 2\n' +
      '        return [struct.unpack_from("<H", blob, vt + 4 + 2 * k)[0] for k in range(n)]\n' +
      '\n' +
      '    root = u32(0)\n' +
      '    roffs = table_fields(root)\n' +
      '    if not roffs or not roffs[0]:\n' +
      '        raise ValueError("Manifest root table missing field 0 (record vector)")\n' +
      '\n' +
      '    root_f1 = u32(root + roffs[1]) if len(roffs) > 1 and roffs[1] else 0\n' +
      '    root_f3 = u32(root + roffs[3]) if len(roffs) > 3 and roffs[3] else 0\n' +
      '    root_f4 = u32(root + roffs[4]) if len(roffs) > 4 and roffs[4] else 0\n' +
      '\n' +
      '    vec = root + roffs[0] + u32(root + roffs[0])\n' +
      '    count = u32(vec)\n' +
      '    max_possible = (nbytes - (vec + 4)) // 4\n' +
      '    if count > max_possible:\n' +
      '        raise ValueError(f"Manifest record count {count} exceeds vector bounds ({max_possible})")\n' +
      '    records: List[ManifestRecord] = []\n' +
      '    for i in range(count):\n' +
      '        slot = vec + 4 + 4 * i\n' +
      '        t = slot + u32(slot)\n' +
      '        fo = table_fields(t)\n' +
      '        aid = u64(t + fo[0]) if len(fo) > 0 and fo[0] else 0\n' +
      '        th = u32(t + fo[1]) if len(fo) > 1 and fo[1] else 0\n' +
      '        sz = u32(t + fo[2]) if len(fo) > 2 and fo[2] else 0\n' +
      '        if len(fo) > 3 and fo[3]:\n' +
      '            check_span(t + fo[3], 1, "record f3")\n' +
      '            f3 = blob[t + fo[3]]\n' +
      '        else:\n' +
      '            f3 = 0\n' +
      '        f5 = u32(t + fo[5]) if len(fo) > 5 and fo[5] else 0\n' +
      '        records.append(ManifestRecord(aid, th, sz, f3, f5))';

    if (patched.includes(oldParserHelpers)) {
      findings.push({
        id: 'CODEX5-MANIFEST-OOB-BOUNDS',
        blockerRank: 2,
        category: 'kronos-script',
        severity: 'high',
        title: `bw_bo7_manifest_codec.py parse_manifest_full() lacks bounds checks (negative-offset & count DoS risk)`,
        evidence:
          'Corrupt FlatBuffers soffset or oversized vector count can cause negative Python byte indexing on `blob[t + fo[3]]` or unbounded allocation loops.',
        recommendedFix:
          'Enforce explicit `check_span(offset, size)` bounds checks on root, vtable, vector count, and every record field before unpacking.',
        autoStageable: true,
      });
      patched = patched.replace(oldParserHelpers, newParserHelpers);
      appliedFixes.push('strict FlatBuffers bounds & count-DoS guards');
    }

    const oldBuildValidation =
      '    for r in records:\n' +
      '        if type(r.f3_flag) is not int or r.f3_flag not in (0, 1):\n' +
      '            raise ValueError(f"ManifestRecord.f3_flag must be 0 or 1, got {r.f3_flag!r}")';
    const newBuildValidation =
      '    for name, val in (("root_f3", root_f3), ("root_f4", root_f4)):\n' +
      '        if type(val) is not int or not (0 <= val <= 0xFFFFFFFF):\n' +
      '            raise ValueError(f"{name} must be u32 int, got {val!r}")\n' +
      '    for r in records:\n' +
      '        if type(r.asset_id) is not int or not (0 <= r.asset_id <= 0xFFFFFFFFFFFFFFFF):\n' +
      '            raise ValueError(f"ManifestRecord.asset_id must be u64 int, got {r.asset_id!r}")\n' +
      '        if type(r.type_hash) is not int or not (0 <= r.type_hash <= 0xFFFFFFFF):\n' +
      '            raise ValueError(f"ManifestRecord.type_hash must be u32 int, got {r.type_hash!r}")\n' +
      '        if type(r.payload_size) is not int or not (0 <= r.payload_size <= 0xFFFFFFFF):\n' +
      '            raise ValueError(f"ManifestRecord.payload_size must be u32 int, got {r.payload_size!r}")\n' +
      '        if type(r.f3_flag) is not int or r.f3_flag not in (0, 1):\n' +
      '            raise ValueError(f"ManifestRecord.f3_flag must be 0 or 1, got {r.f3_flag!r}")\n' +
      '        if type(r.f5_val) is not int or not (0 <= r.f5_val <= 0xFFFFFFFF):\n' +
      '            raise ValueError(f"ManifestRecord.f5_val must be u32 int, got {r.f5_val!r}")';

    if (patched.includes(oldBuildValidation)) {
      findings.push({
        id: 'CODEX5-MANIFEST-INT-RANGE',
        blockerRank: 1,
        category: 'kronos-script',
        severity: 'medium',
        title: `bw_bo7_manifest_codec.py build_manifest_blob() does not validate u64/u32 integer types or ranges`,
        evidence:
          'asset_id, type_hash, payload_size, f5_val, root_f3, and root_f4 are not checked for exact int (non-bool) unsigned range bounds prior to struct.pack.',
        recommendedFix:
          'Validate strict u64/u32 integer bounds before packing and expose verify_manifest_against_raw(blob, raw).',
        autoStageable: true,
      });
      patched = patched.replace(oldBuildValidation, newBuildValidation);
      appliedFixes.push('strict u64/u32 range validation');
    }

    if (patched !== text) {
      return {
        findings,
        autoPatchedContent: patched,
        patchSummary: `Harden bw_bo7_manifest_codec.py for Codex 5 clearance (${appliedFixes.join('; ')})`,
      };
    }
  }

  // --- Real BO7 Contract Auditor & Deterministic Patcher #3: bw_cast_contract_validator.py ---
  if (file.extension === '.py' && /bw_cast_contract_validator\.py$/i.test(file.filename)) {
    let patched = text;
    const appliedFixes: string[] = [];

    // Bug 3A & 3B: Flat buffer OOM error storm + verts == 0 index range bypass
    const oldRecompute =
      '    verts = 0\n' +
      '    bounds_min: Optional[List[float]] = None\n' +
      '    bounds_max: Optional[List[float]] = None\n' +
      '    for i, p in enumerate(positions):\n' +
      '        if not (isinstance(p, (list, tuple)) and len(p) == 3\n' +
      '                and all(isinstance(c, (int, float)) and not isinstance(c, bool)\n' +
      '                        and math.isfinite(float(c)) for c in p)):\n' +
      '            errors.append(f"{label}: position[{i}] is not a finite [x, y, z] triple")\n' +
      '            continue\n' +
      '        verts += 1\n' +
      '        xyz = [float(c) for c in p]\n' +
      '        if bounds_min is None:\n' +
      '            bounds_min, bounds_max = list(xyz), list(xyz)\n' +
      '        else:\n' +
      '            for a in range(3):\n' +
      '                bounds_min[a] = min(bounds_min[a], xyz[a])   # type: ignore[index]\n' +
      '                bounds_max[a] = max(bounds_max[a], xyz[a])   # type: ignore[index]\n' +
      '    # positions may be a flat [x,y,z,x,y,z,...] buffer in some readers; reject loudly\n' +
      '    if positions and isinstance(positions[0], (int, float)):\n' +
      '        errors.append(f"{label}: positions is a flat buffer, expected grouped [x, y, z] triples")\n' +
      '        verts = 0\n' +
      '    faces = 0\n' +
      '    if len(indices) % 3 != 0:\n' +
      '        errors.append(f"{label}: index count {len(indices)} is not a multiple of 3")\n' +
      '    else:\n' +
      '        faces = len(indices) // 3\n' +
      '        bad = [i for i in indices if not _is_int(i) or i < 0 or (verts and i >= verts)]';

    const newRecompute =
      '    verts = 0\n' +
      '    bounds_min: Optional[List[float]] = None\n' +
      '    bounds_max: Optional[List[float]] = None\n' +
      '    # positions may be a flat [x,y,z,x,y,z,...] buffer in some readers; reject loudly before per-element scan\n' +
      '    if positions and isinstance(positions[0], (int, float)) and not isinstance(positions[0], bool):\n' +
      '        errors.append(f"{label}: positions is a flat buffer, expected grouped [x, y, z] triples")\n' +
      '    else:\n' +
      '        for i, p in enumerate(positions):\n' +
      '            if not (isinstance(p, (list, tuple)) and len(p) == 3\n' +
      '                    and all(isinstance(c, (int, float)) and not isinstance(c, bool)\n' +
      '                            and math.isfinite(float(c)) for c in p)):\n' +
      '                errors.append(f"{label}: position[{i}] is not a finite [x, y, z] triple")\n' +
      '                continue\n' +
      '            verts += 1\n' +
      '            xyz = [float(c) for c in p]\n' +
      '            if bounds_min is None:\n' +
      '                bounds_min, bounds_max = list(xyz), list(xyz)\n' +
      '            else:\n' +
      '                for a in range(3):\n' +
      '                    bounds_min[a] = min(bounds_min[a], xyz[a])   # type: ignore[index]\n' +
      '                    bounds_max[a] = max(bounds_max[a], xyz[a])   # type: ignore[index]\n' +
      '    faces = 0\n' +
      '    if len(indices) % 3 != 0:\n' +
      '        errors.append(f"{label}: index count {len(indices)} is not a multiple of 3")\n' +
      '    else:\n' +
      '        bad = [i for i in indices if not _is_int(i) or i < 0 or i >= verts]\n' +
      '        faces = 0 if verts == 0 else len(indices) // 3';

    if (patched.includes(oldRecompute)) {
      findings.push({
        id: 'CAST-V2-INDEX-AND-FLATBUF-BUG',
        blockerRank: 5,
        category: 'collision',
        severity: 'high',
        title: `bw_cast_contract_validator.py skips upper-bound index check when verts==0 and floods errors on flat position buffers`,
        evidence:
          'Line `(verts and i >= verts)` silently bypasses index range checks when verts==0 (still reporting faces > 0), and flat position buffers emit one error per float before the flat-buffer check executes.',
        recommendedFix:
          'Detect flat position buffers before iterating and enforce unconditional `i >= verts` with `faces = 0` when `verts == 0`.',
        autoStageable: true,
      });
      patched = patched.replace(oldRecompute, newRecompute);
      appliedFixes.push('fix verts==0 index bypass & flat-buffer error storm');
    }

    // Bug 3C: Duplicate mesh names silently dropped from recomputed totals
    const oldIndexFn =
      '    def index(meshes: Sequence[Any], side: str) -> Dict[str, Dict[str, Any]]:\n' +
      '        out: Dict[str, Dict[str, Any]] = {}\n' +
      '        for m in meshes:\n' +
      '            r = recompute_mesh_geometry(m if isinstance(m, dict) else {})\n' +
      '            errors.extend(r["errors"])\n' +
      '            nm = r["name"]\n' +
      '            if not isinstance(nm, str) or not nm:\n' +
      '                errors.append(f"{side}: mesh without a name cannot be paired")\n' +
      '                continue\n' +
      '            if nm in out:\n' +
      '                errors.append(f"{side}: duplicate mesh name {nm!r}")\n' +
      '            out[nm] = r\n' +
      '        return out\n' +
      '\n' +
      '    src = index(source_meshes, "source")\n' +
      '    dst = index(output_meshes, "output")';

    const newIndexFn =
      '    def index(meshes: Sequence[Any], side: str) -> tuple[Dict[str, Dict[str, Any]], List[Dict[str, Any]]]:\n' +
      '        out: Dict[str, Dict[str, Any]] = {}\n' +
      '        all_recs: List[Dict[str, Any]] = []\n' +
      '        for m in meshes:\n' +
      '            r = recompute_mesh_geometry(m if isinstance(m, dict) else {})\n' +
      '            errors.extend(r["errors"])\n' +
      '            all_recs.append(r)\n' +
      '            nm = r["name"]\n' +
      '            if not isinstance(nm, str) or not nm:\n' +
      '                errors.append(f"{side}: mesh without a name cannot be paired")\n' +
      '                continue\n' +
      '            if nm in out:\n' +
      '                errors.append(f"{side}: duplicate mesh name {nm!r}")\n' +
      '            else:\n' +
      '                out[nm] = r\n' +
      '        return out, all_recs\n' +
      '\n' +
      '    src, src_all = index(source_meshes, "source")\n' +
      '    dst, dst_all = index(output_meshes, "output")';

    const oldTolReturn =
      '    tol = float(bounds_tolerance)\n' +
      '    for nm in sorted(set(src) & set(dst)):';
    const newTolReturn =
      '    if not isinstance(bounds_tolerance, (int, float)) or isinstance(bounds_tolerance, bool) or not math.isfinite(float(bounds_tolerance)) or float(bounds_tolerance) < 0:\n' +
      '        errors.append("bounds_tolerance must be a finite non-negative number")\n' +
      '        tol = 0.0\n' +
      '    else:\n' +
      '        tol = float(bounds_tolerance)\n' +
      '    for nm in sorted(set(src) & set(dst)):';

    const oldRecompTotals =
      '    return {"ok": len(errors) == 0, "validator": VALIDATOR_ID, "errors": errors,\n' +
      '            "recomputed": {"source": _totals(src.values()),\n' +
      '                           "output": _totals(dst.values())},\n' +
      '            "checked_meshes": len(dst)}';
    const newRecompTotals =
      '    return {"ok": len(errors) == 0, "validator": VALIDATOR_ID, "errors": errors,\n' +
      '            "recomputed": {"source": _totals(src_all),\n' +
      '                           "output": _totals(dst_all)},\n' +
      '            "checked_meshes": len(dst_all)}';

    const oldManifestTol =
      '    tol = manifest.get("bounds_tolerance", 0.0)\n' +
      '    if not isinstance(tol, (int, float)) or isinstance(tol, bool) or float(tol) < 0:\n' +
      '        errors.append("bounds_tolerance must be a non-negative number")\n' +
      '        tol = 0.0';
    const newManifestTol =
      '    tol = manifest.get("bounds_tolerance", 0.0)\n' +
      '    if not isinstance(tol, (int, float)) or isinstance(tol, bool) or not math.isfinite(float(tol)) or float(tol) < 0:\n' +
      '        errors.append("bounds_tolerance must be a finite non-negative number")\n' +
      '        tol = 0.0';

    if (patched.includes(oldManifestTol) || patched.includes(oldIndexFn)) {
      findings.push({
        id: 'CAST-V2-NAN-TOLERANCE-BYPASS',
        blockerRank: 5,
        category: 'collision',
        severity: 'high',
        title: `bw_cast_contract_validator.py allows NaN/Inf bounds_tolerance (silently disabling AABB checks) and drops duplicate mesh totals`,
        evidence:
          'In Python `float("nan") < 0` and `abs(a - b) > float("nan")` are both False, so NaN bounds_tolerance fails open without error; duplicate mesh names overwrite `out[nm]` before `_totals()`.',
        recommendedFix:
          'Require `math.isfinite(float(tol))` in both validators and compute `_totals()` across all supplied mesh records.',
        autoStageable: true,
      });
      if (patched.includes(oldIndexFn)) {
        patched = patched.replace(oldIndexFn, newIndexFn);
      }
      if (patched.includes(oldTolReturn)) {
        patched = patched.replace(oldTolReturn, newTolReturn);
      }
      if (patched.includes(oldRecompTotals)) {
        patched = patched.replace(oldRecompTotals, newRecompTotals);
      }
      if (patched.includes(oldManifestTol)) {
        patched = patched.replace(oldManifestTol, newManifestTol);
      }
      appliedFixes.push('block NaN/Inf bounds_tolerance fail-open & preserve duplicate mesh totals');
    }

    if (patched !== text) {
      return {
        findings,
        autoPatchedContent: patched,
        patchSummary: `Harden bw_cast_contract_validator.py (${appliedFixes.join('; ')})`,
      };
    }
  }

  if (/Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients)["']/i.test(text)) {
    const fixed = text.replace(
      /Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients)["']\s*,\s*["'](\d+)["']\s*\)/g,
      'Engine.ExecNow("set $1 $2", 0)',
    );
    if (fixed !== text) {
      return {
        findings,
        autoPatchedContent: fixed,
        patchSummary: `Replace latched integer Dvar.SetDvarString call in ${file.filename}`,
      };
    }
  }

  if (file.extension === '.py' && /shell\s*=\s*True/.test(text)) {
    const fixed = text.replace(/shell\s*=\s*True/g, 'shell=False');
    if (fixed !== text) {
      return {
        findings,
        autoPatchedContent: fixed,
        patchSummary: `Harden subprocess invocation to shell=False in ${file.filename} for Codex 5 clearance`,
      };
    }
  }

  return { findings, autoPatchedContent: null, patchSummary: null };
}

export function analyzeUploadedBundle(params: {
  filename: string;
  content: string;
}): UploadAnalysisResult {
  const { wasMultiFileBundle, files } = splitUploadedBundle(params.filename, params.content);

  const crashLogs: Array<{ source: string; content: string }> = [];
  const kronosModFiles: ModFileInput[] = [];
  let scrPartsDumpText: string | undefined;
  let techsetsManifestCsv: string | undefined;
  let mustafarZone: { zoneContent: string; crashLogText?: string } | undefined;

  const extraContractFindings: DoctorFinding[] = [];
  const filePatches: FilePatchArtifact[] = [];
  const reviewers = new Set<string>(['Anti']);

  for (const file of files) {
    if (file.detectedDomain === 'crash-log') {
      crashLogs.push({ source: file.filename, content: file.content });
      reviewers.add('Kilo');
    } else if (file.detectedDomain === 'bo7-navmesh-dump') {
      scrPartsDumpText = file.content;
      reviewers.add('Muse');
    } else if (file.detectedDomain === 'bo7-techsets-csv') {
      techsetsManifestCsv = file.content;
      reviewers.add('Muse');
    } else if (file.detectedDomain === 'kronos-script') {
      kronosModFiles.push({ relativePath: file.filename, content: file.content });
      const fixedLua = file.content.replace(
        /Dvar\.SetDvarString\(\s*["'](party_maxplayers|sv_maxclients|com_maxclients)["']\s*,\s*["'](\d+)["']\s*\)/g,
        'Engine.ExecNow("set $1 $2", 0)',
      );
      if (fixedLua !== file.content) {
        const diff = buildUnifiedDiff(file.filename, file.content, fixedLua);
        filePatches.push({
          filename: file.filename,
          summary:
            'Replace early Dvar.SetDvarString on latched integer dvars with Engine.ExecNow("set ...", 0)',
          unifiedDiff: diff.unifiedDiff,
          changedLines: diff.changedLines,
        });
      }
      reviewers.add('Muse');
    } else if (file.detectedDomain === 'bo3-zone') {
      mustafarZone = { zoneContent: file.content };
      // Auto-deduplicate duplicate .zone lines
      const seen = new Set<string>();
      const dedupedLines: string[] = [];
      for (const line of file.content.replace(/\r\n/g, '\n').split('\n')) {
        const key = line.trim();
        if (!key || key.startsWith('//') || !seen.has(key)) {
          if (key && !key.startsWith('//')) seen.add(key);
          dedupedLines.push(line);
        }
      }
      const deduped = dedupedLines.join('\n');
      if (deduped !== file.content.replace(/\r\n/g, '\n')) {
        const diff = buildUnifiedDiff(file.filename, file.content, deduped);
        filePatches.push({
          filename: file.filename,
          summary: 'Deduplicate repeated BO3 .zone declarations to recover asset pool headroom',
          unifiedDiff: diff.unifiedDiff,
          changedLines: diff.changedLines,
        });
      }
      reviewers.add('Kilo');
    } else {
      const pyAudit = auditPythonOrContractFile(file);
      extraContractFindings.push(...pyAudit.findings);
      if (pyAudit.autoPatchedContent && pyAudit.patchSummary) {
        const diff = buildUnifiedDiff(file.filename, file.content, pyAudit.autoPatchedContent);
        filePatches.push({
          filename: file.filename,
          summary: pyAudit.patchSummary,
          unifiedDiff: diff.unifiedDiff,
          changedLines: diff.changedLines,
        });
      }
      if (/nav|collision|ff_writer|manifest/i.test(file.filename)) {
        reviewers.add('Muse');
      }
      if (/poc|gate|security|clear/i.test(file.filename)) {
        reviewers.add('Codex 5');
      }
    }
  }

  const doctorReport = runBlockerDoctor({
    crashLogs,
    scrPartsDumpText,
    techsetsManifestCsv,
    kronosModFiles,
    mustafarZone,
  });

  const allFindings = [...doctorReport.findings, ...extraContractFindings];
  const combinedUnifiedDiff = filePatches
    .map((p) => p.unifiedDiff.replace(/\n+$/, ''))
    .join('\n\n');

  const summary = `Analyzed ${files.length} file${files.length === 1 ? '' : 's'} (${wasMultiFileBundle ? 'multi-file bundle split' : 'single file'}): ${allFindings.length} finding(s), ${filePatches.length} deterministic unified patch(es) ready for ${Array.from(reviewers).join(', ')}.`;

  return {
    sourceFilename: sanitizeVirtualFilename(params.filename),
    wasMultiFileBundle,
    files: files.map((f) => ({
      filename: f.filename,
      extension: f.extension,
      lineCount: f.lineCount,
      byteLength: f.byteLength,
      detectedDomain: f.detectedDomain,
      preview: f.content.slice(0, 220),
    })),
    doctorReport,
    extraContractFindings,
    allFindings,
    filePatches,
    combinedUnifiedDiff,
    recommendedReviewers: Array.from(reviewers),
    summary,
  };
}
