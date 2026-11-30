// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 8,
    "sessionId": "S-golden",
    "at": "2026-11-20T04:30:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "digest-current",
    "state": "done",
    "result": {
      "status": "done",
      "needs_human": false,
      "priority": "P3",
      "steps": [{ "kind": "continue" }],
      "abstain": null
    },
    "digest": {
      "ran": "The agent wrote the report.",
      "result": "The report is ready.",
      "open_items": [],
      "decisions": []
    },
    "ms": 3900,
    "stop_kind": "turn_end",
    "host": "pi",
    "dialect": "pi",
    "score_holds": false
  },
  "act": { "n": 8, "steps": [0], "picks": {}, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": null,
  "live": true,
  "expected": {
    "card": {
      "n": 8,
      "at": "2026-11-20T04:30:00.000Z",
      "state": "done",
      "head": { "status": "Done", "priority": "P3 Low", "needsYou": false, "scoreTag": "score unproven", "abstain": null },
      "digest": { "ran": "The agent wrote the report.", "result": "The report is ready.", "openItems": [] },
      "steps": [
        { "i": 0, "no": 1, "kind": "continue", "text": "Continue", "selected": true, "sendable": true }
      ],
      "draft": { "text": "Continue.", "steps": [0] },
      "keys": [
        { "key": "s", "label": "Send", "enabled": true },
        { "key": "e", "label": "Edit", "enabled": true },
        { "key": "r", "label": "Right", "enabled": true },
        { "key": "w", "label": "Wrong", "enabled": true },
        { "key": "m", "label": "Hide summary", "enabled": true }
      ]
    },
    "draft": { "text": "Continue.", "steps": [0] }
  }
}
