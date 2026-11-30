// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 7,
    "sessionId": "S-golden",
    "at": "2026-11-20T04:15:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "no-digest",
    "state": "failed",
    "error": "priority interpret exited with code 2: model call failed",
    "ms": 1200,
    "stop_kind": "turn_end",
    "host": "claude-code",
    "dialect": "claude-code"
  },
  "act": { "n": 7, "steps": [], "picks": {}, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": null,
  "live": true,
  "expected": {
    "card": {
      "n": 7,
      "at": "2026-11-20T04:15:00.000Z",
      "state": "failed",
      "head": { "status": "failed: priority interpret exited with code 2: model call failed", "priority": null, "needsYou": false, "scoreTag": null, "abstain": null },
      "digest": null,
      "steps": [],
      "draft": null,
      "keys": [
        { "key": "r", "label": "Right", "enabled": true },
        { "key": "w", "label": "Wrong", "enabled": true },
        { "key": "m", "label": "Hide summary", "enabled": true }
      ]
    },
    "draft": { "text": "", "steps": [] }
  }
}
