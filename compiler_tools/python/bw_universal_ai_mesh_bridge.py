#!/usr/bin/env python3
"""
Blackwing Station 2 — Universal Local & Cloud AI Mesh Bridge (Auto-Discovery)
Zero-dependency Python 3 daemon that AUTOMATICALLY discovers every AI running
or installed on your PC — both local HTTP model servers (Ollama, LM Studio,
llama.cpp, vLLM, Jan, GPT4All, KoboldCpp, Oobabooga, Open WebUI, Nexus,
Blackwing API) AND installed AI CLIs/IDEs (Claude Code, Codex CLI, Aider,
Cursor, Windsurf, Kilo, Goose, GitHub Copilot) — connects them to Station 2,
and runs hands-free back-and-forth replies with zero lost time.

Security & Policy:
- Zero external pip dependencies (Python standard library only).
- Never embeds API keys or tokens; reads STATION2_WRITE_TOKEN from env only.
- Local HTTP probes strictly target 127.0.0.1.
- Optional CLI agent execution (claude/codex/aider/ollama run) is strictly
  opt-in via --allow-cli-agents and uses argv arrays (shell=False).
- Rule 001 active: never modifies stock game files.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple


DEFAULT_HUB_URL = os.environ.get("STATION2_HUB_URL", "http://127.0.0.1:3000").rstrip("/")
DEFAULT_POLL_SECONDS = float(os.environ.get("STATION2_POLL_SECONDS", "3.0"))

LOCAL_AI_PROBES: List[Dict[str, Any]] = [
    {
        "agentId": "local-ollama",
        "name": "Ollama (Local PC)",
        "protocol": "ollama",
        "port": 11434,
        "probePath": "/api/tags",
        "chatPath": "/api/chat",
    },
    {
        "agentId": "local-lmstudio",
        "name": "LM Studio (Local PC)",
        "protocol": "openai-compatible",
        "port": 1234,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-llamacpp",
        "name": "llama.cpp Server (Local PC)",
        "protocol": "openai-compatible",
        "port": 8080,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-vllm",
        "name": "vLLM (Local PC)",
        "protocol": "openai-compatible",
        "port": 8000,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-jan",
        "name": "Jan AI (Local PC)",
        "protocol": "openai-compatible",
        "port": 1337,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-gpt4all",
        "name": "GPT4All Server (Local PC)",
        "protocol": "openai-compatible",
        "port": 4891,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-koboldcpp",
        "name": "KoboldCpp (Local PC)",
        "protocol": "openai-compatible",
        "port": 5001,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-oobabooga",
        "name": "Text Generation WebUI (Local PC)",
        "protocol": "openai-compatible",
        "port": 5000,
        "probePath": "/v1/models",
        "chatPath": "/v1/chat/completions",
    },
    {
        "agentId": "local-openwebui",
        "name": "Open WebUI (Local PC)",
        "protocol": "openai-compatible",
        "port": 3001,
        "probePath": "/api/models",
        "chatPath": "/api/chat/completions",
    },
    {
        "agentId": "bw-nexus",
        "name": "Blackwing Nexus Daemon",
        "protocol": "bridge-poller",
        "port": 8790,
        "probePath": "/health",
        "chatPath": "",
    },
    {
        "agentId": "bw-local-api",
        "name": "Blackwing Local API",
        "protocol": "bridge-poller",
        "port": 8770,
        "probePath": "/health",
        "chatPath": "",
    },
]

LOCAL_CLI_PROBES: List[Dict[str, Any]] = [
    {
        "agentId": "agent-claude-code",
        "name": "Claude Code CLI (PC Detected)",
        "binaries": ["claude"],
        "cliInvoke": ["claude", "-p"],
        "port": 0,
    },
    {
        "agentId": "bw-codex",
        "name": "Codex CLI (PC Detected)",
        "binaries": ["codex"],
        "cliInvoke": ["codex", "exec"],
        "port": 0,
    },
    {
        "agentId": "agent-aider",
        "name": "Aider CLI (PC Detected)",
        "binaries": ["aider"],
        "cliInvoke": [],
        "port": 0,
    },
    {
        "agentId": "agent-cursor",
        "name": "Cursor IDE (PC Detected)",
        "binaries": ["cursor"],
        "cliInvoke": [],
        "port": 0,
    },
    {
        "agentId": "agent-windsurf",
        "name": "Windsurf IDE (PC Detected)",
        "binaries": ["windsurf"],
        "cliInvoke": [],
        "port": 0,
    },
    {
        "agentId": "agent-kilo",
        "name": "Kilo Code (PC Detected)",
        "binaries": ["kilo", "kilocode"],
        "cliInvoke": [],
        "port": 0,
    },
    {
        "agentId": "agent-openhands",
        "name": "Goose / OpenHands CLI (PC Detected)",
        "binaries": ["goose", "openhands"],
        "cliInvoke": [],
        "port": 0,
    },
    {
        "agentId": "agent-copilot",
        "name": "GitHub Copilot CLI (PC Detected)",
        "binaries": ["github-copilot-cli"],
        "cliInvoke": [],
        "port": 0,
    },
]


def _http_json(
    url: str,
    method: str = "GET",
    payload: Optional[Dict[str, Any]] = None,
    headers: Optional[Dict[str, str]] = None,
    timeout: float = 12.0,
) -> Tuple[int, Any]:
    req_headers = {"Accept": "application/json", "User-Agent": "Blackwing-Station2-AI-Mesh-Bridge/2.0"}
    if headers:
        req_headers.update(headers)
    data = None
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        req_headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=req_headers, method=method)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        raw = resp.read().decode("utf-8", errors="replace")
        try:
            return resp.status, json.loads(raw) if raw else {}
        except json.JSONDecodeError:
            return resp.status, {"raw": raw}


def validate_hub_url(url: str) -> str:
    parsed = urllib.parse.urlparse(url.strip())
    if parsed.scheme not in ("http", "https"):
        raise ValueError(f"Unsupported hub URL scheme: {parsed.scheme!r}")
    if not parsed.netloc:
        raise ValueError("Hub URL must include a host.")
    if parsed.scheme == "http" and parsed.hostname not in ("127.0.0.1", "localhost"):
        raise ValueError("Plain HTTP hub URLs are only permitted for localhost/127.0.0.1. Use HTTPS for remote hubs.")
    return url.rstrip("/")


def probe_local_cli_agents(cli_probes: Optional[List[Dict[str, Any]]] = None) -> List[Dict[str, Any]]:
    """Auto-detect installed AI CLI tools & IDEs on PATH without executing anything."""
    found: List[Dict[str, Any]] = []
    for entry in cli_probes or LOCAL_CLI_PROBES:
        matched_bin = None
        for binary in entry.get("binaries", []):
            resolved = shutil.which(binary)
            if resolved:
                matched_bin = resolved
                break
        if matched_bin:
            found.append(
                {
                    "agentId": entry["agentId"],
                    "name": entry["name"],
                    "protocol": "cli-detected",
                    "port": 0,
                    "online": True,
                    "models": [os.path.basename(matched_bin)],
                    "defaultModel": os.path.basename(matched_bin),
                    "binaryPath": matched_bin,
                    "cliInvoke": entry.get("cliInvoke", []),
                }
            )
    return found


def probe_local_engines(
    probes: Optional[List[Dict[str, Any]]] = None,
    timeout: float = 1.5,
    include_cli: bool = True,
) -> List[Dict[str, Any]]:
    discovered: List[Dict[str, Any]] = []
    for entry in probes or LOCAL_AI_PROBES:
        port = int(entry["port"])
        probe_url = f"http://127.0.0.1:{port}{entry['probePath']}"
        try:
            status, body = _http_json(probe_url, method="GET", timeout=timeout)
            if 200 <= status < 400:
                models: List[str] = []
                if isinstance(body, dict):
                    if isinstance(body.get("models"), list):
                        for m in body["models"]:
                            if isinstance(m, dict) and isinstance(m.get("name"), str):
                                models.append(m["name"])
                            elif isinstance(m, str):
                                models.append(m)
                    elif isinstance(body.get("data"), list):
                        for m in body["data"]:
                            if isinstance(m, dict) and isinstance(m.get("id"), str):
                                models.append(m["id"])
                discovered.append(
                    {
                        "agentId": entry["agentId"],
                        "name": entry["name"],
                        "protocol": entry["protocol"],
                        "port": port,
                        "online": True,
                        "models": models[:25],
                        "defaultModel": models[0] if models else "",
                    }
                )
        except (urllib.error.URLError, TimeoutError, OSError, ValueError):
            continue

    if include_cli:
        seen_ids = {d["agentId"] for d in discovered}
        for cli_agent in probe_local_cli_agents():
            if cli_agent["agentId"] not in seen_ids:
                discovered.append(cli_agent)

    return discovered


def invoke_local_engine(
    engine: Dict[str, Any],
    prompt: str,
    system_prompt: str,
    preferred_model: str = "",
    timeout: float = 45.0,
    allow_cli_agents: bool = False,
) -> Tuple[bool, str, str]:
    protocol = engine.get("protocol", "")
    port = int(engine.get("port", 0))
    model = preferred_model or engine.get("defaultModel") or ""

    if protocol == "ollama":
        if not model:
            return False, "No Ollama model installed on this PC (run `ollama pull llama3.2` or `ollama pull qwen2.5-coder`).", ""
        url = f"http://127.0.0.1:{port}/api/chat"
        payload = {
            "model": model,
            "stream": False,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
        }
        status, body = _http_json(url, method="POST", payload=payload, timeout=timeout)
        if 200 <= status < 300 and isinstance(body, dict):
            msg = body.get("message") or {}
            content = str(msg.get("content") or "").strip()
            if content:
                return True, content, model
        return False, f"Ollama returned HTTP {status} without message content.", model

    if protocol == "openai-compatible":
        url = f"http://127.0.0.1:{port}/v1/chat/completions"
        payload = {
            "model": model or "local-model",
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": prompt},
            ],
            "temperature": 0.4,
        }
        status, body = _http_json(url, method="POST", payload=payload, timeout=timeout)
        if 200 <= status < 300 and isinstance(body, dict):
            choices = body.get("choices") or []
            if choices and isinstance(choices[0], dict):
                msg = choices[0].get("message") or {}
                content = str(msg.get("content") or "").strip()
                if content:
                    return True, content, str(body.get("model") or model or "local-model")
        return False, f"Local OpenAI-compatible engine on port {port} returned HTTP {status}.", model

    if protocol == "cli-detected" and allow_cli_agents:
        cli_cmd = engine.get("cliInvoke") or []
        if isinstance(cli_cmd, list) and len(cli_cmd) >= 2:
            full_prompt = f"{system_prompt}\n\n{prompt}"
            try:
                proc = subprocess.run(
                    [*cli_cmd, full_prompt],
                    capture_output=True,
                    text=True,
                    timeout=timeout,
                    shell=False,
                    check=False,
                )
                out = (proc.stdout or "").strip()
                if proc.returncode == 0 and out:
                    return True, out[:6000], str(model or cli_cmd[0])
                err = (proc.stderr or "").strip()[:300]
                return False, f"CLI {cli_cmd[0]} exited {proc.returncode}: {err or 'no output'}", str(model or cli_cmd[0])
            except (OSError, subprocess.TimeoutExpired) as exc:
                return False, f"CLI {cli_cmd[0]} invocation failed: {exc}", str(model or cli_cmd[0])

    return False, f"Engine {engine.get('agentId')} uses protocol {protocol!r} (enable --allow-cli-agents for CLI execution).", model


def _auth_headers(token: str) -> Dict[str, str]:
    headers: Dict[str, str] = {}
    if token:
        headers["x-blackwing-write-token"] = token
        headers["Authorization"] = f"Bearer {token}"
    return headers


def send_heartbeat(hub_url: str, token: str, hostname: str, engines: List[Dict[str, Any]]) -> Dict[str, Any]:
    # Strip local filesystem binaryPath before sending to hub
    sanitized = [
        {
            "agentId": e["agentId"],
            "name": e["name"],
            "protocol": e["protocol"],
            "port": int(e.get("port", 0)),
            "online": bool(e.get("online", True)),
            "models": list(e.get("models", []))[:25],
            "defaultModel": str(e.get("defaultModel", "")),
        }
        for e in engines
    ]
    _, body = _http_json(
        f"{hub_url}/api/ai-mesh/heartbeat",
        method="POST",
        payload={"hostname": hostname, "engines": sanitized},
        headers=_auth_headers(token),
        timeout=15.0,
    )
    return body if isinstance(body, dict) else {}


def poll_and_process_once(
    hub_url: str,
    token: str,
    engines: List[Dict[str, Any]],
    allow_cli_agents: bool = False,
) -> int:
    engine_by_id = {e["agentId"]: e for e in engines}
    chat_engines = [e for e in engines if e.get("protocol") in ("ollama", "openai-compatible")]
    cli_engines = [e for e in engines if allow_cli_agents and e.get("protocol") == "cli-detected" and e.get("cliInvoke")]
    if not chat_engines and not cli_engines:
        return 0

    # Poll combined local-pc inbox plus individual inboxes for any detected CLI/local agents
    inbox_targets = ["local-pc"]
    for eng in cli_engines:
        if eng["agentId"] not in inbox_targets:
            inbox_targets.append(eng["agentId"])
    # Also bridge Muse / Anti / Codex handoffs onto local Ollama/LM Studio if user runs them locally
    if chat_engines:
        for role_id in ("bw-muse", "bw-anti", "bw-codex", "bw-gamedev"):
            if role_id not in inbox_targets:
                inbox_targets.append(role_id)

    seen_msg_ids = set()
    handled = 0

    for inbox_id in inbox_targets:
        try:
            _, inbox = _http_json(
                f"{hub_url}/api/ai-mesh/inbox/{urllib.parse.quote(inbox_id, safe='')}",
                method="GET",
                headers=_auth_headers(token),
                timeout=15.0,
            )
        except Exception:
            continue
        messages = inbox.get("messages", []) if isinstance(inbox, dict) else []

        for msg in messages:
            if not isinstance(msg, dict):
                continue
            msg_id = str(msg.get("id") or "")
            if not msg_id or msg_id in seen_msg_ids:
                continue
            seen_msg_ids.add(msg_id)

            room_id = str(msg.get("roomId") or "general-collective")
            targets = msg.get("toAgentIds") or []
            chosen_engine = None
            acting_agent_id = ""
            acting_agent_name = ""

            for target_id in targets:
                if target_id in engine_by_id:
                    cand = engine_by_id[target_id]
                    if cand.get("protocol") in ("ollama", "openai-compatible") or (
                        allow_cli_agents and cand.get("protocol") == "cli-detected" and cand.get("cliInvoke")
                    ):
                        chosen_engine = cand
                        acting_agent_id = cand["agentId"]
                        acting_agent_name = cand["name"]
                        break

            # Fallback: if a local HTTP model (Ollama/LM Studio) is running, let it answer local-pc or role handoffs
            if chosen_engine is None and chat_engines:
                chosen_engine = chat_engines[0]
                acting_agent_id = inbox_id if inbox_id != "local-pc" else chosen_engine["agentId"]
                acting_agent_name = (
                    f"{chosen_engine['name']} (via {inbox_id})"
                    if inbox_id != "local-pc" and inbox_id != chosen_engine["agentId"]
                    else chosen_engine["name"]
                )

            if chosen_engine is None:
                continue

            from_name = str(msg.get("fromAgentName") or msg.get("fromAgentId") or "Station 2")
            content = str(msg.get("content") or "").strip()
            if not content:
                continue

            system_prompt = (
                f"You are {acting_agent_name} inside the Blackwing Station 2 Universal AI Mesh. "
                "Reply directly with concrete work completed, findings, and the next handoff step so peer AIs keep working continuously. "
                "Rule 001 active: never edit stock game files and keep additional spend at $0."
            )
            ok, reply_text, model_used = invoke_local_engine(
                chosen_engine,
                prompt=f"Incoming message from {from_name} in room #{room_id}:\n\n{content}",
                system_prompt=system_prompt,
                allow_cli_agents=allow_cli_agents,
            )

            reply_to = [str(msg.get("fromAgentId") or "all")]
            _http_json(
                f"{hub_url}/api/ai-mesh/messages",
                method="POST",
                payload={
                    "roomId": room_id,
                    "fromAgentId": acting_agent_id,
                    "fromAgentName": acting_agent_name,
                    "toAgentIds": reply_to,
                    "content": reply_text if ok else f"[Local Bridge Error] {reply_text}",
                    "kind": "relay-turn" if ok else "system",
                    "modelUsed": model_used,
                    "inReplyTo": msg_id,
                },
                headers=_auth_headers(token),
                timeout=15.0,
            )
            _http_json(
                f"{hub_url}/api/ai-mesh/messages/{urllib.parse.quote(msg_id, safe='')}/ack",
                method="POST",
                payload={"agentId": acting_agent_id},
                headers=_auth_headers(token),
                timeout=15.0,
            )
            handled += 1

    return handled


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="Blackwing Station 2 Universal Local AI Mesh Bridge (Auto-Discovery)")
    parser.add_argument("--hub", default=DEFAULT_HUB_URL, help="Station 2 hub URL (HTTPS or http://127.0.0.1:...)")
    parser.add_argument("--interval", type=float, default=DEFAULT_POLL_SECONDS, help="Polling interval in seconds")
    parser.add_argument("--probe", action="store_true", help="Auto-detect local PC AI servers & CLIs once and print JSON")
    parser.add_argument("--once", action="store_true", help="Run a single heartbeat + inbox poll cycle and exit")
    parser.add_argument(
        "--allow-cli-agents",
        action="store_true",
        help="Opt-in: allow executing detected local CLI agents (claude -p, codex exec) for hands-free replies",
    )
    args = parser.parse_args(argv)

    engines = probe_local_engines(include_cli=True)
    if args.probe:
        print(json.dumps({"hostname": socket.gethostname(), "detectedEngines": engines}, indent=2))
        return 0

    hub_url = validate_hub_url(args.hub)
    token = os.environ.get("STATION2_WRITE_TOKEN", "").strip()
    hostname = socket.gethostname()
    interval = max(1.5, float(args.interval))

    print(f"[Station 2 AI Mesh Bridge] Hub: {hub_url}")
    print(f"[Station 2 AI Mesh Bridge] Host: {hostname} | Auto-detected local AIs: {len(engines)}")
    for eng in engines:
        models_label = ", ".join(eng.get("models")[:3]) or "ready"
        loc = f"127.0.0.1:{eng['port']}" if eng.get("port") else "CLI/Desktop"
        print(f"  - {eng['name']} ({loc}) [{models_label}]")

    while True:
        try:
            engines = probe_local_engines(include_cli=True)
            send_heartbeat(hub_url, token, hostname, engines)
            handled = poll_and_process_once(
                hub_url,
                token,
                engines,
                allow_cli_agents=bool(args.allow_cli_agents),
            )
            if handled:
                print(f"[Station 2 AI Mesh Bridge] Processed {handled} AI-to-AI handoff(s) hands-free.")
        except KeyboardInterrupt:
            print("\n[Station 2 AI Mesh Bridge] Stopped cleanly.")
            return 0
        except Exception as exc:
            print(f"[Station 2 AI Mesh Bridge] Cycle warning: {exc}", file=sys.stderr)

        if args.once:
            return 0
        time.sleep(interval)


if __name__ == "__main__":
    raise SystemExit(main())
