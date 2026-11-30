// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 5,
    "sessionId": "S-golden",
    "at": "2026-11-20T03:41:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "digest-current",
    "state": "done",
    "result": {
      "status": null,
      "needs_human": null,
      "priority": null,
      "steps": [],
      "abstain": { "reason": "brief_too_large", "detail": "412000 characters" }
    },
    "digest": {
      "ran": "The agent read the whole repository.",
      "result": "No change was made.",
      "open_items": [],
      "decisions": []
    },
    "ms": 900,
    "stop_kind": "turn_end",
    "host": "claude-code",
    "dialect": "claude-code",
    "score_holds": true
  },
  "act": { "n": 5, "steps": [], "picks": {}, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": null,
  "live": true,
  "expected": {
    "card": {
      "n": 5,
      "at": "2026-11-20T03:41:00.000Z",
      "state": "done",
      "head": { "status": "abstain · The session is too long to read (412000 characters)", "priority": null, "needsYou": false, "scoreTag": null, "abstain": "The session is too long to read (412000 characters)" },
      "digest": { "ran": "The agent read the whole repository.", "result": "No change was made.", "openItems": [] },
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
