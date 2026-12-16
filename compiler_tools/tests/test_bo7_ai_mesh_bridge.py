import http.server
import json
import os
import sys
import threading
import unittest
from pathlib import Path
from unittest import mock

PYTHON_TOOLS_DIR = Path(__file__).resolve().parents[1] / "python"
if str(PYTHON_TOOLS_DIR) not in sys.path:
    sys.path.insert(0, str(PYTHON_TOOLS_DIR))

import bw_universal_ai_mesh_bridge as bridge  # noqa: E402


class _MockLocalAiHandler(http.server.BaseHTTPRequestHandler):
    received_heartbeats = []

    def log_message(self, format, *args):  # noqa: A002
        return

    def do_GET(self):
        if self.path == "/api/tags":
            payload = {"models": [{"name": "qwen2.5-coder:14b"}, {"name": "llama3.2:latest"}]}
            self._send_json(200, payload)
            return
        if self.path == "/v1/models":
            payload = {"data": [{"id": "deepseek-r1-distill-14b"}]}
            self._send_json(200, payload)
            return
        self._send_json(404, {"error": "not found"})

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length).decode("utf-8") if length > 0 else "{}"
        body = json.loads(raw)
        if self.path == "/api/chat":
            self._send_json(200, {"message": {"content": "Ollama local verification reply OK"}})
            return
        if self.path == "/api/ai-mesh/heartbeat":
            self.received_heartbeats.append(
                {
                    "headers": dict(self.headers.items()),
                    "body": body,
                }
            )
            self._send_json(200, {"ok": True})
            return
        self._send_json(404, {"error": "not found"})

    def _send_json(self, code: int, payload: dict):
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)


class TestUniversalAiMeshBridge(unittest.TestCase):
    def test_validate_hub_url_enforces_https_for_remote_hosts(self):
        self.assertEqual(
            bridge.validate_hub_url("https://blackwing-station-2.ai.studio/"),
            "https://blackwing-station-2.ai.studio",
        )
        self.assertEqual(
            bridge.validate_hub_url("http://127.0.0.1:3000/"),
            "http://127.0.0.1:3000",
        )
        with self.assertRaises(ValueError):
            bridge.validate_hub_url("http://remote-insecure.example.com")
        with self.assertRaises(ValueError):
            bridge.validate_hub_url("ftp://example.com")

    def test_probe_and_sanitized_heartbeat(self):
        _MockLocalAiHandler.received_heartbeats.clear()
        server = http.server.HTTPServer(("127.0.0.1", 0), _MockLocalAiHandler)
        port = server.server_address[1]
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            custom_probes = [
                {
                    "agentId": "local-ollama",
                    "name": "Ollama (Local PC)",
                    "protocol": "ollama",
                    "port": port,
                    "probePath": "/api/tags",
                    "chatPath": "/api/chat",
                },
                {
                    "agentId": "local-lmstudio",
                    "name": "LM Studio (Local PC)",
                    "protocol": "openai-compatible",
                    "port": port,
                    "probePath": "/v1/models",
                    "chatPath": "/v1/chat/completions",
                },
            ]
            discovered = bridge.probe_local_engines(probes=custom_probes, timeout=2.0, include_cli=False)
            self.assertEqual(len(discovered), 2)
            self.assertEqual(discovered[0]["agentId"], "local-ollama")
            self.assertIn("qwen2.5-coder:14b", discovered[0]["models"])

            ok, reply, model = bridge.invoke_local_engine(
                discovered[0],
                prompt="Check Giant FastFile",
                system_prompt="Rule 001 active",
            )
            self.assertTrue(ok)
            self.assertIn("Ollama local verification reply OK", reply)
            self.assertEqual(model, "qwen2.5-coder:14b")

            # Verify binaryPath is stripped before sending heartbeat and x-blackwing-write-token header is used
            discovered.append(
                {
                    "agentId": "agent-claude-code",
                    "name": "Claude Code CLI (PC Detected)",
                    "protocol": "cli-detected",
                    "port": 0,
                    "online": True,
                    "models": ["claude"],
                    "defaultModel": "claude",
                    "binaryPath": "/secret/local/path/claude",
                }
            )
            bridge.send_heartbeat(f"http://127.0.0.1:{port}", "test-token-123", "TEST-HOST", discovered)
            self.assertEqual(len(_MockLocalAiHandler.received_heartbeats), 1)
            hb = _MockLocalAiHandler.received_heartbeats[0]
            lower_headers = {k.lower(): v for k, v in hb["headers"].items()}
            self.assertEqual(lower_headers.get("x-blackwing-write-token"), "test-token-123")
            for eng in hb["body"]["engines"]:
                self.assertNotIn("binaryPath", eng)
        finally:
            server.shutdown()
            server.server_close()

    def test_probe_local_cli_agents_uses_shutil_which_safely(self):
        with mock.patch.object(bridge.shutil, "which", side_effect=lambda b: "/usr/local/bin/claude" if b == "claude" else None):
            found = bridge.probe_local_cli_agents()
            self.assertEqual(len(found), 1)
            self.assertEqual(found[0]["agentId"], "agent-claude-code")
            self.assertEqual(found[0]["protocol"], "cli-detected")
            self.assertEqual(found[0]["port"], 0)


if __name__ == "__main__":
    unittest.main()
