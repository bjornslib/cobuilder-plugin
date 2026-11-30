// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 6,
    "sessionId": "S-golden",
    "at": "2026-11-20T04:02:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "digest-current",
    "state": "done",
    "result": {
      "status": "done",
      "needs_human": false,
      "priority": "P4",
      "steps": [{ "kind": "notify", "excerpt": "Tests pass." }],
      "abstain": null
    },
    "digest": {
      "ran": "The agent ran the tests.",
      "result": "All pass.",
      "open_items": [],
      "decisions": []
    },
    "ms": 2500,
    "stop_kind": "turn_end",
    "host": "claude-code",
    "dialect": "claude-code",
    "score_holds": true
  },
  "act": { "n": 6, "steps": [], "picks": {}, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": null,
  "live": true,
  "expected": {
    "card": {
      "n": 6,
      "at": "2026-11-20T04:02:00.000Z",
      "state": "done",
      "head": { "status": "Done", "priority": "P4 Can wait", "needsYou": false, "scoreTag": null, "abstain": null },
      "digest": { "ran": "The agent ran the tests.", "result": "All pass.", "openItems": [] },
      "steps": [
        { "i": 0, "no": null, "kind": "notify", "text": "Notification", "selected": false, "sendable": false }
      ],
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
