"""Outbound-only Station 2 gateway executor. Requires owner-provisioned credentials.
The journal prevents replay after uncertain execution. No listener or registration.
"""
import argparse
import json
import os
from pathlib import Path
import time
import urllib.error
import urllib.request

HUB = "https://blackwing-station-2.ai.studio"
NEXUS = "http://127.0.0.1:8790/mcp/"
AGENT = "chatgpt"
TOOLS = {
    "nexus_send_message": "send_message",
    "nexus_read_inbox": "read_inbox",
    "nexus_ack": "acknowledge_message",
    "nexus_create_task": "create_task",
    "nexus_agent_status": "get_agent_status",
}


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def request(url, token, payload=None, nexus=False):
    headers = {"Authorization": "Bearer " + token, "Content-Type": "application/json"}
    if nexus:
        headers["X-Agent-Id"] = AGENT
    data = None if payload is None else json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers=headers)
    handlers = [NoRedirect()]
    if nexus:
        handlers.append(urllib.request.ProxyHandler({}))
    with urllib.request.build_opener(*handlers).open(req, timeout=20) as response:
        return json.load(response)


def execute(tool, params, token):
    if tool not in TOOLS or not isinstance(params, dict):
        raise ValueError("Unsupported gateway tool")
    if tool == "nexus_send_message":
        recipient, body = params.get("recipient"), params.get("body")
        if not isinstance(recipient, str) or not 1 <= len(recipient) <= 48:
            raise ValueError("Invalid recipient")
        if not isinstance(body, str) or not 1 <= len(body) <= 4000:
            raise ValueError("Invalid body")
        args = {"sender": AGENT, "recipient": recipient, "body": body}
    elif tool == "nexus_read_inbox":
        limit = params.get("limit", 20)
        if type(limit) is not int:
            raise ValueError("Invalid limit")
        args = {"agent_id": AGENT, "unacknowledged_only": True}
    elif tool == "nexus_ack":
        mid = params.get("message_id")
        if type(mid) is not int or mid < 1:
            raise ValueError("Invalid message ID")
        args = {"agent_id": AGENT, "message_id": mid}
    elif tool == "nexus_create_task":
        title, assignee = params.get("title"), params.get("assignee")
        if not isinstance(title, str) or not 1 <= len(title) <= 200:
            raise ValueError("Invalid title")
        if assignee is not None and (not isinstance(assignee, str) or len(assignee) > 48):
            raise ValueError("Invalid assignee")
        args = {"creator": AGENT, "title": title, "assigned_to": assignee}
    else:
        agent = params.get("agent")
        if agent is not None and (not isinstance(agent, str) or len(agent) > 48):
            raise ValueError("Invalid agent")
        args = {"agent_id": agent}
    result = request(NEXUS + TOOLS[tool], token, args, nexus=True)
    if tool == "nexus_read_inbox" and result.get("ok"):
        result["messages"] = (result.get("messages") or [])[-max(1, min(limit, 50)):]
    return result


def save(path, journal):
    temporary = path.with_suffix(".tmp")
    with temporary.open("w", encoding="utf-8") as f:
        json.dump(journal, f)
        f.flush()
        os.fsync(f.fileno())
    os.replace(temporary, path)


def poll_once(directory, hub_token, nexus_token):
    path = directory / "gateway-journal.json"
    journal = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    if not isinstance(journal, dict):
        raise ValueError("Invalid gateway journal")
    jobs = request(HUB + "/api/gateway/jobs", hub_token).get("jobs", [])
    for job in jobs:
        job_id = job.get("id", "")
        if not isinstance(job_id, str) or len(job_id) != 36 or any(c not in "0123456789abcdef-" for c in job_id):
            continue
        record = journal.get(job_id)
        if record is None:
            journal[job_id] = {"error": "Execution outcome unknown after interruption; check Nexus before retrying."}
            save(path, journal)
            try:
                record = {"result": execute(job.get("tool"), job.get("params"), nexus_token)}
            except (ValueError, OSError, urllib.error.URLError):
                record = {"error": "Nexus request failed or outcome unknown; check before retrying."}
            journal[job_id] = record
            save(path, journal)
        request(HUB + "/api/gateway/jobs/" + job_id + "/result", hub_token, record)
        journal.pop(job_id, None)
        save(path, journal)


def acquire_lock(directory):
    f = (directory / "gateway-executor.lock").open("a+b")
    try:
        if os.name == "nt":
            import msvcrt
            if f.seek(0, 2) == 0:
                f.write(b"0")
                f.flush()
            f.seek(0)
            msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        return f
    except OSError:
        f.close()
        raise


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--once", action="store_true")
    args = parser.parse_args()
    hub = os.environ.get("STATION_GATEWAY_EXECUTOR_TOKEN", "").strip()
    nexus = os.environ.get("BLACKWING_NEXUS_AGENT_TOKEN", "").strip()
    directory = Path(os.environ.get("STATION_GATEWAY_JOURNAL_DIR", ""))
    if not hub.startswith("bw_ext_") or not nexus or not directory.is_absolute() or not directory.is_dir():
        parser.error("Configure scoped hub and Nexus credentials and an existing private absolute journal directory")
    with acquire_lock(directory):
        while True:
            try:
                poll_once(directory, hub, nexus)
            except (OSError, ValueError, urllib.error.URLError):
                if args.once:
                    return 1
                print("Gateway unavailable; retrying without replaying uncertain jobs.", flush=True)
            if args.once:
                return 0
            time.sleep(5)


if __name__ == "__main__":
    raise SystemExit(main())
