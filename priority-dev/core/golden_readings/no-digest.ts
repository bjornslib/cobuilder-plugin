// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 9,
    "sessionId": "S-golden",
    "at": "2026-11-20T04:45:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "no-digest",
    "state": "done",
    "result": {
      "status": "continuing",
      "needs_human": false,
      "priority": "P2",
      "steps": [
        { "kind": "reply", "text": "Please run the linter." },
        { "kind": "approve_permission", "scope": "once" }
      ],
      "abstain": null
    },
    "digestAbstain": { "reason": "no_agent_reply" },
    "ms": 2800,
    "stop_kind": "turn_end",
    "host": "claude-code",
    "dialect": "claude-code"
  },
  "act": { "n": 9, "steps": [], "picks": {}, "other": {}, "summaryClosed": true, "open": null, "notice": "" },
  "mark": { "verdict": "wrong", "note": "too early", "at": "2026-11-20T04:50:00.000Z" },
  "live": true,
  "expected": {
    "card": {
      "n": 9,
      "at": "2026-11-20T04:45:00.000Z",
      "state": "done",
      "head": { "status": "Still working", "priority": "P2 Normal", "needsYou": false, "scoreTag": null, "abstain": null },
      "digest": null,
      "steps": [
        { "i": 0, "no": 1, "kind": "reply", "text": "Reply", "selected": false, "sendable": true },
        { "i": 1, "no": 2, "kind": "approve_permission", "text": "Allow", "selected": false, "sendable": true }
      ],
      "draft": { "text": "", "steps": [] },
      "keys": [
        { "key": "s", "label": "Send", "enabled": false },
        { "key": "e", "label": "Edit", "enabled": false },
        { "key": "r", "label": "Right", "enabled": true },
        { "key": "w", "label": "Wrong ✓", "enabled": true },
        { "key": "m", "label": "Show summary", "enabled": true }
      ]
    },
    "draft": { "text": "", "steps": [] }
  }
}
