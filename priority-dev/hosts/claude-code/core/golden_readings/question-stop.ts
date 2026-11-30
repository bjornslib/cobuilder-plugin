// A golden reading: the stop, the selection, the mark, and the card and draft that it must give.
// Written by hand. Plain data with no import, so a host test runs it in any engine.
export default {
  "reading": {
    "n": 4,
    "sessionId": "S-golden",
    "at": "2026-11-20T03:30:00.000Z",
    "repo": "/work/app",
    "program": "probes/programs/d1.json",
    "brief": "no-digest",
    "state": "done",
    "result": {
      "status": "waiting_answer",
      "needs_human": true,
      "priority": "P2",
      "steps": [
        {
          "kind": "ask_human",
          "why_escalated": "",
          "detail": {
            "role": "decide",
            "questions": [
              { "ask": "Which database?", "options": [{ "label": "Postgres", "detail": "" }, { "label": "SQLite", "detail": "" }], "multi_select": false, "free_text": false, "helps": [] }
            ]
          }
        }
      ],
      "abstain": null
    },
    "ms": 3100,
    "stop_kind": "question",
    "questions": [
      { "question": "Which database?", "header": "Database", "multiSelect": false, "options": [{ "label": "Postgres", "description": "Server" }, { "label": "SQLite", "description": "File" }] }
    ],
    "toolUseId": "toolu_01GOLDEN",
    "host": "claude-code",
    "dialect": "claude-code",
    "score_holds": true
  },
  "act": { "n": 4, "steps": [0], "picks": { "0.0": ["Postgres"] }, "other": {}, "summaryClosed": false, "open": null, "notice": "" },
  "mark": null,
  "live": true,
  "expected": {
    "card": {
      "n": 4,
      "at": "2026-11-20T03:30:00.000Z",
      "state": "done",
      "head": { "status": "Waits for your answer", "priority": "P2 Normal", "needsYou": true, "scoreTag": null, "abstain": null },
      "digest": null,
      "steps": [
        { "i": 0, "no": 1, "kind": "ask_human", "text": "You decide", "selected": true, "sendable": true }
      ],
      "draft": { "text": "Which database? → Postgres", "steps": [0] },
      "keys": [
        { "key": "s", "label": "Send", "enabled": true },
        { "key": "e", "label": "Edit", "enabled": true },
        { "key": "r", "label": "Right", "enabled": true },
        { "key": "w", "label": "Wrong", "enabled": true },
        { "key": "m", "label": "Hide summary", "enabled": true }
      ]
    },
    "draft": { "text": "Which database? → Postgres", "steps": [0] }
  }
}
