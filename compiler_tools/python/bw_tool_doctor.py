#!/usr/bin/env python3
"""
Blackwing Station 2 — Upgraded Tool Doctor & AST Indirect Rule 001 Analyzer
===========================================================================
Upgrades Rule 001 detection far beyond same-line regex matching:
  - Full Python AST taint & alias tracker detecting indirect writes, reassigned
    variables, aliases, `os.path.join`, `Path(...) / ...`, f-strings, `.format()`,
    `%` formatting, `open(..., "w"/"wb"/"a"/"r+")`, `write_bytes`/`write_text`,
    `shutil.copy/copy2/copyfile/move`, `os.replace/rename/remove/unlink`.
  - Multi-line variable/alias path-construction detection for Lua, PowerShell,
    Batch, JavaScript, and TypeScript tools.
  - Strict honesty discipline: NEVER confuses zero detected static errors with
    verified tool functionality (`static_rule001_clean` != `functional_verified`).
    Static-clean tools stay YELLOW (`STATIC_CLEAN_UNVERIFIED`) until real
    functional test suites / live runtime runs succeed.
"""

from __future__ import annotations

import argparse
import ast
import hashlib
import json
import re
import shutil
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Set, Tuple

TOOL_EXTENSIONS = {".py", ".lua", ".gsc", ".ps1", ".js", ".ts", ".bat"}
UNQUOTED_KRONOS_RE = re.compile(r'(?<!["\'])C:\\BO7 Kronos\\[^\s"\']+')
HARDCODED_SCARAB_RE = re.compile(r'\bzm_sat_scarab\b', re.IGNORECASE)

STOCK_BINARY_RE = re.compile(
    r'(?:^|[\\/_\s"\'])(?:mp_|zm_|cp_|common_|core_|en_|cod25|zone[\\/])[^\s"\']*\.(?:ff|fp|exe|dll)\b|\.(?:ff|fp|exe|dll)\b',
    re.IGNORECASE,
)
STOCK_DIR_HINT_RE = re.compile(
    r'(?:cod25|bo7\s*kronos[\\/](?:cod25|zone)|call\s+of\s+duty[\\/]|steamapps[\\/]common[\\/])',
    re.IGNORECASE,
)
WRITE_MODES = {"w", "wb", "w+", "wb+", "a", "ab", "a+", "r+", "rb+", "x", "xb"}


@dataclass
class Rule001Finding:
    line: int
    kind: str
    detail: str


@dataclass
class ToolAuditRecord:
    tool_id: str
    filename: str
    relative_path: str
    extension: str
    sha256: str
    size_bytes: int
    status: str  # GREEN | YELLOW | RED | GRAY
    static_rule001_clean: bool
    functional_runtime_verified: bool
    verification_label: str  # "STATIC_CLEAN_UNVERIFIED" | "RULE_001_VIOLATION" | "SYNTAX_ERROR" | "ARCHIVED_DUPLICATE"
    duplicate_of: Optional[str] = None
    issues: List[str] = field(default_factory=list)
    rule001_findings: List[Dict[str, Any]] = field(default_factory=list)
    checks_passed: List[str] = field(default_factory=list)
    recommended_action: str = "requires_functional_and_runtime_verification"


def _sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _string_looks_like_stock_target(val: str) -> bool:
    return bool(STOCK_BINARY_RE.search(val) or STOCK_DIR_HINT_RE.search(val))


def _expr_resolve_taint(node: ast.AST, tainted_vars: Dict[str, str], string_vars: Dict[str, str]) -> Optional[str]:
    """Return taint reason if AST expression evaluates to or references a stock binary/directory."""
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        if _string_looks_like_stock_target(node.value):
            return f"stock literal {node.value!r}"
        return None

    if isinstance(node, ast.Name):
        if node.id in tainted_vars:
            return f"tainted variable '{node.id}' ({tainted_vars[node.id]})"
        return None

    if isinstance(node, ast.JoinedStr):
        parts: List[str] = []
        for val in node.values:
            if isinstance(val, ast.Constant) and isinstance(val.value, str):
                parts.append(val.value)
            elif isinstance(val, ast.FormattedValue):
                reason = _expr_resolve_taint(val.value, tainted_vars, string_vars)
                if reason:
                    return f"f-string containing {reason}"
                if isinstance(val.value, ast.Name) and val.value.id in string_vars:
                    parts.append(string_vars[val.value.id])
        joined = "".join(parts)
        if _string_looks_like_stock_target(joined):
            return f"constructed f-string {joined!r}"
        return None

    if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Add, ast.Div, ast.Mod)):
        left_reason = _expr_resolve_taint(node.left, tainted_vars, string_vars)
        right_reason = _expr_resolve_taint(node.right, tainted_vars, string_vars)
        if left_reason or right_reason:
            return left_reason or right_reason
        # Check combined literal concatenation (e.g., "zm_factory" + ".ff" or Path(d) / "mp_map.ff")
        l_str = _extract_const_str(node.left, string_vars)
        r_str = _extract_const_str(node.right, string_vars)
        combined = f"{l_str}/{r_str}" if isinstance(node.op, ast.Div) else f"{l_str}{r_str}"
        if _string_looks_like_stock_target(combined):
            return f"constructed path {combined!r}"
        return None

    if isinstance(node, ast.Call):
        func_name = _call_name(node.func)
        if func_name in {"Path", "PurePath", "PureWindowsPath", "os.path.join", "path.join", "join", "str", "os.path.abspath", "os.path.normpath", "resolve"}:
            arg_strs: List[str] = []
            for arg in node.args:
                r = _expr_resolve_taint(arg, tainted_vars, string_vars)
                if r:
                    return f"{func_name}({r})"
                arg_strs.append(_extract_const_str(arg, string_vars))
            joined = "/".join(s for s in arg_strs if s)
            if _string_looks_like_stock_target(joined):
                return f"{func_name} constructed {joined!r}"
        if isinstance(node.func, ast.Attribute) and node.func.attr in {"format", "with_suffix", "with_name", "joinpath"}:
            base_r = _expr_resolve_taint(node.func.value, tainted_vars, string_vars)
            if base_r:
                return f".{node.func.attr} on {base_r}"
            base_s = _extract_const_str(node.func.value, string_vars)
            arg_s = "".join(_extract_const_str(a, string_vars) for a in node.args)
            if _string_looks_like_stock_target(base_s + arg_s):
                return f".{node.func.attr} constructed {(base_s + arg_s)!r}"
            for a in node.args:
                ar = _expr_resolve_taint(a, tainted_vars, string_vars)
                if ar:
                    return f".{node.func.attr}({ar})"
    return None


def _extract_const_str(node: ast.AST, string_vars: Dict[str, str]) -> str:
    if isinstance(node, ast.Constant) and isinstance(node.value, str):
        return node.value
    if isinstance(node, ast.Name) and node.id in string_vars:
        return string_vars[node.id]
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):
        return _extract_const_str(node.left, string_vars) + _extract_const_str(node.right, string_vars)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Div):
        return _extract_const_str(node.left, string_vars) + "/" + _extract_const_str(node.right, string_vars)
    return ""


def _call_name(func: ast.AST) -> str:
    if isinstance(func, ast.Name):
        return func.id
    if isinstance(func, ast.Attribute):
        prefix = _call_name(func.value)
        return f"{prefix}.{func.attr}" if prefix else func.attr
    return ""


def detect_rule001_indirect_writes_python(source_text: str) -> Tuple[List[Rule001Finding], Optional[str]]:
    """
    AST-based Rule 001 taint tracker for Python files.
    Catches indirect writes via variables, aliases, path joins, f-strings, Path methods,
    shutil copies/moves, and os.replace/rename/remove/unlink.
    """
    try:
        tree = ast.parse(source_text)
    except SyntaxError as exc:
        return [], f"Python SyntaxError on line {exc.lineno}: {exc.msg}"

    findings: List[Rule001Finding] = []
    tainted_vars: Dict[str, str] = {}
    string_vars: Dict[str, str] = {}
    write_func_aliases: Set[str] = {
        "open",
        "shutil.copy",
        "shutil.copy2",
        "shutil.copyfile",
        "shutil.move",
        "os.replace",
        "os.rename",
        "os.remove",
        "os.unlink",
    }
    alias_map: Dict[str, str] = {}

    def walk_block(stmts: List[ast.stmt]) -> None:
        for stmt in stmts:
            # Track assignments & aliases
            if isinstance(stmt, ast.Assign):
                val = stmt.value
                # Check if assigning a write function alias (e.g. writer = open, cp = shutil.copy2)
                rhs_call_name = _call_name(val)
                taint = _expr_resolve_taint(val, tainted_vars, string_vars)
                const_s = _extract_const_str(val, string_vars)
                for target in stmt.targets:
                    if isinstance(target, ast.Name):
                        if rhs_call_name in write_func_aliases:
                            alias_map[target.id] = rhs_call_name
                        if taint:
                            tainted_vars[target.id] = taint
                        if const_s:
                            string_vars[target.id] = const_s
                check_expr_calls(val, stmt.lineno)
            elif isinstance(stmt, ast.AnnAssign) and stmt.value is not None:
                taint = _expr_resolve_taint(stmt.value, tainted_vars, string_vars)
                const_s = _extract_const_str(stmt.value, string_vars)
                if isinstance(stmt.target, ast.Name):
                    if taint:
                        tainted_vars[stmt.target.id] = taint
                    if const_s:
                        string_vars[stmt.target.id] = const_s
                check_expr_calls(stmt.value, stmt.lineno)
            elif isinstance(stmt, ast.With):
                for item in stmt.items:
                    check_expr_calls(item.context_expr, stmt.lineno)
                walk_block(stmt.body)
            elif isinstance(stmt, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
                walk_block(stmt.body)
            elif isinstance(stmt, (ast.If, ast.For, ast.AsyncFor, ast.While)):
                walk_block(stmt.body)
                walk_block(stmt.orelse)
            elif isinstance(stmt, ast.Try):
                walk_block(stmt.body)
                for h in stmt.handlers:
                    walk_block(h.body)
                walk_block(stmt.orelse)
                walk_block(stmt.finalbody)
            elif isinstance(stmt, ast.Expr):
                check_expr_calls(stmt.value, stmt.lineno)
            elif isinstance(stmt, ast.Return) and stmt.value is not None:
                check_expr_calls(stmt.value, stmt.lineno)

    def check_expr_calls(expr: ast.AST, lineno: int) -> None:
        for node in ast.walk(expr):
            if not isinstance(node, ast.Call):
                continue
            raw_name = _call_name(node.func)
            resolved_name = alias_map.get(raw_name, raw_name)
            line = getattr(node, "lineno", lineno)

            # 1. open(path, mode) or aliased open()
            if resolved_name in {"open", "io.open"} and node.args:
                mode_str = "r"
                if len(node.args) >= 2 and isinstance(node.args[1], ast.Constant) and isinstance(node.args[1].value, str):
                    mode_str = node.args[1].value
                for kw in node.keywords:
                    if kw.arg == "mode" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                        mode_str = kw.value.value
                if any(m in mode_str for m in ("w", "a", "+", "x")) or mode_str in WRITE_MODES:
                    taint = _expr_resolve_taint(node.args[0], tainted_vars, string_vars)
                    if taint:
                        findings.append(
                            Rule001Finding(
                                line=line,
                                kind="indirect_stock_write_open",
                                detail=f"Rule 001 violation: {resolved_name} with write mode {mode_str!r} targets {taint}",
                            )
                        )

            # 2. Path.open(mode=...) / Path.write_bytes / Path.write_text / Path.unlink / Path.replace / Path.rename
            if isinstance(node.func, ast.Attribute):
                attr = node.func.attr
                if attr in {"write_bytes", "write_text", "unlink", "replace", "rename"}:
                    taint = _expr_resolve_taint(node.func.value, tainted_vars, string_vars)
                    if not taint and node.args:
                        taint = _expr_resolve_taint(node.args[0], tainted_vars, string_vars)
                    if taint:
                        findings.append(
                            Rule001Finding(
                                line=line,
                                kind=f"indirect_path_{attr}",
                                detail=f"Rule 001 violation: .{attr}() modifies {taint}",
                            )
                        )
                elif attr == "open":
                    mode_str = "r"
                    if node.args and isinstance(node.args[0], ast.Constant) and isinstance(node.args[0].value, str):
                        mode_str = node.args[0].value
                    for kw in node.keywords:
                        if kw.arg == "mode" and isinstance(kw.value, ast.Constant) and isinstance(kw.value.value, str):
                            mode_str = kw.value.value
                    if any(m in mode_str for m in ("w", "a", "+", "x")):
                        taint = _expr_resolve_taint(node.func.value, tainted_vars, string_vars)
                        if taint:
                            findings.append(
                                Rule001Finding(
                                    line=line,
                                    kind="indirect_path_open_write",
                                    detail=f"Rule 001 violation: Path.open({mode_str!r}) writes to {taint}",
                                )
                            )

            # 3. shutil.copy/copy2/copyfile/move, os.replace/rename/remove/unlink
            if resolved_name in {"shutil.copy", "shutil.copy2", "shutil.copyfile", "shutil.move", "os.replace", "os.rename"}:
                if len(node.args) >= 2:
                    dst_taint = _expr_resolve_taint(node.args[1], tainted_vars, string_vars)
                    if dst_taint:
                        findings.append(
                            Rule001Finding(
                                line=line,
                                kind="indirect_stock_overwrite",
                                detail=f"Rule 001 violation: {resolved_name}() destination targets {dst_taint}",
                            )
                        )
            elif resolved_name in {"os.remove", "os.unlink"} and node.args:
                taint = _expr_resolve_taint(node.args[0], tainted_vars, string_vars)
                if taint:
                    findings.append(
                        Rule001Finding(
                            line=line,
                            kind="indirect_stock_delete",
                            detail=f"Rule 001 violation: {resolved_name}() deletes {taint}",
                        )
                    )

    walk_block(tree.body)
    return findings, None


def detect_rule001_multiline_non_python(source_text: str) -> List[Rule001Finding]:
    """Multi-line variable & alias Rule 001 taint detector for Lua, PowerShell, Batch, JS, and TS."""
    findings: List[Rule001Finding] = []
    tainted_vars: Dict[str, str] = {}

    assign_re = re.compile(r'^\s*(?:local\s+|const\s+|let\s+|var\s+|set\s+|\$)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+)$', re.IGNORECASE)
    write_sink_re = re.compile(
        r'\b(?:io\.open|fs\.writeFile|writeFileSync|Copy-Item|Move-Item|Set-Content|Out-File|copy\s+/y|move\s+/y|del\s+/f|rm\s+-f)\b',
        re.IGNORECASE,
    )

    for line_no, raw_line in enumerate(source_text.splitlines(), start=1):
        line = raw_line.strip()
        if not line or line.startswith(("--", "//", "#", "REM ", "::")):
            continue

        m = assign_re.match(line)
        if m:
            var_name, rhs = m.group(1), m.group(2)
            if _string_looks_like_stock_target(rhs):
                tainted_vars[var_name] = f"line {line_no} literal"
            else:
                for tv in list(tainted_vars.keys()):
                    if re.search(rf'\b{re.escape(tv)}\b', rhs):
                        tainted_vars[var_name] = f"alias of {tv} (line {line_no})"
                        break

        if write_sink_re.search(line):
            is_write = not re.search(r'io\.open\([^,]+,\s*["\']rb?["\']\)', line)
            if not is_write:
                continue
            if _string_looks_like_stock_target(line):
                findings.append(
                    Rule001Finding(
                        line=line_no,
                        kind="direct_stock_write",
                        detail="Rule 001 violation: direct write to stock binary/directory path.",
                    )
                )
            else:
                for tv, origin in tainted_vars.items():
                    if re.search(rf'\b{re.escape(tv)}\b', line):
                        findings.append(
                            Rule001Finding(
                                line=line_no,
                                kind="indirect_var_stock_write",
                                detail=f"Rule 001 violation: indirect write using tainted variable '{tv}' ({origin}).",
                            )
                        )
                        break

    return findings


def audit_tools_directory(
    root_dir: Path,
    archive_duplicates: bool = False,
) -> Dict[str, Any]:
    """Audit all tools under root_dir using AST + multi-line Rule 001 detection."""
    root = Path(root_dir).resolve()
    if not root.exists():
        return {
            "ok": False,
            "root_dir": str(root),
            "error": f"Directory not found: {root}",
            "summary": {"GREEN": 0, "YELLOW": 0, "RED": 0, "GRAY": 0, "total": 0},
            "tools": [],
            "archived_copies": [],
        }

    records: List[ToolAuditRecord] = []
    seen_hashes: Dict[str, str] = {}
    archived_copies: List[Dict[str, str]] = []
    skip_dirs = {"node_modules", ".git", "dist", "__pycache__", "_archived_duplicates"}

    all_files: List[Path] = []
    for path in sorted(root.rglob("*")):
        if any(part in skip_dirs for part in path.parts):
            continue
        if path.is_file() and path.suffix.lower() in TOOL_EXTENSIONS:
            all_files.append(path)

    archive_stamp = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")

    for idx, file_path in enumerate(all_files, start=1):
        rel = str(file_path.relative_to(root)).replace("\\", "/")
        raw = file_path.read_bytes()
        digest = _sha256_bytes(raw)
        text = raw.decode("utf-8", errors="replace")
        issues: List[str] = []
        passed: List[str] = []
        duplicate_of: Optional[str] = None
        r001_findings: List[Rule001Finding] = []
        syntax_failed = False

        if digest in seen_hashes:
            duplicate_of = seen_hashes[digest]
            issues.append(f"Exact duplicate of {duplicate_of} (archive candidate; never deleted).")
            if archive_duplicates:
                archive_dest = root / "_archived_duplicates" / archive_stamp / rel
                archive_dest.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(file_path, archive_dest)
                archived_copies.append({"source": rel, "archive_copy": str(archive_dest.relative_to(root))})
        else:
            seen_hashes[digest] = rel

        if file_path.suffix.lower() == ".py":
            r001_findings, syntax_err = detect_rule001_indirect_writes_python(text)
            if syntax_err:
                syntax_failed = True
                issues.append(syntax_err)
            else:
                passed.append("Python AST syntax valid")
        else:
            passed.append(f"Readable {file_path.suffix.lower()} tool file")
            r001_findings = detect_rule001_multiline_non_python(text)

        if UNQUOTED_KRONOS_RE.search(text):
            issues.append("Unquoted C:\\BO7 Kronos path detected (quote path to survive spaces).")
        else:
            passed.append("No unquoted C:\\BO7 Kronos path issues")

        if HARDCODED_SCARAB_RE.search(text):
            issues.append("Hardcoded zm_sat_scarab host-map reference detected (parameterize for universal maps).")

        for f in r001_findings:
            issues.append(f"Line {f.line}: {f.detail}")

        static_rule001_clean = len(r001_findings) == 0 and not syntax_failed

        # CRITICAL HONESTY RULE: Zero static errors NEVER equals verified tool functionality!
        if duplicate_of:
            status = "GRAY"
            verification_label = "ARCHIVED_DUPLICATE"
            recommended_action = "archive_duplicate_keep_backup"
        elif syntax_failed:
            status = "RED"
            verification_label = "SYNTAX_ERROR"
            recommended_action = "repair_syntax_before_use"
        elif r001_findings:
            status = "RED"
            verification_label = "RULE_001_VIOLATION"
            recommended_action = "block_and_fix_indirect_stock_write"
        else:
            status = "YELLOW"
            verification_label = "STATIC_CLEAN_UNVERIFIED"
            recommended_action = (
                "fix_minor_path_or_hostmap_warnings_then_run_functional_tests"
                if issues
                else "static_clean_only_run_functional_and_live_tests"
            )

        records.append(
            ToolAuditRecord(
                tool_id=f"tool-{idx:03d}-{digest[:8]}",
                filename=file_path.name,
                relative_path=rel,
                extension=file_path.suffix.lower(),
                sha256=digest,
                size_bytes=len(raw),
                status=status,
                static_rule001_clean=static_rule001_clean,
                functional_runtime_verified=False,
                verification_label=verification_label,
                duplicate_of=duplicate_of,
                issues=issues,
                rule001_findings=[asdict(f) for f in r001_findings],
                checks_passed=passed,
                recommended_action=recommended_action,
            )
        )

    counts = {"GREEN": 0, "YELLOW": 0, "RED": 0, "GRAY": 0}
    for r in records:
        counts[r.status] = counts.get(r.status, 0) + 1

    return {
        "ok": True,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "root_dir": str(root),
        "rule_001_enforced": True,
        "ast_indirect_write_detection": True,
        "honesty_rule": (
            "Zero detected static errors ONLY proves static_rule001_clean=True (YELLOW / STATIC_CLEAN_UNVERIFIED). "
            "It NEVER proves functional tool verification (GREEN requires real executed test & runtime verification)."
        ),
        "summary": {**counts, "total": len(records)},
        "archived_copies": archived_copies,
        "tools": [asdict(r) for r in records],
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blackwing Station 2 Tool Doctor (AST Rule 001 Analyzer)")
    parser.add_argument("--root", default=".", help="Directory of tools to audit")
    parser.add_argument("--archive-duplicates", action="store_true")
    parser.add_argument("--out", default="", help="Optional JSON output file")
    args = parser.parse_args()

    report = audit_tools_directory(Path(args.root), archive_duplicates=args.archive_duplicates)
    rendered = json.dumps(report, indent=2)
    if args.out:
        out_path = Path(args.out)
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(rendered, encoding="utf-8")
    else:
        print(rendered)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
