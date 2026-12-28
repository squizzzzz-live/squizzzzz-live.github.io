#!/usr/bin/env python3
"""Claude-Code-Hook (PreToolUse): hält bei Showsperre alles an, was etwas live schaltet. Aufheben fragt immer Martin."""
import json, os, re, sys

SPERRE = os.environ.get("SQZ_SPERRE") or os.path.expanduser("~/Desktop/SQUIZZZzZ/05 App/SHOWSPERRE.txt")

def antwort(entscheidung, grund):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": entscheidung, "permissionDecisionReason": grund}}, ensure_ascii=False))
    sys.exit(0)

if not os.path.exists(SPERRE):
    sys.exit(0)
roh = sys.stdin.read()
try:
    d = json.loads(roh)
except ValueError:
    d = {"tool_input": {"command": roh}}
werkzeug, ein = d.get("tool_name", ""), d.get("tool_input") or {}
befehl, datei = str(ein.get("command", "")), str(ein.get("file_path", ""))
if re.search(r"showsperre\.sh[\"']?\s+aus|SHOWSPERRE\.txt|SQZ_SPERRE|hooks/pre-push", befehl) or "SHOWSPERRE" in datei:
    antwort("ask", "Die Showsperre ist an. Nur Martin hebt sie auf.")
befehl = re.sub(r"\\\n\s*", " ", befehl)   # Zeilenfortsetzung
LIVE = (r"\bgit(?:\s+-[Cc]\s+(?:\"[^\"]*\"|'[^']*'|\S+)|\s+-\S+)*\s+push\b|hochladen\.sh|mac-app-installieren\.sh|\bfirebase\b[^\n;|&]*\bdeploy\b"
        r"|\bgh\b[^\n;|&]*\s(workflow\s+run|run\s+rerun|release\s+(create|upload|edit|delete)|pr\s+merge)\b"
        r"|\bgh\s+api\b[^\n]*(-X|--method|\s-f|\s-F|--field|--raw-field|--input)")
if re.search(LIVE, befehl) or werkzeug.endswith(("firebase_deploy", "realtimedatabase_set_data")):
    antwort("deny", "Showsperre ist an: bis Showende geht nichts live. Martin hebt sie mit „Showsperre aus“ auf.")
