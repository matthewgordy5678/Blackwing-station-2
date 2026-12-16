#!/usr/bin/env python3
"""
Blackwing Station 2 — Secure 8-Variable Local Infrastructure & Nexus Env Helper
===============================================================================
- Verifies all 8 required environment variables without exposing secret values:
    1. ALLOW_PAID_FALLBACK           (must be "false" — $0 additional spend)
    2. BLACKWING_API_BASE_URL        (local PC default: http://127.0.0.1:8770)
    3. BLACKWING_API_TOKEN           (scoped via tools/bw_nexus_admin.py)
    4. NEXUS_API_BASE_URL            (local PC default: http://127.0.0.1:8790)
    5. NEXUS_AUTH_TOKEN              (scoped via tools/bw_nexus_admin.py)
    6. BLACKWING_TOOL_BRIDGE_URL     (local PC default: http://127.0.0.1:8791)
    7. BLACKWING_TOOL_BRIDGE_TOKEN   (scoped via tools/bw_nexus_admin.py)
    8. COMMAND_CENTER_WRITE_TOKEN    (scoped via tools/bw_nexus_admin.py)
- Probes Blackwing API, Nexus Bridge, and Tool Bridge safely across /api/health,
  /api/v1/health, and /health while blocking cloud metadata hosts.
- Preserves genuine Codex 5 / Codex 7 security clearance gating on Rev 75
  Tailscale Funnel (port 8791).
- NEVER prints, logs, generates, or exports secret tokens/keys.
"""

from __future__ import annotations

import argparse
import json
import os
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


REQUIRED_EIGHT_ENV_SPECS: Tuple[Dict[str, Any], ...] = (
    {
        "name": "ALLOW_PAID_FALLBACK",
        "secret": False,
        "required_value": "false",
        "service": "spending_lock",
        "purpose": "Enforces $0 additional spending policy (must stay false).",
    },
    {
        "name": "BLACKWING_API_BASE_URL",
        "secret": False,
        "default_local_url": "http://127.0.0.1:8770",
        "service": "blackwing_api",
        "purpose": "Local Blackwing Station 2 API base URL.",
    },
    {
        "name": "BLACKWING_API_TOKEN",
        "secret": True,
        "service": "blackwing_api",
        "purpose": "Scoped Bearer token for Blackwing API (issued via tools/bw_nexus_admin.py).",
    },
    {
        "name": "NEXUS_API_BASE_URL",
        "secret": False,
        "default_local_url": "http://127.0.0.1:8790",
        "service": "nexus_bridge",
        "purpose": "Local Nexus Coordination Bridge base URL.",
    },
    {
        "name": "NEXUS_AUTH_TOKEN",
        "secret": True,
        "aliases": ["NEXUS_API_TOKEN"],
        "service": "nexus_bridge",
        "purpose": "Scoped Bearer token for authenticated Nexus agent exchange.",
    },
    {
        "name": "BLACKWING_TOOL_BRIDGE_URL",
        "secret": False,
        "default_local_url": "http://127.0.0.1:8791",
        "service": "tool_bridge",
        "purpose": "Local Tool Bridge / Rev 75 endpoint (local-only until codex_5/codex_7 ACCEPT).",
    },
    {
        "name": "BLACKWING_TOOL_BRIDGE_TOKEN",
        "secret": True,
        "service": "tool_bridge",
        "purpose": "Scoped Bearer token for Tool Bridge / Rev 75 diagnostics.",
    },
    {
        "name": "COMMAND_CENTER_WRITE_TOKEN",
        "secret": True,
        "service": "command_center",
        "purpose": "Scoped Bearer token protecting Station 2 write and evidence-transfer routes.",
    },
)

SAFE_ENV_KEYS = [
    "BLACKWING_API_BASE_URL",
    "NEXUS_API_BASE_URL",
    "BLACKWING_TOOL_BRIDGE_URL",
    "BLACKWING_INSTALL_DIR",
    "ALLOW_PAID_FALLBACK",
]

SECRET_ENV_KEYS = [
    "BLACKWING_API_TOKEN",
    "NEXUS_AUTH_TOKEN",
    "NEXUS_API_TOKEN",
    "COMMAND_CENTER_WRITE_TOKEN",
    "BLACKWING_TOOL_BRIDGE_TOKEN",
    "GEMINI_API_KEY",
]

SCOPED_ADMIN_TOKENS = [
    "BLACKWING_API_TOKEN",
    "NEXUS_AUTH_TOKEN",
    "COMMAND_CENTER_WRITE_TOKEN",
    "BLACKWING_TOOL_BRIDGE_TOKEN",
]

VERIFIED_LOCAL_DEFAULTS = {
    "ALLOW_PAID_FALLBACK": "false",
    "BLACKWING_API_BASE_URL": "http://127.0.0.1:8770",
    "NEXUS_API_BASE_URL": "http://127.0.0.1:8790",
    "BLACKWING_TOOL_BRIDGE_URL": "http://127.0.0.1:8791",
}

HEALTH_PROBE_PATHS = ("/api/health", "/api/v1/health", "/health")


def _is_blocked_metadata_host(hostname: str) -> bool:
    lower = hostname.lower()
    if lower in ("metadata.google.internal", "metadata.goog", "0.0.0.0", "::1"):
        return True
    if lower.startswith("169.254."):
        return True
    return False


def parse_dotenv_file(env_path: Path) -> Dict[str, str]:
    values: Dict[str, str] = {}
    if not env_path.exists():
        return values
    for raw_line in env_path.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        values[k.strip()] = v.strip().strip('"').strip("'")
    return values


def write_safe_local_template(template_path: Path) -> Path:
    """Write a secret-free .env.local.template with verified 127.0.0.1 ports and ALLOW_PAID_FALLBACK=false."""
    lines: List[str] = [
        "# Blackwing Station 2 — Safe Local Server-Side Template (All 8 Required Variables, Zero Secrets)",
        "# Issue the 4 scoped tokens at your PC terminal via: python tools/bw_nexus_admin.py",
        "# Remote phone-to-PC Tailscale Funnel (8791) remains local-only until codex_5/codex_7 ACCEPT.",
        f'ALLOW_PAID_FALLBACK={VERIFIED_LOCAL_DEFAULTS["ALLOW_PAID_FALLBACK"]}',
        f'BLACKWING_API_BASE_URL={VERIFIED_LOCAL_DEFAULTS["BLACKWING_API_BASE_URL"]}',
        f'NEXUS_API_BASE_URL={VERIFIED_LOCAL_DEFAULTS["NEXUS_API_BASE_URL"]}',
        f'BLACKWING_TOOL_BRIDGE_URL={VERIFIED_LOCAL_DEFAULTS["BLACKWING_TOOL_BRIDGE_URL"]}',
        "",
        "# Scoped tokens — leave blank in templates and phone UI; populate server-side via tools/bw_nexus_admin.py",
        "BLACKWING_API_TOKEN=",
        "NEXUS_AUTH_TOKEN=",
        "COMMAND_CENTER_WRITE_TOKEN=",
        "BLACKWING_TOOL_BRIDGE_TOKEN=",
        "GEMINI_API_KEY=",
    ]
    template_path.parent.mkdir(parents=True, exist_ok=True)
    template_path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return template_path


def probe_http_endpoint(url: str, timeout_s: float = 2.0) -> Dict[str, Any]:
    clean = url.strip().rstrip("/")
    if not clean:
        return {"configured": False, "reachable": False, "status_code": None, "detail": "Not configured"}
    parsed = urllib.parse.urlparse(clean)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return {"configured": True, "reachable": False, "status_code": None, "detail": "Invalid URL scheme"}
    if _is_blocked_metadata_host(parsed.hostname):
        return {"configured": True, "reachable": False, "status_code": None, "detail": "Blocked host"}

    last_err = "Unreachable"
    for suffix in HEALTH_PROBE_PATHS:
        try:
            req = urllib.request.Request(f"{clean}{suffix}", headers={"Accept": "application/json"})
            with urllib.request.urlopen(req, timeout=timeout_s) as resp:
                return {
                    "configured": True,
                    "reachable": 200 <= resp.status < 400,
                    "status_code": resp.status,
                    "probe_path": suffix,
                    "detail": f"HTTP {resp.status} OK ({suffix})",
                }
        except urllib.error.HTTPError as exc:
            if exc.code in (401, 403):
                return {
                    "configured": True,
                    "reachable": True,
                    "status_code": exc.code,
                    "probe_path": suffix,
                    "detail": f"Server listening (HTTP {exc.code} auth required on {suffix})",
                }
            if exc.code == 404:
                last_err = f"Server listening (HTTP 404 on {suffix})"
                continue
            last_err = f"HTTP {exc.code}"
        except Exception as exc:
            last_err = str(exc)[:140]
            break

    return {
        "configured": True,
        "reachable": last_err.startswith("Server listening"),
        "status_code": 404 if last_err.startswith("Server listening") else None,
        "detail": last_err,
    }


def evaluate_required_eight_env_vars(merged: Dict[str, str]) -> Dict[str, Any]:
    """Validate all 8 required Station 2 environment variables with strict secret redaction."""
    checklist: List[Dict[str, Any]] = []
    missing_vars: List[str] = []
    invalid_vars: List[str] = []

    for spec in REQUIRED_EIGHT_ENV_SPECS:
        name = spec["name"]
        raw_val = merged.get(name, "").strip()
        if not raw_val and spec.get("aliases"):
            for alias in spec["aliases"]:
                if merged.get(alias, "").strip():
                    raw_val = merged[alias].strip()
                    break

        if name == "ALLOW_PAID_FALLBACK":
            # Explicitly check value; empty defaults safely to disabled, "true" is a violation
            normalized = raw_val.lower() if raw_val else "false"
            configured = bool(raw_val)
            valid = normalized == "false"
            if not configured:
                missing_vars.append(name)
            if not valid:
                invalid_vars.append(f"{name} must be 'false' ($0 additional spending lock)")
            checklist.append(
                {
                    "name": name,
                    "secret": False,
                    "service": spec["service"],
                    "configured": configured,
                    "valid": valid,
                    "display_value": normalized,
                }
            )
            continue

        configured = bool(raw_val)
        valid = configured
        if not configured:
            missing_vars.append(name)
        elif not spec["secret"]:
            parsed = urllib.parse.urlparse(raw_val)
            valid = bool(
                parsed.scheme in ("http", "https")
                and parsed.hostname
                and not _is_blocked_metadata_host(parsed.hostname)
            )
            if not valid:
                invalid_vars.append(f"{name} has invalid or blocked URL")

        checklist.append(
            {
                "name": name,
                "secret": bool(spec["secret"]),
                "service": spec["service"],
                "configured": configured,
                "valid": valid,
                "display_value": "[REDACTED]" if (spec["secret"] and configured) else ("" if spec["secret"] else raw_val),
            }
        )

    configured_count = sum(1 for item in checklist if item["configured"] and item["valid"])
    return {
        "total_required": len(REQUIRED_EIGHT_ENV_SPECS),
        "configured_count": configured_count,
        "all_eight_configured": configured_count == len(REQUIRED_EIGHT_ENV_SPECS) and not invalid_vars,
        "missing_vars": missing_vars,
        "invalid_vars": invalid_vars,
        "variables": checklist,
    }


def build_sanitized_connectivity_report(
    env_file: Optional[Path] = None,
    probe_live: bool = False,
    rev75_cleared: bool = False,
) -> Dict[str, Any]:
    merged: Dict[str, str] = {}
    if env_file:
        merged.update(parse_dotenv_file(env_file))
    for k in SAFE_ENV_KEYS + SECRET_ENV_KEYS:
        if os.environ.get(k):
            merged[k] = os.environ[k]

    paid_fallback_raw = merged.get("ALLOW_PAID_FALLBACK", "false").strip().lower()
    paid_fallback_disabled = paid_fallback_raw != "true"

    required_eight = evaluate_required_eight_env_vars(merged)

    nexus_token_present = bool(merged.get("NEXUS_AUTH_TOKEN") or merged.get("NEXUS_API_TOKEN"))
    tool_bridge_token_present = bool(merged.get("BLACKWING_TOOL_BRIDGE_TOKEN"))
    api_token_present = bool(merged.get("BLACKWING_API_TOKEN"))
    write_token_present = bool(merged.get("COMMAND_CENTER_WRITE_TOKEN"))

    endpoints = {
        "blackwing_api": {
            "env_var": "BLACKWING_API_BASE_URL",
            "default_local_url": VERIFIED_LOCAL_DEFAULTS["BLACKWING_API_BASE_URL"],
            "url": merged.get("BLACKWING_API_BASE_URL", ""),
            "token_env_var": "BLACKWING_API_TOKEN",
            "token_configured": api_token_present,
        },
        "nexus_bridge": {
            "env_var": "NEXUS_API_BASE_URL",
            "default_local_url": VERIFIED_LOCAL_DEFAULTS["NEXUS_API_BASE_URL"],
            "url": merged.get("NEXUS_API_BASE_URL", ""),
            "token_env_var": "NEXUS_AUTH_TOKEN",
            "token_configured": nexus_token_present,
        },
        "tool_bridge": {
            "env_var": "BLACKWING_TOOL_BRIDGE_URL",
            "default_local_url": VERIFIED_LOCAL_DEFAULTS["BLACKWING_TOOL_BRIDGE_URL"],
            "url": merged.get("BLACKWING_TOOL_BRIDGE_URL", ""),
            "token_env_var": "BLACKWING_TOOL_BRIDGE_TOKEN",
            "token_configured": tool_bridge_token_present,
        },
    }

    if probe_live:
        for ep in endpoints.values():
            ep["probe"] = probe_http_endpoint(str(ep["url"]))
    else:
        for ep in endpoints.values():
            ep["probe"] = {
                "configured": bool(ep["url"]),
                "reachable": False,
                "status_code": None,
                "detail": "Passive check (pass --probe to test live HTTP)",
            }

    scoped_tokens_configured = sum(
        1
        for flag in (api_token_present, nexus_token_present, write_token_present, tool_bridge_token_present)
        if flag
    )

    return {
        "ok": paid_fallback_disabled and len(required_eight["invalid_vars"]) == 0,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "secrets_redacted": True,
        "required_env_summary": required_eight,
        "safety_locks": {
            "allow_paid_fallback_disabled": paid_fallback_disabled,
            "remote_write_token_configured": write_token_present,
            "scoped_tokens_configured": scoped_tokens_configured,
            "scoped_tokens_total": len(SCOPED_ADMIN_TOKENS),
            "token_issuer_tool": "tools/bw_nexus_admin.py",
            "self_issued_tokens_prohibited": True,
            "gemini_free_key_configured": bool(merged.get("GEMINI_API_KEY")),
            "duplicate_server_created": False,
        },
        "rev75_funnel_gate": {
            "tailscale_funnel_port": 8791,
            "local_only_until_codex_accept": not rev75_cleared,
            "rev75_cleared": rev75_cleared,
            "required_approvals": ["codex_5", "codex_7"],
            "fallback_mode": "offline-and-google-drive-sync",
        },
        "install_dir": merged.get("BLACKWING_INSTALL_DIR", r"C:\BO7 Kronos"),
        "endpoints": endpoints,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Blackwing Station 2 Safe 8-Var Connectivity & Env Verifier")
    parser.add_argument("--env-file", default=".env", help="Path to local .env file")
    parser.add_argument("--probe", action="store_true", help="Probe live HTTP endpoints")
    parser.add_argument(
        "--require-all-8",
        action="store_true",
        help="Return nonzero exit code unless all 8 required environment variables are validly configured",
    )
    parser.add_argument(
        "--write-template",
        default="",
        help="Optional path to write a secret-free .env.local.template with verified 127.0.0.1 defaults",
    )
    args = parser.parse_args()

    if args.write_template:
        written = write_safe_local_template(Path(args.write_template))
        report = build_sanitized_connectivity_report(written, probe_live=args.probe)
        report["template_written"] = str(written)
    else:
        report = build_sanitized_connectivity_report(Path(args.env_file), probe_live=args.probe)
    print(json.dumps(report, indent=2))
    if not report["ok"]:
        return 1
    if args.require_all_8 and not report["required_env_summary"]["all_eight_configured"]:
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
